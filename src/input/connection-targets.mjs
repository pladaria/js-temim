import { Appearance, PartType } from '../game/parts.mjs';

// Share the displayed anchors and hit targets so the connection preview matches the click.
export function connectionTargets(connection, origin = (part) => part) {
    if (!connection) return [];
    const targets = [];
    for (const part of connection.world.visibleParts) {
        if (part.appearance & Appearance.HIDDEN) continue;
        const position = origin(part);
        if (connection.kind === PartType.BELT) {
            if (!connection.accepts(part, part.x)) continue;
            targets.push({
                part,
                slot: 0,
                x: position.x + part.beltPosition[0] + part.beltWidth / 2,
                y: position.y + part.beltPosition[1] + part.beltWidth / 2,
                attachX: part.x,
            });
        } else {
            for (const [slot, rope] of part.ropes.entries()) {
                const attachX = part.x + rope.position[0];
                if (connection.ropeSlot(part, attachX) !== slot) continue;
                if (!connection.accepts(part, attachX)) continue;
                targets.push({
                    part,
                    slot,
                    x: position.x + rope.position[0],
                    y: position.y + rope.position[1],
                    attachX,
                });
            }
        }
    }
    return targets;
}

export function nearestConnectionTarget(targets, x, y, radius = 10) {
    let nearest = null;
    let distance = radius;
    for (const target of targets) {
        const next = Math.hypot(target.x - x, target.y - y);
        if (next <= distance) {
            nearest = target;
            distance = next;
        }
    }
    return nearest;
}
