import { PartType } from '../game/parts.mjs';

const isPulley = (part) => part.type === PartType.PULLEY;
const visible = (part) => part && part.group !== 'inventory';
const designPosition = (part) => part;
const anchor = (part, slot, renderPosition) => {
    const position = isPulley(part) ? part : renderPosition(part);
    return {
        x: position.x + part.ropes[slot].position[0],
        y: position.y + part.ropes[slot].position[1],
    };
};

import { ropeDistance } from '../game/ropes.mjs';
export { ropeDistance } from '../game/ropes.mjs';

export function beltAnchor(world, part, renderPosition = designPosition) {
    const cached = world.beltAnchors?.get(part.id);
    if (cached) return cached;
    const position = renderPosition(part);
    return {
        x: position.x + part.beltPosition[0],
        y: position.y + part.beltPosition[1],
        width: part.beltWidth,
    };
}

// 10a8:166a / 1060:2052. The game uses opposite box edges, not circle tangents.
export function beltSegments(world, belt, renderPosition = designPosition) {
    if (!belt.belt) return [];
    const [first, second] = belt.belt.map((id) => world.part(id));
    if (!visible(first) || !visible(second)) return [];
    const origins = [first, second].map((part) => beltAnchor(world, part, renderPosition));
    const vertical = Math.abs(origins[0].x - origins[1].x) < Math.abs(origins[0].y - origins[1].y);
    return [0, 1].map((edge) =>
        origins.map(({ x, y, width }) => ({
            x: x + (vertical ? edge * width : width >> 1),
            y: y + (vertical ? width >> 1 : edge * width),
        })),
    );
}

// 1060:2ba1 / 10a8:176f. Pulley slot 0 receives the rope; slot 1 leaves it.
// The two endpoint lengths are independent, as in 10a8:3b05.
export function ropeSegments(world, rope, lengths = null, renderPosition = designPosition) {
    const connection = rope.ropes[0].connection;
    if (!connection) return [];
    const [first, last] = connection.parts.map((id) => world.part(id));
    if (!visible(first)) return [];
    const firstPoint = anchor(first, connection.slots[0], renderPosition);
    const lastPoint = visible(last) ? anchor(last, connection.slots[1], renderPosition) : null;
    const segments = [];
    const visited = new Set([first.id]);
    let current = first;
    let next = world.part(first.links[connection.slots[0]]) ?? last;
    while (visible(next) && !visited.has(next.id)) {
        const start = isPulley(current) ? anchor(current, 1, renderPosition) : firstPoint;
        const end = isPulley(next) ? anchor(next, 0, renderPosition) : lastPoint;
        const endpoint = current === first ? 0 : next === last ? 1 : null;
        const length = ropeDistance(start, end);
        const sag = endpoint === null ? 0 : (lengths?.[endpoint] ?? length) - length;
        segments.push({
            start,
            end,
            sag,
            knots: [current, next].map(
                (part) => !isPulley(part) && part.type !== PartType.SEVERED_ROPE,
            ),
        });
        if (!isPulley(next)) break;
        visited.add(next.id);
        current = next;
        next = world.part(current.links[0]);
    }
    return segments;
}

// 10a8:176f / 4794 refresh endpoint lengths in design mode and keep them during a run.
// This drawing cache is separate from the serialized extra field in the original file.
export class RopeLengths {
    constructor(renderPosition = designPosition) {
        this.renderPosition = renderPosition;
        this.values = new WeakMap();
    }

    get(world, rope) {
        if (rope.ropeLengths) return rope.ropeLengths;
        if (!this.values.has(rope) || world.ticks === 0) {
            const segments = ropeSegments(world, rope, null, this.renderPosition);
            if (!segments.length) return null;
            this.values.set(rope, [
                ropeDistance(segments[0].start, segments[0].end),
                ropeDistance(segments.at(-1).start, segments.at(-1).end),
            ]);
        }
        return this.values.get(rope);
    }
}
