import { PartFlags, PartType, partDefinition } from './parts.mjs';

export function isMovingPart(part) {
    return part.group === 'moving' || (part.group === 'placed' && !(part.flags & PartFlags.STATIC));
}

// 10a8:1e46 inserts into an intrusive list, comparing immutable design coordinates.
// A list head has no preceding part; later link fields belong to the preceding part.
export function insertPart(list, part, moving, position = (item) => item) {
    const mass = partDefinition(part.type).mass;
    const design = position(part);
    let index = 0;
    while (index < list.length) {
        const next = list[index];
        const nextMass = partDefinition(next.type).mass;
        if (mass === nextMass) {
            const previousType = list[index - 1]?.type;
            if (
                [PartType.ROPE, PartType.SEVERED_ROPE].includes(previousType) ||
                [PartType.ROPE, PartType.SEVERED_ROPE].includes(part.type)
            )
                break;
            const nextDesign = position(next);
            if (nextDesign.y < design.y || (nextDesign.y === design.y && nextDesign.x < design.x))
                break;
        } else if (!moving || mass < nextMass) break;
        index++;
    }
    list.splice(index, 0, part);
}

export function orderParts(parts, position) {
    const fixed = [];
    const moving = [];
    for (const part of parts) {
        const dynamic = isMovingPart(part);
        insertPart(dynamic ? moving : fixed, part, dynamic, position);
    }
    return [...fixed, ...moving];
}
