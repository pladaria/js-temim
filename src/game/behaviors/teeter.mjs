// SPDX-License-Identifier: GPL-3.0-or-later
import { Appearance, PartType, partDefinition } from '../parts.mjs';
import { intersection } from '../math.mjs';
import { detectContacts } from '../collisions.mjs';
import { RopePull } from '../ropes.mjs';
import { startMouseMotor } from './mechanisms.mjs';

const leftAnchors = [
    [5, 27],
    [4, 2],
    [6, 3],
];
const rightAnchors = [
    [73, 3],
    [75, 2],
    [74, 27],
];
const launchEdges = [
    [0, 32, 79, 3],
    [0, 17, 79, 17],
    [0, 3, 79, 32],
];

// 10d0:0627 propagates a probe first. Committing follows only if every attached piece agrees.
function transmit(runtime, source, body, flags, mass, force) {
    if (body.part.appearance & 0x200) return 1;
    for (let slot = 0; slot < 2; slot++) {
        const line = runtime.ropes.line(body, slot);
        if (!line) continue;
        const index = line.connection.parts.indexOf(body.part.id);
        const target = runtime.ropes.endpoint(line, 1 - index);
        if (!target || target === source) continue;
        const down = body.part.secondaryState < 1 ? slot === 0 : slot !== 0;
        if (
            runtime.ropes.pull(
                body,
                target,
                line.connection.slots[1 - index],
                runtime.ropes.flags(line, index, down) | flags,
                mass,
                force,
            )
        )
            return 1;
    }
    return 0;
}

// 10d0:0731: the impulse is determined by the definition mass.
function launchSpeed(type) {
    const mass = partDefinition(type).mass;
    for (const [limit, speed] of [
        [2, 7168],
        [6, 6656],
        [10, 6144],
        [21, 5632],
        [121, 5120],
        [151, 4608],
    ])
        if (mass < limit) return speed;
    return 4096;
}

function intersectsLaunchEdge(source, body, line, position = body) {
    return body.border.some((point, index, border) => {
        const end = point.end ?? border[(index + 1) % border.length];
        return intersection(line, {
            x1: position.x + point.x - source.x,
            y1: position.y + point.y - source.y,
            x2: position.x + end.x - source.x,
            y2: position.y + end.y - source.y,
        }).intersects;
    });
}

// 10d0:07a1 applies the separate top and bottom endpoint interactions.
function strike(runtime, body, bottom, offset, area) {
    for (const target of runtime.interactions(body, { ...area, moving: false })) {
        const delta = body.x + offset - target.x;
        const flipped = !!(target.part.appearance & Appearance.FLIP_X);
        let activate = false;
        switch (target.part.type) {
            case PartType.DYNAMITE_PLUNGER:
                activate =
                    bottom && (flipped ? delta >= 0 && delta < 32 : delta > 102 && delta < 136);
                break;
            case PartType.MOUSE_MOTOR:
                startMouseMotor(runtime, target);
                break;
            case PartType.BOB_THE_FISH:
                runtime.breakBowl(target);
                break;
            case PartType.BELLOWS:
                activate = flipped ? delta > 53 && delta < 61 : delta >= 0 && delta < 9;
                break;
            case PartType.FLASHLIGHT:
                activate = bottom && (flipped ? delta > 12 && delta < 25 : delta > 4 && delta < 17);
                break;
            case PartType.SCISSORS:
                activate = flipped ? delta > 24 && delta < 38 : delta >= 0 && delta < 13;
                break;
        }
        if (activate) target.part.secondaryState = 1;
    }
}

export const teeter = {
    reset(_runtime, body) {
        body.part.ropes[0].position = [...leftAnchors[body.part.state]];
        body.part.ropes[1].position = [...rightAnchors[body.part.state]];
    },
    contact(runtime, mover, target) {
        if (target.part.appearance & 0x200) return true;
        const edge = mover.contact.borderIndex;
        let drive = 1;
        if (edge === 0) {
            const center = mover.x + (mover.part.width >> 1) - target.x;
            if (center < 44) {
                if (center >= 37 || target.part.state === 0) return true;
                drive = -1;
            } else if (target.part.state === 2) return true;
        } else if (edge === 2) {
            if (target.part.state === 0) return true;
            drive = -1;
        } else if (edge === 6) {
            if (target.part.state === 2) return true;
        } else return true;
        if (!runtime.requestUpdate(mover, target, drive)) return true;
        mover.contact = null;
        return false;
    },
    update(runtime, body) {
        const part = body.part;
        if (part.secondaryState) {
            part.appearance |= Appearance.HANDLED;
            if (
                part.appearance & 0x400 ||
                !transmit(runtime, null, body, RopePull.PROBE, 1000, body.force)
            ) {
                if (!(part.appearance & 0x400)) transmit(runtime, null, body, 0, 1000, body.force);
                part.state += part.secondaryState;
            } else part.appearance |= 0x200;
            if (part.state !== body.previousState) {
                teeter.reset(runtime, body);
                if ([0, 2].includes(body.previousState)) runtime.sound(18);
                runtime.refreshShape(body);
                const [x1, y1, x2, y2] = launchEdges[part.state];
                const center = body.x + (part.width >> 1);
                const hit = runtime.bodies
                    .filter((target) =>
                        intersectsLaunchEdge(
                            body,
                            target,
                            { x1, y1, x2, y2 },
                            runtime.mechanismPosition(target),
                        ),
                    )
                    .reverse();
                for (const target of hit) {
                    const position = runtime.mechanismPosition(target);
                    if (position !== target) {
                        // The native launch rays start at the preceding mechanism sample.
                        target.x = target.previousX = position.x;
                        target.y = position.y;
                        target.positionX = position.positionX;
                    }
                    const speed = launchSpeed(target.part.type);
                    const left = target.x + (target.part.width >> 1) < center;
                    target.velocityX = (left ? -1 : 1) * (speed >> 2);
                    target.velocityY = (left === (part.secondaryState === -1) ? 1 : -1) * speed;
                    const upward = target.velocityY < 0;
                    target.previousY = target.y + (upward ? -16 : 16);
                    detectContacts(target, runtime.targets);
                    target.previousY = target.y + (upward ? 16 : -16);
                    part.appearance |= Appearance.HIDDEN;
                    detectContacts(target, runtime.targets);
                    part.appearance &= ~Appearance.HIDDEN;
                    target.previousY = target.y;
                    target.positionY = upward ? target.y * 512 : (target.y + 1) * 512 - 1;
                }
            }
            part.secondaryState = 0;
            body.force = 0;
        }
        if (body.previousState === 0 && body.olderState !== 0) {
            strike(runtime, body, false, 74, { left: 74, right: 79, top: -2, bottom: 2 });
            strike(runtime, body, true, 0, { left: 0, right: 6, top: 32, bottom: 36 });
        } else if (body.previousState === 2 && body.olderState !== 2) {
            strike(runtime, body, true, 74, { left: 74, right: 79, top: 32, bottom: 36 });
            strike(runtime, body, false, 0, { left: 0, right: 6, top: -2, bottom: 2 });
        }
    },
    pull(runtime, source, target, slot, flags, mass, force) {
        const line = runtime.ropes.line(target, slot);
        const vertical = flags & 7;
        if (vertical !== RopePull.SLACK && line?.slackCount) {
            if (!(flags & RopePull.PROBE)) line.slackCount--;
            return 0;
        }
        const previousDrive = target.part.secondaryState;
        let blocked = false;
        let drive = 0;
        if (vertical === RopePull.DOWN) {
            blocked = target.part.state === (slot === 0 ? 0 : 2);
            drive = slot === 0 ? -1 : 1;
        } else if (vertical === RopePull.UP) {
            blocked = target.part.state === (slot === 0 ? 2 : 0);
            drive = slot === 0 ? 1 : -1;
        }
        if (!blocked && vertical !== RopePull.SLACK) {
            target.part.secondaryState = drive;
            blocked = !!transmit(runtime, source, target, flags & RopePull.PROBE, mass, force);
            if (flags & RopePull.PROBE) target.part.secondaryState = previousDrive;
            else if (!blocked) target.part.appearance |= 0x400;
        }
        if (blocked) target.part.appearance |= 0x200;
        if (target.part.appearance & 0x200) return 1;
        if ((flags & (RopePull.PROBE | 7)) === RopePull.SLACK && line)
            line.slackCount = (line.slackCount ?? 0) + 1;
        return 0;
    },
};
