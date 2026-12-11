// SPDX-License-Identifier: GPL-3.0-or-later
// TEMIM 10a8:0429 / 0555, corroborated against OpenTIM's typed geometry reconstruction.
import { Appearance, PartFlags } from './parts.mjs';
import { extendEndpoint, intersection } from './math.mjs';
import { collisionBorder, ignoresPhysicalContact } from './collisions.mjs';

// The original tests edge intersections. It does not add a point-in-polygon fallback.
export function bordersIntersect(first, second) {
    const firstBorder = first.border ?? collisionBorder(first.part);
    const secondBorder = second.border ?? collisionBorder(second.part);
    for (let i = 0; i < firstBorder.length; i++) {
        const start = firstBorder[i];
        const end = start.end ?? firstBorder[(i + 1) % firstBorder.length];
        const x = first.x + start.x;
        const y = first.y + start.y;
        const a = extendEndpoint({ x1: 0, y1: 0, x2: end.x - start.x, y2: end.y - start.y });
        for (let j = 0; j < secondBorder.length; j++) {
            const otherStart = secondBorder[j];
            const otherEnd = otherStart.end ?? secondBorder[(j + 1) % secondBorder.length];
            const b = extendEndpoint({
                x1: second.x + otherStart.x - x,
                y1: second.y + otherStart.y - y,
                x2: second.x + otherEnd.x - x,
                y2: second.y + otherEnd.y - y,
            });
            const hit = intersection(a, b);
            if (hit.intersects && (hit.x !== a.x2 || hit.y !== a.y2)) return true;
        }
    }
    return false;
}

export function overlapsAnother(body, bodies) {
    for (const other of bodies) {
        if (
            body === other ||
            other.part.appearance & Appearance.HIDDEN ||
            ignoresPhysicalContact(body.part, other.part)
        )
            continue;
        const staticPair =
            body.part.flags & PartFlags.STATIC && other.part.flags & PartFlags.STATIC;
        const [width, height] = staticPair
            ? [body.part.designWidth, body.part.designHeight]
            : [body.part.width, body.part.height];
        const [otherWidth, otherHeight] = staticPair
            ? [other.part.designWidth, other.part.designHeight]
            : [other.part.width, other.part.height];
        if (
            other.x < body.x + width &&
            body.x < other.x + otherWidth &&
            other.y < body.y + height &&
            body.y < other.y + otherHeight &&
            (staticPair || bordersIntersect(body, other))
        )
            return true;
    }
    return false;
}
