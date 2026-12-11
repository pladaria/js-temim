import { Appearance, PartType, partDefinition } from '../parts.mjs';
import { direction } from '../math.mjs';
import { startMouseMotor } from './mechanisms.mjs';

const ROCKET_THRUST_PER_TICK = 1024;

// 1090:13d1 tests the fuse point, including all four edges of the flame rectangle.
function igniteFuses(runtime, source, area) {
    for (const target of [...runtime.targets].reverse()) {
        if (
            target === source ||
            target.part.appearance & Appearance.HIDDEN ||
            !(target.part.properties & 4) ||
            !target.fuse
        )
            continue;
        const x = target.x + target.fuse[0] - source.x;
        const y = target.y + target.fuse[1] - source.y;
        if (
            x >= area.left &&
            x <= area.right &&
            y >= area.top &&
            y <= area.bottom &&
            !target.part.secondaryState
        )
            target.part.secondaryState = 1;
    }
}

function burn(runtime, body, area) {
    igniteFuses(runtime, body, area);
    if (!(body.part.state & 1)) return;
    for (const target of runtime.interactions(body, { ...area, fixed: false })) {
        switch (target.part.type) {
            case PartType.BALLOON:
            case PartType.TEAPOT:
                target.part.secondaryState = 1;
                break;
            case PartType.POKEY_THE_CAT:
                if (target.part.state === 0) {
                    runtime.setState(target, 1);
                    target.timer = 0;
                    runtime.sound(7);
                }
                break;
        }
    }
}

// 1068:0129. The original creates a separate explosion before removing the stick.
export function detonate(runtime, body) {
    body.part.state = 5;
    runtime.spawn(PartType.EXPLOSION, body.x - 15, body.y - 19, 'fixed');
    runtime.sound(8);
    runtime.hide(body);
}

export const dynamite = {
    reset(_runtime, body) {
        body.fuse = [body.part.appearance & Appearance.FLIP_X ? 1 : 45, 15];
    },
    update(runtime, body) {
        if (!body.part.secondaryState && body.secondaryTimer > 20) body.part.secondaryState = 1;
        if (!body.part.secondaryState) return;
        if (body.part.state === 5) detonate(runtime, body);
        else runtime.setState(body, body.part.state + 1);
    },
    contact(runtime, mover, target) {
        if (mover.part.type === PartType.BULLET) detonate(runtime, target);
        return true;
    },
};

export const candle = {
    reset(_runtime, body) {
        body.fuse = [15, 2];
    },
    update(runtime, body) {
        if (!body.part.secondaryState && body.secondaryTimer > 20) body.part.secondaryState = 1;
        if (!body.part.secondaryState) return;
        runtime.setState(body, body.part.state === 5 ? 1 : body.part.state + 1);
        burn(runtime, body, { left: 9, right: 18, top: -10, bottom: 5 });
    },
};

export const rocket = {
    reset(_runtime, body) {
        body.fuse = [11, 60];
    },
    update(runtime, body) {
        if (!body.part.secondaryState && body.secondaryTimer > 20) body.part.secondaryState = 1;
        if (!body.part.secondaryState) return;
        runtime.setState(body, body.part.state === 9 ? 7 : body.part.state + 1);
        if (body.part.state === 6) runtime.sound(15);
        if (body.part.state <= 6) return;
        rocket.accelerate(runtime, body);
        burn(runtime, body, { left: -4, right: 18, top: 48, bottom: 81 });
    },
    // 1090:1652 supplies -0x400 velocity units per original tick while the motor burns.
    accelerate(runtime, body) {
        if (!body.part.secondaryState || body.part.state <= 6) return;
        body.contact = null;
        runtime.applyAcceleration(body, 0, -ROCKET_THRUST_PER_TICK);
    },
};

// 1070:02a8 uses definition mass, not the combined mass of a loaded bucket.
function blastSpeed(type) {
    const mass = partDefinition(type).mass;
    for (const [limit, speed] of [
        [2, 6144],
        [6, 5632],
        [10, 5120],
        [21, 4608],
        [121, 4096],
        [151, 3584],
        [201, 3072],
        [1801, 2560],
    ]) {
        if (mass < limit) return speed;
    }
    return 2048;
}

// 1070:032e removes a 48-pixel, tile-aligned section along the wall's longest axis.
// A surviving far section remains a separate temporary wall until the machine is reset.
export function blastWall(runtime, wall, blast) {
    const horizontal = wall.part.width > wall.part.height;
    const axis = horizontal ? 'x' : 'y';
    const dimension = horizontal ? 'width' : 'height';
    const center = blast[axis] + (blast.part[dimension] >> 1);
    const cutStart = ((center - 32) & 0xfff0) + 8;
    const cutEnd = ((center + 24) & 0xfff0) + 8;
    const start = wall[axis];
    const end = start + wall.part[dimension];
    if (start < cutStart) {
        if (cutEnd < end) {
            const fragment = runtime.clone(wall);
            fragment.part[dimension] = end - cutEnd;
            runtime.setPosition(
                fragment,
                horizontal ? cutEnd : wall.x,
                horizontal ? wall.y : cutEnd,
            );
            runtime.refreshShape(fragment);
            wall.part[dimension] = cutStart - start;
        } else if (cutStart < end) wall.part[dimension] = cutStart - start;
        runtime.refreshShape(wall);
    } else if (cutEnd < end) {
        if (start < cutEnd) {
            wall.part[dimension] = end - cutEnd;
            runtime.setPosition(wall, horizontal ? cutEnd : wall.x, horizontal ? wall.y : cutEnd);
            runtime.refreshShape(wall);
        }
    } else if (start < cutEnd && cutStart < end) runtime.hide(wall);
}

export const explosion = {
    update(runtime, body) {
        if (body.part.state === 5) runtime.hide(body);
        else runtime.setState(body, body.part.state + 1);
        if (body.part.state !== 2) return;
        for (const { body: target } of runtime.nearby(body, {
            left: -20,
            right: 20,
            top: -24,
            bottom: 24,
        })) {
            if (!target.dynamic) {
                switch (target.part.type) {
                    case PartType.BOB_THE_FISH:
                        runtime.breakBowl(target);
                        break;
                    case PartType.BRICK_WALL:
                    case PartType.WOOD_WALL:
                        blastWall(runtime, target, body);
                        break;
                    case PartType.MOUSE_MOTOR:
                        startMouseMotor(runtime, target);
                        break;
                }
            } else if (target.part.type === PartType.BALLOON) target.part.secondaryState = 1;
            else if (target.part.type === PartType.DYNAMITE) detonate(runtime, target);
            else {
                const angle = direction(
                    body.x + (body.part.width >> 1) - (target.x + (target.part.width >> 1)),
                    target.y + (target.part.height >> 1) - (body.y + (body.part.height >> 1)),
                );
                runtime.launch(target, angle, blastSpeed(target.part.type));
            }
        }
    },
};
