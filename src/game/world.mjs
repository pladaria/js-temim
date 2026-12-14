import { bindConnections } from './connections.mjs';
import { orderParts } from './ordering.mjs';
import { normalizePartOrientation } from './parts.mjs';

export class World {
    constructor(puzzle) {
        this.puzzle = puzzle;
        this.parts = structuredClone(puzzle.parts).map(normalizePartOrientation);
        bindConnections(this.parts);
        this.ticks = 0;
        this.beltAnchors = null;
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
        return this.runtimeOrder ?? orderParts(this.visibleParts);
    }

    snapshot() {
        return structuredClone(this.parts);
    }

    restore(parts) {
        this.parts = structuredClone(parts).map(normalizePartOrientation);
        bindConnections(this.parts);
        this.ticks = 0;
        this.beltAnchors = null;
        this.runtimeOrder = null;
    }
}
