import { Appearance, PartType, partDefinition } from '../parts.mjs';
import { startMouseMotor } from './mechanisms.mjs';
import { signed } from '../math.mjs';

export function extinguish(runtime, body) {
    if (body.part.type !== PartType.CANDLE) return;
    body.secondaryTimer = 0;
    body.part.secondaryState = 0;
    runtime.setState(body, 0);
}

// 1048:099e / 1070:0676. Force decays by the original signed edge distance.
function blow(runtime, body, reach, force, isFan) {
    const flipped = !!(body.part.appearance & Appearance.FLIP_X);
    for (const { body: target, distanceX } of runtime.nearby(body, {
        left: flipped ? -reach : 0,
        right: flipped ? 0 : reach,
        top: -10,
        bottom: 0,
    })) {
        if (target.dynamic) {
            const strength = Math.imul(flipped ? -force : force, 256 - Math.abs(distanceX)) >> 8;
            target.velocityX = signed(
                target.velocityX + Math.trunc(strength / partDefinition(target.part.type).mass),
            );
            runtime.clampVelocity(target);
            extinguish(runtime, target);
        } else if (
            target.part.type === PartType.WINDMILL &&
            (!isFan || Math.abs(distanceX) < 200)
        ) {
            target.part.secondaryState = 1;
            target.secondaryTimer = 20;
        }
    }
}

export const fan = {
    update(runtime, body) {
        if (!body.part.secondaryState) return;
        runtime.loopSound(9, body.part.state === body.previousState);
        runtime.setState(body, (body.part.state + 1) % 4);
        blow(runtime, body, 256, 4096, true);
    },
};

export const bellows = {
    update(runtime, body) {
        body.part.appearance |= Appearance.HANDLED;
        if (body.part.secondaryState === 1 && body.part.state !== 2) {
            body.part.state++;
            blow(runtime, body, 128, 2048, false);
        } else if (body.part.secondaryState === -1 && body.part.state !== 0) body.part.state--;
        if (body.part.state !== body.previousState) {
            if (body.previousState === 0 || body.previousState === 2) runtime.sound(18);
            runtime.refreshShape(body);
        }
    },
    contact(_runtime, mover, target) {
        const edges = target.part.appearance & Appearance.FLIP_X ? [1, 3] : [0, 4];
        if (edges.includes(mover.contact.borderIndex)) target.part.secondaryState = 1;
        return true;
    },
};

function suctionForMass(mass) {
    if (mass < 2) return 3072;
    if (mass < 6) return 2560;
    if (mass < 10) return 2048;
    if (mass < 21) return 1536;
    if (mass < 121) return 1024;
    if (mass < 151) return 512;
    if (mass < 201) return 256;
    return 128;
}

// 10d0:0b4c / 0d94 / 0e0f. Startup and coast-down occupy frames 0..4.
export const vacuum = {
    update(runtime, body) {
        const part = body.part;
        if (!part.secondaryState) {
            if (part.state) runtime.setState(body, part.state < 5 ? part.state - 1 : 4);
            return;
        }
        runtime.loopSound(21, part.state === body.previousState);
        runtime.setState(body, part.state === 8 ? 5 : part.state + 1);
        const center = body.x + (part.width >> 1);
        // The original reuses this local between candidates; see behavior-reference notes.
        let strength = 0;
        for (const { body: target, distanceY } of runtime.nearby(body, {
            left: 0,
            right: 0,
            top: 0,
            bottom: 64,
            fixed: false,
        })) {
            const targetCenter = target.x + (target.part.width >> 1);
            if (target.y > body.y + 44) {
                target.rolling = false;
                if (target.y < body.y + 47) {
                    if (target.part.type === PartType.BALLOON) target.part.secondaryState = 1;
                    else {
                        runtime.hide(target);
                        target.part.properties |= 0x100;
                        if (target.part.type === PartType.MORT_THE_MOUSE) runtime.sound(13);
                    }
                }
                if (target.velocityY > -1024) {
                    strength =
                        Math.imul(
                            suctionForMass(partDefinition(target.part.type).mass),
                            80 - Math.abs(distanceY),
                        ) >> 6;
                    target.velocityY = signed(target.velocityY - strength);
                    runtime.clampVelocity(target);
                    target.velocityY = Math.max(-1024, target.velocityY);
                }
                if (target.y !== target.olderY) {
                    if (target.part.type === PartType.MEL_SCHLEMMING && target.part.state < 6)
                        runtime.setState(target, 6);
                    const horizontal = strength >> 1;
                    if (targetCenter < center - 4) {
                        if (target.velocityX < 512)
                            target.velocityX = Math.min(512, signed(target.velocityX + horizontal));
                    } else if (targetCenter > center + 4) {
                        if (target.velocityX > -512)
                            target.velocityX = Math.max(
                                -512,
                                signed(target.velocityX - horizontal),
                            );
                    } else if (target.velocityX > 0) {
                        target.velocityX = Math.max(0, signed(target.velocityX - horizontal));
                    } else target.velocityX = Math.min(0, signed(target.velocityX + horizontal));
                }
            }
            extinguish(runtime, target);
        }
    },
    contact(runtime, mover, target) {
        if (
            !target.part.secondaryState ||
            (mover.contact.borderIndex !== 5 && mover.contact.angle !== 0x8000)
        )
            return true;
        if (mover.part.type === PartType.BALLOON) mover.part.secondaryState = 1;
        else {
            runtime.hide(mover);
            mover.part.properties |= 0x100;
            if (mover.part.type === PartType.MORT_THE_MOUSE) runtime.sound(13);
        }
        return false;
    },
};

// 10b0:008d / 0220. Heating is a consecutive-contact counter, followed by 40 ticks of steam.
export const teapot = {
    update(runtime, body) {
        const part = body.part;
        if (!part.secondaryState) {
            if (part.state !== 0) {
                if (body.secondaryTimer !== 0) body.secondaryTimer--;
                if (body.secondaryTimer === 0) part.state = 0;
                else part.state = part.state === 11 ? 6 : part.state + 1;
                runtime.refreshShape(body);
            }
        } else {
            if (body.secondaryTimer < 20 && part.state === 0) body.secondaryTimer++;
            else body.secondaryTimer = 40;
            if (body.secondaryTimer === 40) {
                part.state = part.state === 11 ? 6 : part.state + 1;
                runtime.refreshShape(body);
            }
            part.secondaryState = 0;
        }
        if (part.state < 6 || part.state >= 12) return;
        runtime.loopSound(25);
        const flipped = !!(part.appearance & Appearance.FLIP_X);
        if (!flipped && body.velocityX < 256) body.velocityX = signed(body.velocityX + 32);
        else if (flipped && body.velocityX > -256) body.velocityX = signed(body.velocityX - 32);
        for (const target of runtime.interactions(body, {
            left: flipped ? 30 : -45,
            right: flipped ? 75 : 0,
            top: -35,
            bottom: 0,
        })) {
            if (!target.dynamic) {
                if (target.part.type === PartType.WINDMILL) {
                    target.part.secondaryState = 1;
                    target.secondaryTimer = 20;
                } else if (target.part.type === PartType.MOUSE_MOTOR)
                    startMouseMotor(runtime, target);
            } else {
                const force = partDefinition(target.part.type).mass < 151 ? 1536 : 1024;
                if (!flipped && target.velocityX > -1536)
                    target.velocityX = signed(target.velocityX - force);
                else if (flipped && target.velocityX < 1536)
                    target.velocityX = signed(target.velocityX + force);
                if (target.velocityY > -1536) target.velocityY = signed(target.velocityY - force);
                runtime.clampVelocity(target);
                extinguish(runtime, target);
            }
        }
    },
};
