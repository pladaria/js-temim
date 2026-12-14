import { ExtraEffect } from '../../data/extra-audio.mjs';
import { Appearance, PartType } from '../parts.mjs';
import { detonate } from './fire.mjs';
import { direction, signed, word } from '../math.mjs';

// 1048:06c6 / 06f4. Popping is a seven-frame state machine, including the final removal.
export const balloon = {
    update(runtime, body) {
        const part = body.part;
        if (!part.secondaryState) return;
        part.appearance |= Appearance.HANDLED;
        if (part.state === 6) {
            runtime.hide(body);
            return;
        }
        if (part.secondaryState === 1) runtime.detachRope(body);
        if (part.state === 0) runtime.sound(ExtraEffect.BALLOON_POP);
        runtime.setState(body, part.state + 1);
    },
    contact(_runtime, mover, target) {
        if (mover.part.type === PartType.BULLET) target.part.secondaryState = 1;
        return true;
    },
};

// 1080:02ac / 0352. Preserve the negative-velocity saturation quirk in this edition.
export const conveyor = {
    update(runtime, body) {
        const part = body.part;
        const other = runtime.beltPartner(body);
        if (
            part.secondaryState &&
            other?.part.type === PartType.GEAR &&
            other.previousState === other.olderState
        )
            part.secondaryState = 0;
        if (!part.secondaryState) return;
        runtime.loopSample(ExtraEffect.CONVEYOR_LOOP);
        const firstFrame = Math.trunc(part.state / 7) * 7;
        const frame = part.state - firstFrame;
        part.state = firstFrame + ((frame + Math.sign(part.secondaryState) + 7) % 7);
    },
    contact(_runtime, mover, target) {
        let drive = target.part.secondaryState;
        const contact = mover.contact;
        const angle = signed(contact.angle);
        if (contact.borderIndex === 0 || (angle > -2049 && angle < 2049)) {
            // Top and near-horizontal contacts follow the belt direction.
        } else if (contact.borderIndex === 2) drive = -drive;
        else return true;
        if (drive > 0) mover.velocityX = Math.min(4096, signed(mover.velocityX + 4096));
        else if (drive < 0) {
            mover.velocityX = signed(mover.velocityX - 4096);
            if (mover.velocityX < 4096) mover.velocityX = -4096;
        }
        return true;
    },
};

// 10d0:0900 / 0a4e. Compression precedes the impulse; frame 3 releases the load.
export const trampoline = {
    update(runtime, body) {
        const part = body.part;
        if (!part.secondaryState) return;
        // At 60 Hz contact may occur between mechanism ticks. Preserve the full first
        // compression interval instead of advancing the animation on the next short substep.
        if (
            runtime.motionTimeScale < 1 &&
            part.state === 0 &&
            body.compressionStartedAt !== undefined &&
            runtime.elapsedPhysicsSeconds - body.compressionStartedAt + 1e-9 < 1 / runtime.logicRate
        )
            return;
        part.state++;
        if (part.state === 3) runtime.sound(ExtraEffect.TRAMPOLINE_SPRING, { playbackRate: 2 });
        if (part.state === 5) {
            part.state = 0;
            part.secondaryState = 0;
            delete body.compressionStartedAt;
        }
        runtime.refreshShape(body);
    },
    contact(runtime, mover, target) {
        if (mover.contact.borderIndex !== 0) return true;
        const width =
            mover.part.type === PartType.MEL_SCHLEMMING ? mover.part.designWidth : mover.part.width;
        const offset = mover.x + (width >> 1) - (target.x + (target.part.width >> 1));
        if (offset > -15 && offset < 15) {
            if (!target.part.secondaryState && runtime.motionTimeScale < 1)
                target.compressionStartedAt = runtime.elapsedPhysicsSeconds;
            target.part.secondaryState = 1;
            if (Math.abs(mover.velocityX) >= 1024) mover.velocityX >>= 1;
            mover.contact = null;
            mover.rolling = false;
            mover.positionY = mover.y * 512;
            if (target.part.state === 3) {
                mover.velocityY = signed(-Math.abs(mover.velocityY) - 1024);
                runtime.clampVelocity(mover);
            }
            return false;
        }
        if (mover.part.type === PartType.MEL_SCHLEMMING) {
            mover.velocityY = 0;
            if (mover.part.state > 5 && mover.part.state < 9) runtime.setState(mover, 9);
        }
        return true;
    },
};

// 1048:0fbc / 10cc. Original quantized direction and L1-based speed estimate.
export const bumper = {
    update(runtime, body) {
        if (body.part.secondaryState) {
            runtime.sound(26);
            runtime.setState(body, 1);
            body.part.secondaryState = 0;
        } else if (body.part.state) runtime.setState(body, 0);
    },
    contact(runtime, mover, target) {
        target.part.properties |= 0x80;
        const small = Math.min(Math.abs(mover.velocityX), Math.abs(mover.velocityY));
        const speed = Math.max(
            7168,
            Math.max(Math.abs(mover.velocityX), Math.abs(mover.velocityY)) +
                (small >> 2) +
                (small >> 3),
        );
        const angle = direction(
            target.x + (target.part.width >> 1) - (mover.x + (mover.part.width >> 1)),
            mover.y + (mover.part.height >> 1) - (target.y + (target.part.height >> 1)),
        );
        runtime.launch(mover, angle, speed);
        target.part.secondaryState = 1;
        return false;
    },
};

// 1088:178c. Only the original three nail normals puncture balloons.
export const nail = {
    contact(_runtime, mover) {
        if (
            mover.part.type === PartType.BALLOON &&
            [0x5e00, 0x8000, 0x9c90].includes(word(mover.contact.angle))
        )
            mover.part.secondaryState = 1;
        return true;
    },
};

// 1070:1aae / 1ae5 / 1b36. Breaking the bowl switches to a three-point shard border.
export const fish = {
    update(runtime, body) {
        const part = body.part;
        if (body.secondaryTimer < 20) part.state++;
        if (part.state < 23) {
            if (part.state === 11) part.state = 0;
        } else {
            part.state = 14;
            body.secondaryTimer++;
        }
        if (part.state !== body.previousState) runtime.refreshShape(body);
    },
    contact(runtime, _mover, target) {
        if (target.part.state < 11) {
            runtime.breakBowl(target);
            return false;
        }
        return true;
    },
};

// 1048:0e9e / 0f3e. A bullet keeps its original full-speed flight until impact.
export const bullet = {
    update(runtime, body) {
        if (body.part.state === 2) {
            runtime.hide(body);
            return;
        }
        if (body.part.state === 0) {
            if (body.velocityX !== 12288 && body.velocityX !== -12288) {
                body.collisions = false;
                body.border = [];
                runtime.setState(body, 1);
                runtime.sound(11);
            }
        } else runtime.setState(body, body.part.state + 1);
    },
    contact(runtime, mover, target) {
        if (mover.part.type === PartType.BALLOON) mover.part.secondaryState = 1;
        else if (mover.part.type === PartType.DYNAMITE) detonate(runtime, mover);
        else if (mover.part.type === PartType.LIGHT_SWITCH) target.velocityX--;
        return true;
    },
};
