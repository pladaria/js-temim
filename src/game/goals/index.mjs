import { extraGoals } from './extra.mjs';
import { originalGoals } from './original.mjs';

export class PuzzleGoal {
    constructor(runtime) {
        this.runtime = runtime;
        this.successTicks = 0;
        this.failed = false;
        this.memories = new Map();
        const id = runtime.world.puzzle.id;
        this.rule = originalGoals.get(id) ?? extraGoals.get(id);
    }

    get tick() {
        return ((this.runtime.world.ticks - 1) << 16) >> 16;
    }
    moving(...types) {
        return this.select(this.runtime.bodies, types);
    }
    fixed(...types) {
        return this.select(this.runtime.mechanisms, types);
    }
    all(...types) {
        return this.select(this.runtime.targets, types);
    }
    inventory(...types) {
        return this.runtime.world.inventory.filter(
            (part) => !types.length || types.includes(part.type),
        );
    }
    select(bodies, types) {
        return bodies.filter((b) => !types.length || types.includes(b.part.type));
    }
    hold(condition, ticks, consecutive = true) {
        if (condition) this.successTicks++;
        else if (consecutive) this.successTicks = 0;
        return this.successTicks >= ticks;
    }
    evaluate() {
        return !!this.rule?.(this);
    }
}
