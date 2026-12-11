import { signed } from '../math.mjs';
import { strikeAbove } from './pushers.mjs';
import { Appearance, PartType } from '../parts.mjs';

function moveCat(runtime, body, reverseIfBlocked) {
    const direction = body.part.appearance & Appearance.FLIP_X ? 32 : -32;
    const originalX = body.x;
    body.timer = 0;
    runtime.shiftX(body, direction);
    if (!runtime.overlaps(body)) {
        body.part.state = 2;
        return;
    }
    if (reverseIfBlocked) {
        runtime.shiftX(body, -direction * 2);
        if (!runtime.overlaps(body)) {
            body.part.state = 2;
            body.part.appearance ^= Appearance.FLIP_X;
            return;
        }
    }
    runtime.shiftX(body, originalX - body.x);
    body.part.state = 0;
}

// 1048:148a / 14cf. Walking consists of 32-pixel steps followed by pose animation.
export const cat = {
    reset(_runtime, body) {
        body.borderFrozen = true;
    },
    contact(runtime, _mover, target) {
        if (!target.part.state) {
            target.timer = 0;
            runtime.setState(target, 1);
            runtime.sound(7);
        }
        return true;
    },
    update(runtime, body) {
        const part = body.part;
        if (part.appearance & Appearance.FLIP_Y) {
            if (part.flags & 2) {
                part.appearance &= ~Appearance.FLIP_Y;
                part.state = 0;
            }
        } else if (Math.abs(body.y - body.olderY) < 2 || part.state > 1) {
            if (part.state === 1) {
                if (++body.timer > 12) moveCat(runtime, body, true);
            } else {
                const walking = part.state !== 0;
                if (walking && ++part.state === 10) part.state = 0;
                if (!part.state || part.state > 7) {
                    const flipped = !!(part.appearance & Appearance.FLIP_X);
                    for (const { body: target, distanceX } of runtime.nearby(body, {
                        left: flipped ? 0 : -240,
                        right: flipped ? 240 : 0,
                        top: 0,
                        bottom: 0,
                    })) {
                        let interest = -1;
                        if (target.part.type === PartType.BOB_THE_FISH) {
                            interest = target.part.state < 11 ? 96 : 292;
                        } else if (target.part.type === PartType.MORT_THE_MOUSE) {
                            const dx = target.x - body.x + 16;
                            const dy = target.y - body.y;
                            if (dx > 0 && dx < 56 && dy > 0 && dy < 40) {
                                part.properties |= 0x80;
                                runtime.hide(target);
                                target.part.properties |= 0x200;
                                runtime.sound(13);
                            } else interest = walking ? 192 : 128;
                        }
                        if (Math.abs(distanceX) < interest && !part.state) {
                            moveCat(runtime, body, false);
                            break;
                        }
                    }
                }
            }
        } else if (body.timer < 5) body.timer++;
        else {
            part.appearance |= Appearance.FLIP_Y;
            part.state = 1;
            body.timer = 0;
        }
        if (part.state !== body.previousState) runtime.refreshShape(body);
    },
};

// 1090:0ebe. The nearest cat takes precedence over cheese; running alternates 3/4 pixels.
export const mouse = {
    update(runtime, body) {
        const part = body.part;
        if (body.timer) {
            body.timer--;
            part.state ^= 1;
            const step = part.state ? 4 : 3;
            runtime.shiftX(body, part.appearance & Appearance.FLIP_X ? step : -step);
        } else if (body.rolling) {
            let cat = 400;
            let cheese = 400;
            for (const { body: target, distanceX } of runtime.nearby(body, {
                left: -256,
                right: 256,
                top: -8,
                bottom: 8,
                fixed: false,
            })) {
                if (
                    target.part.type === PartType.POKEY_THE_CAT &&
                    Math.abs(distanceX) < 129 &&
                    Math.abs(distanceX) < Math.abs(cat)
                )
                    cat = distanceX;
                if (
                    target.part.type === PartType.CHEESE &&
                    Math.abs(distanceX) < Math.abs(cheese) &&
                    (body.x < target.x || target.x + part.width < body.x)
                )
                    cheese = distanceX;
            }
            if (cat === 400 && cheese !== 400) cat = -cheese;
            if (cat !== 400) {
                part.state = 1;
                body.timer = 5;
                if (cat < 1) {
                    part.appearance |= Appearance.FLIP_X;
                    runtime.shiftX(body, 3);
                } else {
                    part.appearance &= ~Appearance.FLIP_X;
                    runtime.shiftX(body, -3);
                }
            }
        }
        if (part.state !== body.previousState) runtime.refreshShape(body);
    },
};

// 1088:0b30 / 0bf9 / 0d4f. Kelly's belt direction follows the pull, with a 28-tick pause on impact.
export const monkey = {
    reset(_runtime, body) {
        const flipped = !!(body.part.appearance & Appearance.FLIP_X);
        body.part.ropes[0].position = [flipped ? 0x10 : 0x4b, 0x2d];
        body.part.beltPosition = [flipped ? 0x24 : 0x2f, 0x3c];
        body.part.beltWidth = 9;
    },
    contact(runtime, mover, target) {
        if (!target.timer && mover.contact.borderIndex < 3) {
            target.timer = 28;
            target.part.secondaryState = 0;
            runtime.setState(target, target.part.state === 0 ? 5 : 9);
        }
        return true;
    },
    update(runtime, body) {
        const part = body.part;
        const other = runtime.beltPartner(body);
        if (other && !(other.part.appearance & Appearance.PRIORITY_UPDATE))
            other.part.secondaryState = part.secondaryState;
        if (body.timer === 0) {
            if (part.secondaryState) {
                part.ropes[0].position[1] = 53;
                part.state = part.state === 4 ? 1 : part.state + 1;
            }
            if (part.state !== body.previousState) {
                runtime.refreshShape(body);
                runtime.loopSound(2);
            }
        } else if (--body.timer) {
            if (part.state > 8) part.ropes[0].position[1] = 53;
            part.state++;
            if (part.state === 9) part.state = 5;
            else if (part.state === 13) part.state = 9;
            runtime.refreshShape(body);
        } else {
            if (part.state < 9) part.state = 0;
            else {
                runtime.loopSound(2);
                part.secondaryState = part.appearance & Appearance.FLIP_X ? -1 : 1;
                part.state = 1;
            }
            runtime.refreshShape(body);
        }
    },
    pull(runtime, _source, target, _slot, flags) {
        if (flags === 1) {
            const line = runtime.ropes.line(target);
            if (line) line.slackCount = (line.slackCount ?? 0) + 1;
            return 0;
        }
        const vertical = flags & 6;
        if (
            vertical === 2 ||
            (vertical === 4 && (target.part.secondaryState || target.part.state > 8))
        )
            return 1;
        if ((flags & 0x8006) === 4 && !target.part.secondaryState) {
            if (target.part.state < 5 || target.part.state > 8) {
                runtime.loopSound(2);
                target.part.secondaryState = target.part.appearance & Appearance.FLIP_X ? -1 : 1;
            } else target.part.state += 4;
        }
        return 0;
    },
};

// 1048:0000 / 0259. Ernie distinguishes edible creatures, the springy tail and the head.
export const alligator = {
    contact(runtime, mover, target) {
        const flipped = !!(target.part.appearance & Appearance.FLIP_X);
        const edible = [PartType.MORT_THE_MOUSE, PartType.MEL_SCHLEMMING].includes(mover.part.type);
        const edge = mover.contact.borderIndex;
        const center = mover.x + (mover.part.width >> 1) - target.x;
        let eat = false;
        let head = false;
        let tail = false;
        if (!flipped) {
            if (edible && edge === 3) eat = true;
            else if (edge === 0) {
                if (center < (edible ? 16 : 26)) {
                    if (edible) eat = true;
                    else head = true;
                } else if (center > 64) tail = true;
            }
        } else if (edible && edge === 1) eat = true;
        else if (edge === 0) {
            if (center > (edible ? 64 : 54)) {
                if (edible) eat = true;
                else head = true;
            } else if (center < 16) tail = true;
        }
        if (eat) {
            target.part.state = 7;
            target.secondaryTimer = 1;
            target.part.properties |= 0x80;
            runtime.hide(mover);
            mover.part.properties |= 0x200;
            if (mover.part.type === PartType.MORT_THE_MOUSE) runtime.sound(13);
            return false;
        }
        if (head) {
            target.part.state = 7;
            mover.velocityX = signed(mover.velocityX + (flipped ? -1536 : 1536));
            mover.velocityY = -5632;
            runtime.clampVelocity(mover);
            return false;
        }
        if (tail) {
            mover.velocityY = -Math.max(1536, Math.abs(mover.velocityY));
            return false;
        }
        if (edge === 2 && target.part.state < 7 && mover.velocityY < -1024) target.part.state = 7;
        return true;
    },
    update(runtime, body) {
        const part = body.part;
        part.state++;
        if (part.state === 6) part.state = 0;
        if (part.state === 10) {
            if (!body.secondaryTimer) part.state = 0;
            else runtime.sound(24);
        }
        if (part.state === 15) {
            part.state = 0;
            body.secondaryTimer = 0;
        }
        runtime.refreshShape(body);
        if (part.state !== 8) return;
        const flipped = !!(part.appearance & Appearance.FLIP_X);
        const center = body.x + (flipped ? 72 : 8);
        for (const target of runtime.interactions(body, {
            left: flipped ? 64 : 0,
            right: flipped ? 80 : 16,
            top: -17,
            bottom: 0,
            moving: false,
        }))
            strikeAbove(runtime, target, center);
    },
};

// 1080:0000 / 011c. Walking uses frame-dependent displacement.
// Falling and recovery use separate poses.
export const mel = {
    contact(runtime, mover, target) {
        const body = mover.part.type === PartType.MEL_SCHLEMMING ? mover : target;
        const other = body === mover ? target : mover;
        const part = body.part;
        const angle = signed(mover.contact.angle);
        if (part.state < 6 || part.state > 8) {
            if (
                part.state !== 30 &&
                (part.appearance & Appearance.FLIP_X ? angle < -8192 : angle > 8192)
            ) {
                part.appearance ^= Appearance.FLIP_X;
                runtime.refreshShape(body);
            }
        } else {
            if (other.part.type !== PartType.TRAMPOLINE && (angle + 0xc000) & 0x8000) {
                part.state = 9;
                body.secondaryTimer = body.velocityY < 7169 ? 0 : 1;
                if (angle === 0) {
                    body.velocityY = 0;
                    if (other.part.type !== PartType.CONVEYOR || !other.part.secondaryState)
                        body.velocityX = 0;
                }
            }
            runtime.refreshShape(body);
        }
        return true;
    },
    update(runtime, body) {
        const part = body.part;
        if (part.state < 6) {
            if (body.y === body.olderY || Math.abs(body.velocityY) < 1537) {
                part.state = (part.state + 1) % 6;
                const target = body.contact?.target;
                if (target?.part.type !== PartType.CONVEYOR || !target.part.secondaryState) {
                    const step = [1, 2, 2, 1, 2, 2][part.state];
                    runtime.shiftX(body, part.appearance & Appearance.FLIP_X ? -step : step);
                    body.velocityX = 0;
                }
            } else {
                part.state = 6;
                runtime.sound(22);
            }
        } else if (part.state < 9) part.state = part.state === 8 ? 6 : part.state + 1;
        else if (part.state !== 30) {
            part.state++;
            if (part.state === 23 && !body.secondaryTimer) part.state = 0;
        }
        runtime.refreshShape(body);
    },
};

export const melHouse = {
    update(runtime, body) {
        for (const target of runtime.interactions(body, {
            left: 36,
            right: 38,
            top: 40,
            bottom: 50,
            fixed: false,
        })) {
            if (target.part.type === PartType.MEL_SCHLEMMING && target.part.state < 6) {
                body.part.secondaryState = 1;
                runtime.hide(target);
                target.part.properties |= 0x80;
            }
        }
        if (body.part.secondaryState) {
            if (body.part.state === 1) runtime.sound(23);
            runtime.setState(body, body.part.state === 8 ? 6 : body.part.state + 1);
        }
    },
};
