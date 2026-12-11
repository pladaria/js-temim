import { PartFlags, partDefinition } from './parts.mjs';

export class World {
    constructor(puzzle) {
        this.puzzle = puzzle;
        this.parts = structuredClone(puzzle.parts);
        this.ticks = 0;
    }

    part(id) {
        return this.parts.find((part) => part.id === id) ?? null;
    }

    get visibleParts() {
        return this.parts.filter((part) => part.group !== 'inventory');
    }

    get inventory() {
        return this.parts.filter((part) => part.group === 'inventory');
    }

    get orderedParts() {
        // 10a8:1e46 builds separate lists. Moving parts are ordered by mass;
        // equal-mass entries use descending design Y and then descending design X.
        const fixed = [];
        const moving = [];
        for (const part of this.visibleParts) {
            const list =
                part.group === 'moving' ||
                (part.group === 'placed' && !(part.flags & PartFlags.STATIC))
                    ? moving
                    : fixed;
            const mass = partDefinition(part.type).mass;
            let index = 0;
            while (index < list.length) {
                const next = list[index];
                const nextMass = partDefinition(next.type).mass;
                if (mass === nextMass) {
                    const previousType = list[index - 1]?.type;
                    if ([10, 49].includes(previousType) || [10, 49].includes(part.type)) break;
                    if (next.y < part.y || (next.y === part.y && next.x < part.x)) break;
                } else if (list === fixed || mass < nextMass) {
                    break;
                }
                index++;
            }
            list.splice(index, 0, part);
        }
        return [...fixed, ...moving];
    }

    snapshot() {
        return structuredClone(this.parts);
    }

    restore(parts) {
        this.parts = structuredClone(parts);
        this.ticks = 0;
    }
}
