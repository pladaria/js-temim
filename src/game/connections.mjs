import { Appearance, PartType } from './parts.mjs';

// 1070:0e07 / 1078:0000 rebuild runtime ownership after loading all indexed records.
// A TIM file stores complete endpoint data on the rope/belt owner, not on every endpoint.
export function bindConnections(parts) {
    const byId = new Map(parts.map((part) => [part.id, part]));
    const visible = (id) => {
        const part = byId.get(id);
        return part?.group !== 'inventory' ? part : null;
    };
    for (const owner of parts) {
        if (owner.group === 'inventory') continue;
        if (owner.type === PartType.BELT && owner.belt) {
            for (const id of owner.belt) {
                const end = visible(id);
                if (!end) continue;
                end.belt = [...owner.belt];
                end.appearance |= 2;
            }
        } else if (owner.type === PartType.ROPE) {
            const connection = owner.ropes[0].connection;
            if (!connection) continue;
            const [first, last] = connection.parts.map(visible);
            if (!first || !last) continue;
            first.ropes[connection.slots[0]].connection = connection;
            last.ropes[connection.slots[1]].connection = connection;
            let next = visible(first.links[connection.slots[0]]);
            const visited = new Set();
            while (next?.type === PartType.PULLEY && !visited.has(next.id)) {
                visited.add(next.id);
                next.ropes[1].connection = connection;
                next.pulley = owner.id;
                next = visible(next.links[0]);
            }
        }
    }
}
