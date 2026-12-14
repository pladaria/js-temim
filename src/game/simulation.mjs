// SPDX-License-Identifier: GPL-3.0-or-later
import {
    Appearance,
    PartFlags,
    PartType,
    PART_NAMES,
    createPart,
    partDefinition,
    partOrigin,
    updatePartSize,
} from './parts.mjs';
import { POSITION_SCALE, accelerate, advanceMotion, atmosphere } from './atmosphere.mjs';
import { cosine, rotate, signed, sine } from './math.mjs';
import { collisionBorder, detectContacts } from './collisions.mjs';
import { bounceOffSurface, rollOnSurface, collideMovingBodies } from './response.mjs';
import { overlapsAnother } from './placement.mjs';
import { collectBucketContents, carryBucketContents } from './behaviors/containers.mjs';
import { PuzzleGoal } from './goals/index.mjs';
import { Ropes } from './ropes.mjs';
import { BEHAVIORS } from './behaviors/index.mjs';
import { insertPart } from './ordering.mjs';
import { ExtraEffect } from '../data/extra-audio.mjs';
import { UPDATE_INTERVAL_MS, UPDATES_PER_SECOND } from './timing.mjs';

// Impact speeds use pixels per original update, in the engine's fixed-point units.
const MIN_IMPACT_SOUND_SPEED = POSITION_SCALE * 2;
const FULL_IMPACT_SOUND_SPEED = POSITION_SCALE * 8;
const IMPACT_SOUND_EFFECTS = new Map([
    [PartType.BASKETBALL, ExtraEffect.BASKETBALL_BOUNCE],
    [PartType.CANNONBALL, ExtraEffect.METAL_BALL_IMPACT],
    [PartType.BASEBALL, ExtraEffect.BASEBALL_IMPACT],
    [PartType.BOWLING_BALL, ExtraEffect.BOWLING_BALL_IMPACT],
    [PartType.TENNIS_BALL, ExtraEffect.TENNIS_BALL_BOUNCE],
    [PartType.BUCKET, ExtraEffect.BUCKET_IMPACT],
]);

export class UnsupportedPartError extends Error {
    constructor(message) {
        super(message);
        this.name = 'UnsupportedPartError';
    }
}

// Native counterpart of 1080:1464 / 1777. Registry callbacks express game rules;
// original executable addresses are provenance only and are never runtime dispatch keys.
export class Simulation {
    constructor(world, options = {}) {
        this.world = world;
        this.options = options;
        this.options.audio?.resetEffectClock?.();
        this.design = world.snapshot();
        const unsupported = world.visibleParts.filter((part) => !BEHAVIORS.has(part.type));
        if (unsupported.length) {
            const names = [...new Set(unsupported.map((part) => PART_NAMES[part.type]))];
            throw new UnsupportedPartError(`Unsupported part types: ${names.join(', ')}.`);
        }
        this.pendingUpdates = [];
        this.targets = [];
        this.byId = new Map();
        this.loopSounds = new Set();
        this.previousLoopSounds = new Set();
        for (const part of world.orderedParts) this.addBody(part);
        for (const body of this.targets) body.behavior.reset?.(this, body);
        for (const body of this.targets) {
            body.initialState = body.part.state;
            this.refreshShape(body);
            body.part.baseWidth = body.part.width;
            body.part.baseHeight = body.part.height;
        }
        // 10a8:4913..491a: resolve belt geometry once, after resetting the machine.
        // Unlike ropes, belts retain these anchors while the connected sprites animate.
        world.beltAnchors = new Map(
            this.targets
                .filter(({ part }) => part.beltWidth > 0)
                .map(({ part }) => {
                    const origin = partOrigin(part);
                    return [
                        part.id,
                        {
                            x: origin.x + part.beltPosition[0],
                            y: origin.y + part.beltPosition[1],
                            width: part.beltWidth,
                        },
                    ];
                }),
        );
        this.partOrder = this.targets.map((body) => body.part.id);
        this.refreshOrder();
        this.ropes = new Ropes(this);
        this.goal = new PuzzleGoal(this);
        this.completed = false;
    }

    get updatesPerSecond() {
        return UPDATES_PER_SECOND;
    }

    get elapsedPhysicsSeconds() {
        return this.world.ticks / this.updatesPerSecond;
    }

    addBody(part) {
        const definition = partDefinition(part.type);
        part.flags &= 0xfff0;
        part.baseWidth = part.width;
        part.baseHeight = part.height;
        const body = {
            part,
            behavior: BEHAVIORS.get(part.type),
            x: part.x,
            y: part.y,
            initialX: part.x,
            initialY: part.y,
            initialState: part.state,
            previousX: part.x,
            previousY: part.y,
            olderX: part.x,
            olderY: part.y,
            previousState: part.state,
            olderState: part.state,
            positionX: part.x * POSITION_SCALE,
            positionY: part.y * POSITION_SCALE,
            velocityX: 0,
            velocityY: 0,
            force: 0,
            mass: definition.mass,
            environment: atmosphere(
                this.world.puzzle.gravity,
                this.world.puzzle.airPressure,
                part.type,
            ),
            timer: 0,
            secondaryTimer: 0,
            border: part.appearance & Appearance.HIDDEN ? [] : collisionBorder(part),
            contact: null,
            rolling: false,
            responded: false,
            dynamic:
                part.group === 'moving' ||
                (part.group === 'placed' && !(part.flags & PartFlags.STATIC)),
        };
        this.targets.push(body);
        this.byId.set(part.id, body);
        if (this.partOrder) this.refreshOrder();
        return body;
    }

    refreshOrder() {
        if (this.partOrder) {
            const ordered = this.partOrder.map((id) => this.body(id)).filter(Boolean);
            const fixed = ordered.filter((body) => !body.dynamic).map((body) => body.part);
            const moving = ordered.filter((body) => body.dynamic).map((body) => body.part);
            for (const body of this.targets) {
                if (this.partOrder.includes(body.part.id)) continue;
                insertPart(body.dynamic ? moving : fixed, body.part, body.dynamic, (part) => {
                    const entry = this.body(part.id);
                    return { x: entry.initialX, y: entry.initialY };
                });
            }
            this.world.runtimeOrder = [...fixed, ...moving];
            this.partOrder = this.world.runtimeOrder.map((part) => part.id);
            this.targets = this.partOrder.map((id) => this.body(id));
        }
        this.bodies = this.targets.filter((body) => body.dynamic);
        this.mechanisms = this.targets.filter((body) => !body.dynamic);
    }

    // Insertions before the current list item are visited next tick; insertions after it
    // participate immediately, just as in the original linked-list traversal.
    *movingParts() {
        let body = this.bodies[0];
        while (body) {
            yield body;
            body = this.bodies[this.bodies.indexOf(body) + 1];
        }
    }

    *fixedParts() {
        let body = this.mechanisms[0];
        while (body) {
            yield body;
            body = this.mechanisms[this.mechanisms.indexOf(body) + 1];
        }
    }

    body(id) {
        return this.byId.get(id) ?? null;
    }

    setState(body, state) {
        body.part.state = state;
        this.refreshShape(body);
    }

    refreshShape(body) {
        const part = body.part;
        if (part.appearance & Appearance.HIDDEN) return;
        updatePartSize(part, this.options.frameSize);
        if (body.collisions !== false && !body.borderFrozen) body.border = collisionBorder(part);
    }

    hide(body) {
        body.part.appearance |= Appearance.HIDDEN;
        body.contact = null;
    }

    get soundTime() {
        // Schedule effects in playback time so changing speed cannot queue stops seconds ahead.
        const interval = this.options.playbackIntervalMs ?? UPDATE_INTERVAL_MS;
        return ((this.world.ticks + 1) * interval) / 1000;
    }

    sound(id, options) {
        this.options.audio?.playEffect(id, this.soundTime, options);
    }

    loopSound(id, restart = true) {
        // Native loop flags keep a mechanism active even when it does not restart its sample.
        this.loopSounds.add(id);
        if (restart) this.sound(id);
    }

    loopSample(id) {
        this.loopSounds.add(id);
        this.options.audio?.playLoopEffect?.(id, this.soundTime);
    }

    playCollisionSound(body, target, movingContact) {
        const firstEffect = IMPACT_SOUND_EFFECTS.get(body.part.type);
        const secondEffect = movingContact ? IMPACT_SOUND_EFFECTS.get(target.part.type) : null;
        if (!firstEffect && !secondEffect) return;
        if (!movingContact && body.rolling) return;
        const relativeX = body.velocityX - (movingContact ? target.velocityX : 0);
        const relativeY = body.velocityY - (movingContact ? target.velocityY : 0);
        const normalSpeed = rotate(relativeX, relativeY, body.contact.angle).y;
        if (normalSpeed <= 0) return;
        let reducedMass;
        if (movingContact) {
            const firstMass = partDefinition(body.part.type).mass;
            const secondMass = partDefinition(target.part.type).mass;
            reducedMass = (firstMass * secondMass) / (firstMass + secondMass);
        }
        const types = [body.part.type];
        if (secondEffect && secondEffect !== firstEffect) types.push(target.part.type);
        for (const type of types) {
            const effect = IMPACT_SOUND_EFFECTS.get(type);
            if (!effect) continue;
            // Balls respond to their share of the impulse. A bucket's resonance also
            // makes impacts from light objects audible, using their relative approach speed.
            const impactSpeed =
                movingContact && type !== PartType.BUCKET
                    ? (normalSpeed * reducedMass) / partDefinition(type).mass
                    : normalSpeed;
            this.playImpactSound(type, impactSpeed);
        }
    }

    playImpactSound(type, impactSpeed) {
        const effect = IMPACT_SOUND_EFFECTS.get(type);
        if (!effect || impactSpeed <= MIN_IMPACT_SOUND_SPEED) return;
        const strength = Math.min(
            1,
            (impactSpeed - MIN_IMPACT_SOUND_SPEED) /
                (FULL_IMPACT_SOUND_SPEED - MIN_IMPACT_SOUND_SPEED),
        );
        this.sound(effect, { volume: strength * strength });
    }

    clampVelocity(body) {
        const terminal = body.environment.terminalVelocity;
        body.velocityX = Math.max(-terminal, Math.min(terminal, body.velocityX));
        body.velocityY = Math.max(-terminal, Math.min(terminal, body.velocityY));
    }

    applyAcceleration(body, x, y) {
        if (x) body.velocityX = signed(body.velocityX + x);
        if (y) body.velocityY = signed(body.velocityY + y);
        this.clampVelocity(body);
    }

    launch(body, angle, speed) {
        body.velocityX = signed(Math.imul(sine(angle), speed) >> 14);
        body.velocityY = signed(Math.imul(cosine(angle), speed) >> 14);
    }

    setPosition(body, x, y) {
        body.x = body.part.x = x;
        body.y = body.part.y = y;
        body.positionX = x * POSITION_SCALE;
        body.positionY = y * POSITION_SCALE;
    }

    shiftX(body, delta) {
        body.x += delta;
        body.part.x = body.x;
        body.positionX = body.x * POSITION_SCALE;
        this.refreshShape(body);
    }

    overlaps(body) {
        return overlapsAnother(body, this.targets);
    }

    beltPartner(body) {
        for (const part of this.world.visibleParts) {
            if (part.type !== PartType.BELT || !part.belt?.includes(body.part.id)) continue;
            return this.body(part.belt.find((id) => id !== body.part.id));
        }
        return null;
    }

    // 1090:1094: edge-to-edge neighborhood with signed, nonzero nearest gaps.
    nearby(body, { left = 0, right = 0, top = 0, bottom = 0, moving = true, fixed = true }) {
        const result = [];
        for (const other of this.targets) {
            if (body === other || other.part.appearance & Appearance.HIDDEN) continue;
            if (other.dynamic ? !moving : !fixed) continue;
            const leftGap = other.x + other.part.width - body.x;
            const rightGap = other.x - body.x - body.part.width;
            const topGap = other.y + other.part.height - body.y;
            const bottomGap = other.y - body.y - body.part.height;
            if (leftGap < left || rightGap > right || topGap < top || bottomGap > bottom) continue;
            const nearest = (negative, positive) =>
                Math.abs(positive) < Math.abs(negative)
                    ? Math.max(positive, 1)
                    : Math.min(negative, -1);
            result.unshift({
                body: other,
                distanceX: nearest(leftGap, rightGap),
                distanceY: nearest(topGap, bottomGap),
            });
        }
        return result;
    }

    // 1090:11dc: head insertion reverses the order of the original part traversal.
    interactions(body, { left = 0, right = 0, top = 0, bottom = 0, moving = true, fixed = true }) {
        return this.targets
            .filter((other) => {
                if (body === other || other.part.appearance & Appearance.HIDDEN) return false;
                if (other.dynamic ? !moving : !fixed) return false;
                const width = other.part.type === PartType.TEAPOT ? 30 : other.part.width;
                return (
                    other.x + width > body.x + left &&
                    other.x < body.x + right &&
                    other.y + other.part.height > body.y + top &&
                    other.y < body.y + bottom
                );
            })
            .reverse();
    }

    // 1070:1b36. The intact bowl and its fragments have different collision borders.
    breakBowl(body) {
        if (body.part.state >= 11) return;
        this.setState(body, 11);
        this.sound(10);
    }

    ignite(body) {
        if (body.behavior.ignite) body.behavior.ignite(this, body);
    }

    spawn(type, x, y, group) {
        if (!BEHAVIORS.has(type))
            throw new UnsupportedPartError(`Unsupported spawned part: ${PART_NAMES[type]}.`);
        const id = Math.max(-1, ...this.world.parts.map((part) => part.id)) + 1;
        const part = createPart(type, id, x, y);
        part.group = group ?? (part.flags & PartFlags.STATIC ? 'fixed' : 'moving');
        part.flags |= 0x10;
        this.world.parts.push(part);
        const body = this.addBody(part);
        body.behavior.reset?.(this, body);
        this.refreshShape(body);
        // 1078:020b: factory base dimensions follow the initial resolved image dimensions.
        part.baseWidth = part.width;
        part.baseHeight = part.height;
        return body;
    }

    // 10a8:22fa: a temporary copy keeps the original part's configuration.
    clone(body) {
        const part = structuredClone(body.part);
        part.id = Math.max(-1, ...this.world.parts.map((item) => item.id)) + 1;
        part.flags |= 0x10;
        this.world.parts.push(part);
        return this.addBody(part);
    }

    // 1048:06f4: the dangling end becomes a moving, ephemeral rope fragment.
    detachRope(body, slot = 0) {
        const part = body.part;
        const rope = this.world.visibleParts.find(
            (candidate) =>
                candidate.type === PartType.ROPE &&
                candidate.ropes[0].connection?.parts.some(
                    (id, index) =>
                        id === part.id && candidate.ropes[0].connection.slots[index] === slot,
                ),
        );
        if (!rope) return;
        const connection = rope.ropes[0].connection;
        const index = connection.parts.indexOf(part.id);
        const position = part.ropes[slot].position;
        const fragment = this.spawn(
            PartType.SEVERED_ROPE,
            body.x + position[0],
            body.y + position[1],
        );
        fragment.part.links[0] = part.links[slot];
        const neighbor = this.world.part(part.links[slot]);
        if (neighbor)
            neighbor.links = neighbor.links.map((id) => (id === part.id ? fragment.part.id : id));
        connection.parts[index] = fragment.part.id;
        connection.slots[index] = 0;
        fragment.part.ropes[0].connection = connection;
        part.ropes[slot].connection = null;
        part.links[slot] = 0xffff;
    }

    // Mechanisms in the original update see passengers before that tick's motion pass.
    mechanismPosition(body) {
        return body;
    }

    // 10a8:4509: stronger requests may coexist; equal/weaker duplicates are rejected.
    requestUpdate(source, target, drive) {
        if (
            this.pendingUpdates.some(
                (entry) => entry.body === target && entry.force >= source.force,
            )
        )
            return false;
        const index = this.pendingUpdates.findIndex((entry) => entry.force < source.force);
        const entry = { body: target, force: source.force, drive };
        if (drive !== undefined) {
            target.part.secondaryState = drive;
            target.force = source.force;
        }
        this.pendingUpdates.splice(index < 0 ? this.pendingUpdates.length : index, 0, entry);
        return true;
    }

    updateMechanism(body) {
        if (!(body.part.appearance & (Appearance.HIDDEN | Appearance.HANDLED))) {
            body.behavior.update?.(this, body);
            this.refreshShape(body);
        }
    }

    // 1080:1777: movement, sweeps and rope correction precede contact responses.
    move(body) {
        if (body.part.appearance & Appearance.HIDDEN) return;
        if (body.part.type !== PartType.TEAPOT) body.behavior.update?.(this, body);
        advanceMotion(body, body.environment);
        this.refreshShape(body);
        body.part.flags &= 0xfff0;
        detectContacts(body, this.targets);
        this.constrainRope(body);
        body.part.x = body.x;
        body.part.y = body.y;
    }

    // 1080:17de..1828 preserves the first sweep's support when a rope does not move the part.
    constrainRope(body) {
        if (!this.ropes.line(body)) return;
        const changed = this.ropes.constrain(body);
        if (changed) body.part.flags &= 0xfff0;
        const contact = body.contact;
        const left = body.contactLeft;
        const right = body.contactRight;
        const flags = body.part.flags & 7;
        // The original clears only the contact pointer before the second sweep, not its flags.
        if (!changed) body.contact = null;
        detectContacts(body, this.targets);
        if (!changed) {
            body.part.flags |= flags;
            body.rolling = !!(body.part.flags & 1);
            if (!body.contact) {
                body.contact = contact;
                body.contactLeft = left;
                body.contactRight = right;
            }
        }
    }

    update({ continueAfterCompletion = false } = {}) {
        if (this.completed && !continueAfterCompletion) return;
        this.refreshOrder();
        this.previousLoopSounds = this.loopSounds;
        this.loopSounds = new Set();
        for (const body of this.targets) {
            body.olderX = body.previousX;
            body.olderY = body.previousY;
            body.previousX = body.x;
            body.previousY = body.y;
            body.olderState = body.previousState;
            body.previousState = body.part.state;
            body.responded = false;
        }
        // 1080:1464: reset per-tick markers, then priority devices, gears and ordinary devices.
        for (const body of this.fixedParts()) body.part.appearance &= 0xf9bf;
        const requests = this.pendingUpdates;
        this.pendingUpdates = [];
        for (const entry of requests) this.updateMechanism(entry.body);
        for (const body of this.fixedParts())
            if (body.part.appearance & Appearance.PRIORITY_UPDATE) this.updateMechanism(body);
        for (const body of this.fixedParts())
            if (body.part.type === PartType.GEAR) this.updateMechanism(body);
        for (const body of this.fixedParts())
            if (!(body.part.appearance & 0x2840)) this.updateMechanism(body);
        for (const body of this.movingParts())
            if (body.part.type === PartType.TEAPOT) body.behavior.update?.(this, body);
        for (const body of this.movingParts()) {
            if (!(body.part.appearance & Appearance.HIDDEN)) accelerate(body, body.environment);
            body.mass = partDefinition(body.part.type).mass;
        }
        // Buckets gain their contents' mass before moving, then carry them after collision tests.
        for (const body of this.movingParts()) body.part.properties &= 0xffef;
        for (const body of this.movingParts()) {
            if (body.part.type !== PartType.BUCKET) this.move(body);
        }
        const buckets = this.bodies.filter((body) => body.part.type === PartType.BUCKET);
        for (const body of buckets) {
            for (const item of collectBucketContents(this, body))
                body.mass = Math.min(32000, body.mass + item.mass);
        }
        for (const body of buckets) {
            collectBucketContents(this, body);
            this.move(body);
        }
        for (const body of buckets)
            carryBucketContents(this, body, collectBucketContents(this, body));
        for (const body of this.movingParts()) {
            if (
                !body.contact ||
                body.responded ||
                body.part.flags & 8 ||
                body.part.appearance & Appearance.HIDDEN
            )
                continue;
            const target = body.contact.target;
            if (body.part.type === PartType.MEL_SCHLEMMING)
                body.behavior.contact(this, body, target);
            if (target.behavior.contact && !target.behavior.contact(this, body, target)) continue;
            if (!body.contact) continue;
            const movingContact =
                target.part.type === PartType.EIGHT_BALL ||
                (target.dynamic &&
                    !(body.part.appearance & 0x8000) &&
                    !(target.part.appearance & 0x8000));
            this.playCollisionSound(body, target, movingContact);
            if (movingContact) collideMovingBodies(body, target);
            else if (body.rolling && body.part.type !== PartType.MEL_SCHLEMMING)
                rollOnSurface(body);
            else bounceOffSurface(body);
        }
        for (const body of this.targets) {
            body.part.x = body.x;
            body.part.y = body.y;
        }
        for (const id of this.previousLoopSounds) {
            if (!this.loopSounds.has(id)) this.options.audio?.stopEffect?.(id, this.soundTime);
        }
        this.world.ticks++;
        if (!this.completed && !this.world.puzzle.freeform) this.completed = this.goal.evaluate();
    }

    stop() {
        this.world.restore(this.design);
    }
}
