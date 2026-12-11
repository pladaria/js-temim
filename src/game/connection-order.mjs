import { PartType } from './parts.mjs';

// 10a8:078e. Put the hovered endpoint last without changing the route or its constraint.
export function reverseRope(world, owner) {
    const connection = owner.ropes[0].connection;
    if (!connection) return;
    let part = world.part(connection.parts[0]);
    let next = world.part(part?.links[connection.slots[0]]);
    const visited = new Set();
    while (next?.type === PartType.PULLEY && !visited.has(next.id)) {
        visited.add(next.id);
        part = next;
        next = world.part(part.links[0]);
        part.links.reverse();
        [part.ropes[0].position, part.ropes[1].position] = [
            part.ropes[1].position,
            part.ropes[0].position,
        ];
    }
    connection.parts.reverse();
    connection.slots.reverse();
    owner.ropeLengths?.reverse();
}
