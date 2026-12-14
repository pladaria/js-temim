import { Appearance, PartType as T } from '../game/parts.mjs';

// Only repeating poses have a separate clock. A new range starts immediately, so impacts,
// switches, launches and other one-shot actions stay synchronized with the machine.
const cycles = new Map([
    [T.MOUSE_MOTOR, [[0, 2]]],
    [T.MORT_THE_MOUSE, [[0, 2]]],
    [
        T.KELLY_THE_MONKEY,
        [
            [1, 4],
            [5, 4],
            [9, 4],
        ],
    ],
    [T.ELECTRIC_MOTOR, [[0, 3]]],
    [T.GEAR, [[0, 4]]],
    [T.FAN, [[0, 4]]],
    [T.WINDMILL, [[0, 4]]],
    [T.JACK_IN_THE_BOX, [[0, 8]]],
    [T.VACUUM_CLEANER, [[5, 4]]],
    [
        T.BOB_THE_FISH,
        [
            [0, 11],
            [14, 9],
        ],
    ],
    [T.ERNIE_THE_ALLIGATOR, [[0, 6]]],
    [
        T.MEL_SCHLEMMING,
        [
            [0, 6],
            [6, 3],
        ],
    ],
    [T.MEL_S_HOUSE, [[6, 3]]],
    [T.CANDLE, [[1, 5]]],
    [T.ROCKET, [[7, 3]]],
    [T.TEAPOT, [[6, 6]]],
]);

function cycleFor({ type, state }) {
    // Each conveyor size and generator socket layout has its own bank of frames.
    if (type === T.CONVEYOR) return [state - (state % 7), 7];
    if (type === T.GENERATOR) return [state - (state % 4), 4];
    return cycles.get(type)?.find(([first, length]) => state >= first && state < first + length);
}

export class SpriteAnimations {
    constructor(fps) {
        if (!Number.isFinite(fps) || fps <= 0)
            throw new RangeError('spriteAnimationFps must be a positive number');
        this.fps = fps;
        this.reset();
    }

    reset() {
        this.frames = new Map();
        this.tick = null;
        this.fraction = 0;
        this.simulation = null;
    }

    advance(simulation, elapsedMs) {
        if (this.simulation !== simulation) {
            this.reset();
            this.simulation = simulation;
        }
        this.fraction += (elapsedMs * this.fps) / 1000;
        const steps = Math.floor(this.fraction + 1e-9);
        this.fraction -= steps;
        if (!steps && this.tick === simulation.world.ticks) return;
        this.tick = simulation.world.ticks;

        for (const { part, previousState } of simulation.targets) {
            const cycle = cycleFor(part);
            if (!cycle || part.appearance & Appearance.HIDDEN) {
                this.frames.delete(part.id);
                continue;
            }
            const [first, length] = cycle;
            const entered = previousState < first || previousState >= first + length;
            let pose = this.frames.get(part.id);
            if (pose?.part !== part || pose.first !== first) {
                pose = { part, first, state: entered ? part.state : previousState };
                this.frames.set(part.id, pose);
                if (entered) continue;
            }
            // Read only motion and direction from the last physical step. Sampling every
            // other native frame would freeze two-frame loops such as the mouse motor.
            if (!steps || part.state === previousState) continue;
            const backwards =
                !entered && (part.state - previousState + length) % length === length - 1;
            const delta = backwards ? -steps : steps;
            pose.state = first + ((pose.state - first + (delta % length) + length) % length);
        }
    }

    stateFor(part) {
        return this.frames.get(part.id)?.state ?? part.state;
    }
}
