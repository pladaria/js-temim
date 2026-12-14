import assert from 'node:assert/strict';
import test from 'node:test';
import { PartType as T, createPart } from '../src/game/parts.mjs';
import { World } from '../src/game/world.mjs';
import { Simulation } from '../src/game/simulation.mjs';
import { MotionInterpolation } from '../src/graphics/motion-interpolation.mjs';
import { SpriteAnimations } from '../src/graphics/sprite-animations.mjs';
import { SpriteRenderer } from '../src/graphics/sprites.mjs';

function machine() {
    const mouse = createPart(T.MOUSE_MOTOR, 0, 20, 20);
    const monkey = createPart(T.KELLY_THE_MONKEY, 1, 150, 20);
    mouse.secondaryState = monkey.secondaryState = 1;
    const world = new World({
        freeform: true,
        parts: [mouse, monkey],
        gravity: 0,
        airPressure: 67,
    });
    const simulation = new Simulation(world);
    simulation.body(0).timer = 200;
    return simulation;
}

// Observe the actual draw commands, including Kelly's layered sprite.
for (const smooth of [true, false]) {
    test(`Mouse and monkey cycle at 15 fps independently of playback (smooth: ${smooth})`, () => {
        for (const speed of [0.55, 1, 1.2, 1.65, 3.3]) {
            const simulation = machine();
            const { world } = simulation;
            const animations = new SpriteAnimations(15);
            const interpolation = new MotionInterpolation();
            const renderer = new SpriteRenderer(
                { save() {}, restore() {}, translate() {} },
                { shape: () => ({ frames: Array(6).fill({ width: 32, height: 32 }) }) },
            );
            const frames = new Map();
            renderer.frame = (type, frame) => {
                if (!frames.has(type)) frames.set(type, frame);
            };
            let accumulator = 0;
            const interval = 55 / speed;
            const history = [];
            for (let frame = 1; frame <= 120; frame++) {
                accumulator += 1000 / 60;
                while (accumulator + 1e-9 >= interval) {
                    interpolation.capture(world);
                    simulation.update();
                    accumulator -= interval;
                }
                animations.advance(simulation, 1000 / 60);
                const view = smooth ? interpolation.view(world, accumulator / interval) : world;
                frames.clear();
                renderer.world(view, { animations });
                if (frame >= 60)
                    history.push([frames.get(T.MOUSE_MOTOR), frames.get(T.KELLY_THE_MONKEY)]);
            }
            assert.equal(world.ticks, Math.floor(2000 / interval + 1e-9));
            for (const [index, count] of [2, 4].entries()) {
                for (const [frame, poses] of history.entries()) {
                    assert.equal(
                        poses[index],
                        (history[0][index] + Math.floor(frame / 4)) % count,
                        `Speed ${speed}, display frame ${frame}, sprite ${index}`,
                    );
                }
            }
            const reference = machine();
            for (let i = 0; i < world.ticks; i++) reference.update();
            assert.deepEqual(world.parts, reference.world.parts);
        }
    });
}

test('Loop direction and layout survive a different frame rate, while one-shot actions start immediately', () => {
    const animations = new SpriteAnimations(10);
    const parts = [T.GEAR, T.GENERATOR, T.CONVEYOR, T.JACK_IN_THE_BOX, T.KELLY_THE_MONKEY].map(
        (type, id) => createPart(type, id, 0, 0),
    );
    const targets = parts.map((part) => ({ part }));
    const simulation = { world: { ticks: 0 }, targets };
    function update(elapsed, previous, current) {
        simulation.world.ticks++;
        for (const [i, body] of targets.entries()) {
            body.previousState = previous[i];
            body.part.state = current[i];
        }
        animations.advance(simulation, elapsed);
        return parts.map((part) => animations.stateFor(part));
    }
    assert.deepEqual(update(50, [0, 8, 7, 0, 1], [3, 11, 13, 1, 2]), [0, 8, 7, 0, 1]);
    assert.deepEqual(update(50, [3, 11, 13, 1, 2], [2, 10, 12, 2, 3]), [3, 11, 13, 1, 2]);
    assert.deepEqual(update(10, [2, 10, 12, 7, 3], [2, 10, 12, 8, 9]), [3, 11, 13, 8, 9]);
    assert.deepEqual(update(100, [2, 10, 12, 8, 9], [2, 10, 12, 9, 10]), [3, 11, 13, 9, 10]);
    animations.reset();
    assert.deepEqual(
        parts.map((part) => animations.stateFor(part)),
        [2, 10, 12, 9, 10],
    );
});

test('Reject invalid sprite rates', () => {
    for (const fps of [0, -1, NaN, Infinity, '15'])
        assert.throws(() => new SpriteAnimations(fps), /spriteAnimationFps/);
});
