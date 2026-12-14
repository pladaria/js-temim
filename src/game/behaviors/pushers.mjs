import { ExtraEffect } from '../../data/extra-audio.mjs';
import { Appearance, PartType, partDefinition } from '../parts.mjs';
import { signed } from '../math.mjs';
import { RopePull } from '../ropes.mjs';
import { startMouseMotor } from './mechanisms.mjs';
import { lightSwitch } from './mechanisms.mjs';

// 1048:03c0..04c9 and 1080:1ac8..1bfa. Upward strikes use different
// lever thresholds for Ernie's head and Jack's wider spring.
export function strikeAbove(runtime, target, center, jack = false) {
    const part = target.part;
    const delta = center - target.x;
    const flipped = !!(part.appearance & Appearance.FLIP_X);
    switch (part.type) {
        case PartType.TEETER_TOTTER:
            if (part.state === 0 && delta < (jack ? 36 : 26)) part.secondaryState = 1;
            else if (jack && part.state === 1) part.secondaryState = delta < 40 ? 1 : -1;
            else if (part.state === 2 && delta > (jack ? 44 : 54)) part.secondaryState = -1;
            break;
        case PartType.MOUSE_MOTOR:
            startMouseMotor(runtime, target);
            break;
        case PartType.BOB_THE_FISH:
            runtime.breakBowl(target);
            break;
        case PartType.BELLOWS:
            if (part.state === 0 && (flipped ? delta > (jack ? 12 : 20) : delta < (jack ? 44 : 36)))
                part.secondaryState = 1;
            break;
        case PartType.LIGHT_SWITCH:
            if (part.state > 3 && delta > -2 && delta < 20) {
                part.state -= 4;
                lightSwitch.reset(runtime, target);
                runtime.refreshShape(target);
                runtime.sound(17);
                part.secondaryState = part.state !== target.initialState ? 1 : 0;
            }
            break;
        case PartType.SCISSORS:
            if (part.state === 0 && (flipped ? delta > 18 : delta < 24)) part.secondaryState = 1;
            break;
    }
}

// 1080:1a42 and 1048:0ce9.
function impulse(type, glove) {
    const mass = partDefinition(type).mass;
    const limits = glove ? [6, 10, 21, 121, 151, 201, 1801] : [2, 6, 10, 21, 121, 151, 201, 1801];
    const start = glove ? 6656 : 6144;
    const index = limits.findIndex((limit) => mass < limit);
    return start - 512 * (index < 0 ? limits.length : index);
}

export const jackInTheBox = {
    update(runtime, body) {
        const part = body.part;
        if (part.state < 8) {
            if (part.secondaryState) {
                part.state +=
                    part.appearance & Appearance.FLIP_X
                        ? -part.secondaryState
                        : part.secondaryState;
                if (part.state === 8) {
                    part.state = 0;
                    body.timer++;
                } else if (part.state === -1) {
                    part.state = 7;
                    body.timer++;
                }
                if (body.timer === 6) {
                    runtime.sound(ExtraEffect.JACK_POP);
                    part.state = 8;
                }
            }
        } else if (part.state !== 18) part.state++;
        if (part.state < 8 && part.secondaryState) runtime.loopSample(ExtraEffect.JACK_CRANK);
        runtime.refreshShape(body);
        if (part.state < 8 || part.state >= 11) return;
        const center = body.x + (part.width >> 1);
        for (const target of runtime.interactions(body, {
            left: 0,
            right: 31,
            top: [-21, -34, -59][part.state - 8],
            bottom: 0,
        })) {
            if (!target.dynamic) strikeAbove(runtime, target, center, true);
            else {
                const speed = impulse(target.part.type, false);
                target.velocityX = part.appearance & Appearance.FLIP_X ? speed : -speed;
                target.velocityY = -speed;
            }
        }
    },
};

export const boxingGlove = {
    contact(_runtime, mover, target) {
        if (mover.contact.borderIndex === 2) target.part.secondaryState = 1;
        return true;
    },
    update(runtime, body) {
        const part = body.part;
        if (part.secondaryState && part.state !== 9) {
            if (part.state === 0) runtime.sound(ExtraEffect.BOXING_GLOVE_PUNCH);
            runtime.setState(body, part.state + 1);
        }
        if (part.state !== 2 && part.state !== 3) return;
        const flipped = !!(part.appearance & Appearance.FLIP_X);
        for (const target of runtime.interactions(body, {
            left: flipped ? 48 : part.state === 2 ? -32 : -82,
            right: flipped ? (part.state === 2 ? 80 : 130) : 0,
            top: 0,
            bottom: 31,
        })) {
            if (target.dynamic) {
                target.part.properties |= 0x400;
                target.velocityX = (flipped ? 1 : -1) * impulse(target.part.type, true);
            } else if (target.part.type === PartType.MOUSE_MOTOR) {
                startMouseMotor(runtime, target);
                target.part.properties |= 0x400;
            } else if (target.part.type === PartType.BOB_THE_FISH) {
                runtime.breakBowl(target);
                target.part.properties |= 0x400;
            }
        }
    },
};

export const plunger = {
    reset(_runtime, body) {
        body.part.ropes[0].position = [
            body.part.appearance & Appearance.FLIP_X ? 11 : 114,
            body.part.state * 5,
        ];
    },
    contact(_runtime, mover, target) {
        if (
            mover.contact.borderIndex === 0 ||
            (mover.velocityY > 0 &&
                signed(mover.contact.angle + 2048) < 4096 &&
                mover.y + mover.part.designHeight < target.y + 12)
        )
            target.part.secondaryState = 1;
        return true;
    },
    update(runtime, body) {
        if (!body.part.secondaryState) return;
        if (body.part.state === 1) {
            runtime.sound(8);
            runtime.spawn(
                PartType.EXPLOSION,
                body.x - 16 + (body.part.appearance & Appearance.FLIP_X ? 96 : 0),
                body.y,
                'fixed',
            );
        }
        if (body.part.state !== 2) {
            runtime.setState(body, body.part.state + 1);
            plunger.reset(runtime, body);
        }
    },
    pull(runtime, _source, target, _slot, flags) {
        if (flags === RopePull.SLACK) {
            const line = runtime.ropes.line(target);
            if (line) line.slackCount = (line.slackCount ?? 0) + 1;
            return 0;
        }
        const vertical = flags & (RopePull.UP | RopePull.DOWN);
        if (vertical === RopePull.UP || (vertical === RopePull.DOWN && target.part.state === 2))
            return 1;
        if (!(flags & RopePull.PROBE) && vertical === RopePull.DOWN && !target.part.secondaryState)
            target.part.secondaryState = 1;
        return 0;
    },
};
