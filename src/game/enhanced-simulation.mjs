import { Simulation } from './simulation.mjs';
import { Appearance, PartType, partDefinition } from './parts.mjs';
import { POSITION_SCALE } from './atmosphere.mjs';
import { signed } from './math.mjs';
import { detectContacts } from './collisions.mjs';
import { inclineImpactAngle, inclineTransitionAngle } from './incline-contacts.mjs';
import { bounceOffSurface, rollOnSurface, collideMovingBodies } from './response.mjs';
import { collectBucketContents, carryBucketContents } from './behaviors/containers.mjs';
import { PuzzleGoal } from './goals/index.mjs';
import {
    PhysicsMode,
    resolvePhysicsMode,
    ORIGINAL_UPDATES_PER_SECOND,
    ENHANCED_UPDATES_PER_SECOND,
} from './physics-mode.mjs';

// Goal counters and position history retain the original game clock in both modes.
class TimedPuzzleGoal extends PuzzleGoal {
    select(bodies, types) {
        const selected = super.select(bodies, types);
        if (this.runtime.mode === PhysicsMode.ORIGINAL) return selected;
        return selected.map((body) => ({
            ...body,
            previousX: body.logicPreviousX ?? body.initialX,
            previousY: body.logicPreviousY ?? body.initialY,
        }));
    }
}

// The original path delegates to Simulation unchanged. The experimental path integrates
// motion and resolves contacts at 60 Hz, with device/animation updates on the original clock.
export class EnhancedSimulation extends Simulation {
    constructor(world, options = {}) {
        super(world, options);
        this.logicRate = options.updatesPerSecond ?? ORIGINAL_UPDATES_PER_SECOND;
        this.physicsSteps = 0;
        this.elapsedPhysicsSeconds = 0;
        this.goal = new TimedPuzzleGoal(this);
        this.setMode(options.physicsMode);
    }

    get updatesPerSecond() {
        return this.mode === PhysicsMode.ENHANCED ? ENHANCED_UPDATES_PER_SECOND : this.logicRate;
    }

    get soundTime() {
        if (this.mode === PhysicsMode.ORIGINAL) return super.soundTime;
        // Mechanisms keep their exact 55 ms boundaries; fine contacts use their own time.
        return this.updatingMechanisms
            ? this.elapsedPhysicsSeconds - this.logicElapsed / this.logicRate
            : this.elapsedPhysicsSeconds;
    }

    setMode(value) {
        this.mode = resolvePhysicsMode(value);
        this.motionTimeScale =
            this.mode === PhysicsMode.ENHANCED ? this.logicRate / ENHANCED_UPDATES_PER_SECOND : 1;
        this.logicElapsed = 0;
        this.contactEffects = new Map();
        for (const body of this.targets) {
            body.recentSurfaceContact = null;
            body.lastSurfaceContactTime = 0;
            body.logicPreviousPositionX = body.logicCompletedPositionX = body.positionX;
            body.logicPreviousX = body.logicCompletedX = body.x;
            body.logicPreviousY = body.logicCompletedY = body.y;
        }
    }

    mechanismPosition(body) {
        if (this.mode === PhysicsMode.ORIGINAL) return super.mechanismPosition(body);
        return {
            x: body.logicPreviousX ?? body.x,
            y: body.logicPreviousY ?? body.y,
            positionX: body.logicPreviousPositionX ?? body.positionX,
        };
    }

    requestUpdate(source, target, drive) {
        if (this.mode === PhysicsMode.ORIGINAL) return super.requestUpdate(source, target, drive);
        const readyTick = this.world.ticks + 1;
        const request = this.pendingUpdates.find(
            (entry) => entry.body === target && entry.readyTick === readyTick,
        );
        if (request) {
            // Repeated fine contacts are one native reaction. Another mover still has
            // to beat the original force priority before replacing its direction.
            if (request.source !== source && source.force <= request.force) return false;
            if (source.force > request.force) {
                Object.assign(request, { source, force: source.force, drive });
            }
            return true;
        }
        this.pendingUpdates.push({ body: target, source, force: source.force, drive, readyTick });
        return true;
    }

    updateRequestedMechanisms(requests) {
        const updated = new Set();
        requests.sort((first, second) => second.force - first.force);
        for (const { body, force, drive } of requests) {
            // A request from an earlier fine contact can be obsolete after another tilt.
            if (
                body.part.type === PartType.TEETER_TOTTER &&
                (body.part.state + drive < 0 || body.part.state + drive > 2)
            )
                continue;
            if (updated.has(body)) continue;
            updated.add(body);
            if (drive !== undefined) {
                body.part.secondaryState = drive;
                body.force = force;
            }
            this.updateMechanism(body);
        }
    }

    spawn(type, x, y, group) {
        const body = super.spawn(type, x, y, group);
        if (
            this.mode === PhysicsMode.ENHANCED &&
            this.updatingMechanisms &&
            (type === PartType.BULLET || type === PartType.CANNONBALL)
        ) {
            // 1078:1b3e / 1048:125a create the shot before the same tick's motion pass.
            // Include its original first step and the fine clock's overshoot in one sweep.
            body.initialMotionScale = 1 + this.logicElapsed;
        }
        return body;
    }

    beginLogicStep() {
        this.previousLoopSounds = this.loopSounds;
        this.loopSounds = new Set();
        for (const body of this.targets) {
            body.olderX = body.logicPreviousX ?? body.initialX;
            body.olderY = body.logicPreviousY ?? body.initialY;
            body.logicPreviousPositionX = body.logicCompletedPositionX;
            body.logicPreviousX = body.logicCompletedX ?? body.initialX;
            body.logicPreviousY = body.logicCompletedY ?? body.initialY;
            body.olderState = body.previousState;
            body.previousState = body.part.state;
        }
        for (const body of this.fixedParts()) body.part.appearance &= 0xf9bf;
        const requests = this.pendingUpdates.filter(
            (entry) => (entry.readyTick ?? 0) <= this.world.ticks,
        );
        this.pendingUpdates = this.pendingUpdates.filter(
            (entry) => entry.readyTick > this.world.ticks,
        );
        this.updatingMechanisms = true;
        try {
            this.updateRequestedMechanisms(requests);
            for (const body of this.fixedParts())
                if (body.part.appearance & Appearance.PRIORITY_UPDATE) this.updateMechanism(body);
            for (const body of this.fixedParts())
                if (body.part.type === PartType.GEAR) this.updateMechanism(body);
            for (const body of this.fixedParts())
                if (!(body.part.appearance & 0x2840)) this.updateMechanism(body);
            for (const body of this.movingParts())
                if (body.part.type === PartType.TEAPOT) body.behavior.update?.(this, body);
        } finally {
            this.updatingMechanisms = false;
        }
    }

    applyAcceleration(body, x, y) {
        if (this.mode === PhysicsMode.ORIGINAL) return super.applyAcceleration(body, x, y);
        // Clipping an earlier impulse is instantaneous, not part of this force's drift.
        const terminal = body.environment.terminalVelocity;
        const previousX = Math.max(-terminal, Math.min(terminal, body.velocityX));
        const previousY = Math.max(-terminal, Math.min(terminal, body.velocityY));
        const scale = body.initialMotionScale ?? this.motionTimeScale;
        body.velocityX += x * scale;
        body.velocityY += y * scale;
        this.clampVelocity(body);
        body.accelerationDeltaX = (body.accelerationDeltaX ?? 0) + body.velocityX - previousX;
        body.accelerationDeltaY = (body.accelerationDeltaY ?? 0) + body.velocityY - previousY;
        body.accelerationVelocityX = body.velocityX;
        body.accelerationVelocityY = body.velocityY;
    }

    move(body) {
        if (this.mode === PhysicsMode.ORIGINAL) return super.move(body);
        if (body.part.appearance & Appearance.HIDDEN) return;
        const previousContact = body.contact;
        if (body.part.type !== PartType.TEAPOT) {
            if (this.logicStep) body.behavior.update?.(this, body);
            // Continuous motor forces also act between mechanism/animation ticks.
            else body.behavior.accelerate?.(this, body);
        }
        if (previousContact && !body.contact) body.recentSurfaceContact = null;
        const scale = body.initialMotionScale ?? this.motionTimeScale;
        body.motionScale = scale;
        delete body.initialMotionScale;
        // The original uses the updated velocity for a whole logical step. Its free-motion
        // curve includes half a step of acceleration beyond ordinary continuous integration.
        // Preserve that curve when subdividing, without pushing through existing contacts or
        // treating an animation's instantaneous velocity assignment as a continuous force.
        const correction = body.contact ? 0 : (1 - scale) / 2;
        const deltaX = body.velocityX === body.accelerationVelocityX ? body.accelerationDeltaX : 0;
        const deltaY = body.velocityY === body.accelerationVelocityY ? body.accelerationDeltaY : 0;
        body.positionX += body.velocityX * scale + deltaX * correction;
        body.positionY += body.velocityY * scale + deltaY * correction;
        const supportContact = body.contact;
        const wasRolling = body.rolling;
        let supportProbeOffset = 0;
        if (body.rolling) {
            const direction = body.environment.acceleration <= 0 ? -1 : 1;
            const uphill = signed(body.contact?.angle ?? 0) * body.velocityX > 0;
            // 1090:0240 probes two native pixels for support. Subpixel ramp motion
            // still needs that geometric margin; larger sweeps already cross the grid.
            const needsRampProbe =
                body.contact?.target.part.type === PartType.INCLINE &&
                Math.abs(body.velocityY * scale) < POSITION_SCALE;
            const support = needsRampProbe ? 2 : uphill ? Math.max(1, 2 * scale) : 2 * scale;
            if (needsRampProbe)
                supportProbeOffset = direction * (support - 2 * scale) * POSITION_SCALE;
            body.positionY += direction * support * POSITION_SCALE;
        }
        body.x = Math.max(-1000, Math.min(6000, Math.floor(body.positionX / POSITION_SCALE)));
        body.y = Math.max(-1000, Math.min(6000, Math.floor(body.positionY / POSITION_SCALE)));
        if (body.x === -1000 || body.x === 6000) body.positionX = body.x * POSITION_SCALE;
        if (body.y === -1000 || body.y === 6000) body.positionY = body.y * POSITION_SCALE;
        this.refreshShape(body);
        body.part.flags &= 0xfff0;
        // Preserve the original collision context when two supports are reached within
        // one 55 ms tick, even if a fine substep between them has no physical contact.
        const recent =
            body.recentSurfaceContact &&
            this.elapsedPhysicsSeconds - body.lastSurfaceContactTime <= 1 / this.logicRate + 1e-9
                ? body.recentSurfaceContact
                : null;
        const nativeSampleOffset = (this.logicStep ? 0 : 1) - this.logicElapsed;
        const candidate = { x: body.x, positionX: body.positionX, positionY: body.positionY };
        detectContacts(body, this.targets, recent, nativeSampleOffset);
        if (
            supportProbeOffset &&
            (!body.contact ||
                body.contact.target !== supportContact?.target ||
                body.contact.borderIndex !== supportContact.borderIndex)
        ) {
            // The extra margin only retains the same support face. It must not add
            // falling distance or create a collision with another edge or object.
            body.x = candidate.x;
            body.positionX = candidate.positionX;
            body.positionY = candidate.positionY - supportProbeOffset;
            body.y = Math.floor(body.positionY / POSITION_SCALE);
            body.contact = supportContact;
            body.rolling = wasRolling;
            body.part.flags &= 0xfff0;
            detectContacts(body, this.targets, recent, nativeSampleOffset);
        }
        const transitionAngle = inclineTransitionAngle(body, supportContact ?? recent, scale);
        if (transitionAngle !== null) {
            body.contact.angle = transitionAngle;
            body.rolling = true;
            body.part.flags |= 1;
        }
        this.constrainRope(body);
        body.part.x = body.x;
        body.part.y = body.y;
    }

    respond(body) {
        const contact = body.contact;
        if (!contact) {
            this.contactEffects.delete(body.part.id);
            return;
        }
        if (body.responded || body.part.flags & 8 || body.part.appearance & Appearance.HIDDEN)
            return;
        const target = contact.target;
        const previous = this.contactEffects.get(body.part.id);
        let allowResponse = previous?.allowResponse ?? true;
        if (
            this.logicStep ||
            (target.part.type === PartType.TEETER_TOTTER && previous?.releaseContact) ||
            previous?.target !== target ||
            previous?.edge !== contact.borderIndex
        ) {
            if (body.part.type === PartType.MEL_SCHLEMMING)
                body.behavior.contact(this, body, target);
            allowResponse = target.behavior.contact?.(this, body, target) !== false;
            this.contactEffects.set(body.part.id, {
                target,
                edge: contact.borderIndex,
                allowResponse,
                releaseContact: !body.contact,
            });
        }
        // A cached callback must also retain its explicit release of the support pointer.
        if (this.contactEffects.get(body.part.id)?.releaseContact) body.contact = null;
        if (!allowResponse || !body.contact) return;
        const movingContact =
            target.part.type === PartType.EIGHT_BALL ||
            (target.dynamic &&
                !(body.part.appearance & 0x8000) &&
                !(target.part.appearance & 0x8000));
        this.playCollisionSound(body, target, movingContact);
        if (movingContact) {
            // Native impulses use centers sampled on the original 55 ms clock. Fine-step
            // contacts still respond immediately, using both bodies at that common sample.
            // A step crossing the boundary samples slightly backward, rather than a tick ahead.
            const sampleStep = (this.logicStep ? 0 : 1) - this.logicElapsed;
            collideMovingBodies(body, target, sampleStep);
        } else if (body.rolling && body.part.type !== PartType.MEL_SCHLEMMING)
            rollOnSurface(body, this.motionTimeScale);
        else {
            body.contact.angle = inclineImpactAngle(body, body.motionScale ?? this.motionTimeScale);
            bounceOffSurface(body);
        }
    }

    update({ continueAfterCompletion = false } = {}) {
        if (this.completed && !continueAfterCompletion) return;
        this.physicsSteps++;
        this.elapsedPhysicsSeconds += 1 / this.updatesPerSecond;
        if (this.mode === PhysicsMode.ORIGINAL) return super.update({ continueAfterCompletion });
        this.refreshOrder();
        this.logicElapsed += this.motionTimeScale;
        this.logicStep = this.logicElapsed + 1e-9 >= 1;
        if (this.logicStep) this.logicElapsed = Math.max(0, this.logicElapsed - 1);
        for (const body of this.targets) {
            body.previousX = body.x;
            body.previousY = body.y;
            body.responded = false;
        }
        if (this.logicStep) this.beginLogicStep();
        for (const body of this.movingParts()) {
            body.accelerationDeltaX = body.accelerationDeltaY = 0;
            if (!(body.part.appearance & Appearance.HIDDEN)) {
                this.applyAcceleration(body, 0, body.environment.acceleration);
                body.force = (Math.abs(body.velocityX) + Math.abs(body.velocityY)) * body.mass;
            }
            body.mass = partDefinition(body.part.type).mass;
            body.part.properties &= 0xffef;
        }
        for (const body of this.movingParts())
            if (body.part.type !== PartType.BUCKET) this.move(body);
        const buckets = this.bodies.filter((body) => body.part.type === PartType.BUCKET);
        for (const body of buckets)
            for (const item of collectBucketContents(this, body))
                body.mass = Math.min(32000, body.mass + item.mass);
        for (const body of buckets) {
            collectBucketContents(this, body);
            this.move(body);
        }
        for (const body of buckets)
            carryBucketContents(this, body, collectBucketContents(this, body));
        for (const body of this.movingParts()) {
            const contact = body.contact;
            this.respond(body);
            if (body.contact) {
                body.recentSurfaceContact = body.contact;
                body.lastSurfaceContactTime = this.elapsedPhysicsSeconds;
            } else if (contact) {
                // Mechanisms that explicitly release a body must also release its history.
                body.recentSurfaceContact = null;
            }
        }
        for (const body of this.targets) {
            body.part.x = body.x;
            body.part.y = body.y;
        }
        if (this.logicStep) {
            for (const id of this.previousLoopSounds)
                if (!this.loopSounds.has(id)) this.options.audio?.stopEffect?.(id, this.soundTime);
            this.world.ticks++;
            if (!this.completed && !this.world.puzzle.freeform)
                this.completed = this.goal.evaluate();
            for (const body of this.targets) {
                body.logicCompletedPositionX = body.positionX;
                body.logicCompletedX = body.x;
                body.logicCompletedY = body.y;
            }
        }
    }
}
