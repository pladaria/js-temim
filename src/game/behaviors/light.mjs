import { Appearance, PartType } from '../parts.mjs';
import { RopePull } from '../ropes.mjs';

// 1080:1c4c, DS:0df4. The pull anchor moves when the bulb turns on.
const bulbAnchors = [
    [21, 51],
    [29, 79],
    [20, 25],
    [28, 35],
];
export const lightBulb = {
    reset(_runtime, body) {
        body.part.ropes[0].position = [...bulbAnchors[body.part.state]];
    },
    update(runtime, body) {
        if (body.part.secondaryState && [0, 2].includes(body.part.state)) {
            runtime.setState(body, body.part.state + 1);
            lightBulb.reset(runtime, body);
        }
    },
    pull(runtime, _source, target, _slot, flags) {
        if (flags === RopePull.SLACK) {
            const line = runtime.ropes.line(target);
            if (line) line.slackCount = (line.slackCount ?? 0) + 1;
            return 0;
        }
        const vertical = flags & (RopePull.UP | RopePull.DOWN);
        if (vertical === RopePull.UP || (vertical === RopePull.DOWN && target.part.secondaryState))
            return 1;
        if (
            !(flags & RopePull.PROBE) &&
            vertical === RopePull.DOWN &&
            !target.part.secondaryState
        ) {
            runtime.sound(17);
            target.part.secondaryState = 1;
        }
        return 0;
    },
};

export const flashlight = {
    update(runtime, body) {
        if (body.part.secondaryState && body.part.state === 0) {
            runtime.setState(body, 1);
            runtime.sound(17);
        }
    },
    contact(_runtime, mover, target) {
        if (mover.contact.angle === 0) target.part.secondaryState = 1;
        return true;
    },
};

// 10a0:0d01 samples nearby sources every eighth machine tick, then powers both sockets.
export const solarPanels = {
    reset(_runtime, body) {
        body.part.state =
            (body.part.plugs[0] !== 0xffff ? 1 : 0) | (body.part.plugs[1] !== 0xffff ? 2 : 0);
    },
    update(runtime, body) {
        body.part.appearance |= Appearance.HANDLED;
        if ((runtime.world.ticks & 7) === 4) {
            body.part.secondaryState = 0;
            for (const { body: target, distanceX } of runtime.nearby(body, {
                left: -26,
                right: 26,
                top: -26,
                bottom: 26,
            })) {
                if (!target.part.secondaryState) continue;
                if (
                    [PartType.LIGHT_BULB, PartType.CANDLE, PartType.EXPLOSION].includes(
                        target.part.type,
                    )
                )
                    body.part.secondaryState = 1;
                else if (
                    target.part.type === PartType.FLASHLIGHT &&
                    distanceX < 0 === !(target.part.appearance & Appearance.FLIP_X)
                )
                    body.part.secondaryState = 1;
            }
        }
        for (const id of body.part.plugs) {
            const target = runtime.body(id);
            if (target) target.part.secondaryState = body.part.secondaryState;
        }
    },
};

// 1088:0fa3 / 117c. No generic ray caster: the original uses edge gaps and a fuse cone.
export const magnifyingGlass = {
    update(runtime, body) {
        const flipped = !!(body.part.appearance & Appearance.FLIP_X);
        let lit = false;
        let retained = false;
        let target = null;
        let nearest = 400;
        for (const { body: candidate, distanceX } of runtime.nearby(body, {
            left: -32,
            right: 32,
            top: 0,
            bottom: 0,
        })) {
            const part = candidate.part;
            if (
                [PartType.LIGHT_BULB, PartType.FLASHLIGHT, PartType.CANDLE].includes(part.type) &&
                part.state !== 0
            ) {
                if (flipped ? distanceX > 0 : distanceX < 0) lit = true;
                if (
                    part.type === PartType.FLASHLIGHT &&
                    (part.appearance ^ body.part.appearance) & Appearance.FLIP_X
                )
                    lit = false;
                else if (part.type === PartType.LIGHT_BULB && part.state === 2) lit = false;
            } else if (part.properties & 4 && part.state === 0 && !retained && candidate.fuse) {
                const dx = Math.abs(
                    body.x + (flipped ? 0 : body.part.width) - candidate.x - candidate.fuse[0],
                );
                const dy = Math.abs(body.y + 8 - candidate.y - candidate.fuse[1]);
                if ((flipped ? distanceX < 0 : distanceX > 0) && dx < 48 && dy <= dx) {
                    if (body.focus === candidate) {
                        target = candidate;
                        retained = true;
                    } else if (Math.abs(distanceX) < Math.abs(nearest)) {
                        nearest = distanceX;
                        target = candidate;
                    }
                }
            }
            if (lit && retained) break;
        }
        body.focus = lit ? target : null;
        body.part.focus = body.focus
            ? {
                  x: body.focus.x + body.focus.fuse[0],
                  y: body.focus.y + body.focus.fuse[1],
                  type: body.focus.part.type,
              }
            : null;
        if (body.focus) body.focus.secondaryTimer++;
    },
};
