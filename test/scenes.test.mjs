import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import { Resources } from '../src/resources.mjs';
import { Demonstration } from '../src/game/scenes.mjs';
import { PhysicsMode } from '../src/game/physics-mode.mjs';

const resources = await new Resources(new URL('../win31/', import.meta.url), async (url) => ({
    ok: true,
    arrayBuffer: async () => new Uint8Array(await readFile(url)).buffer,
})).load();
const options = (physicsMode) => ({
    physicsMode,
    frameSize(type, state) {
        const frame = resources.shape(type).frames[state];
        return frame ? [frame.width, frame.height] : null;
    },
});

test('enhanced demonstrations advance physics at 60 Hz with the original mechanism clock', () => {
    for (const index of [0, 1]) {
        const demo = new Demonstration(resources, options(PhysicsMode.ENHANCED), index);
        assert.equal(demo.updatesPerSecond, 60);
        const simulation = demo.simulation;
        for (let step = 0; step < 3; step++) demo.update();
        assert.equal(simulation.physicsSteps, 3);
        assert.equal(demo.world.ticks, 0);
        demo.update();
        assert.equal(demo.world.ticks, 1);
        for (let step = 4; step < 60; step++) demo.update();
        assert.equal(simulation.physicsSteps, 60);
        assert.equal(demo.world.ticks, 18);
        assert.equal(demo.index, index);
    }
});

test('title and credit durations retain their original logical tick counts in both modes', () => {
    for (const mode of Object.values(PhysicsMode)) {
        for (const index of [0, 1]) {
            const demo = new Demonstration(resources, options(mode), index);
            const rate = demo.updatesPerSecond;
            const world = demo.world;
            const ticks = demo.definition.ticks;
            const expected = Math.ceil((ticks * 55 * rate) / 1000 - 1e-9);
            for (let step = 1; step <= expected; step++) {
                const changed = demo.update();
                assert.equal(changed, step === expected, `${mode}, scene ${index}, step ${step}`);
            }
            assert.equal(world.ticks, ticks);
            assert.ok(Math.abs((expected * 1000) / rate - ticks * 55) <= 1000 / rate);
            assert.equal(demo.index, (index + 1) % 2);
            assert.equal(demo.updatesPerSecond, rate);
            assert.equal(demo.world.ticks, 0);
        }
    }
});

test('changing demonstration physics keeps the active machine and persists across scenes', () => {
    const demo = new Demonstration(resources, options(PhysicsMode.ORIGINAL));
    for (let step = 0; step < 10; step++) demo.update();
    const world = demo.world;
    const simulation = demo.simulation;
    const before = world.snapshot();
    demo.setMode(PhysicsMode.ENHANCED);
    assert.equal(demo.simulation, simulation);
    assert.equal(demo.world, world);
    assert.deepEqual(world.parts, before);
    for (let step = 0; step < 60; step++) demo.update();
    assert.equal(world.ticks, 28);
    for (let step = 0; demo.index === 0 && step < 1000; step++) demo.update();
    assert.equal(demo.index, 1);
    assert.equal(demo.updatesPerSecond, 60);
    demo.setMode(PhysicsMode.ORIGINAL);
    assert.equal(demo.updatesPerSecond, 1000 / 55);
    demo.update();
    assert.equal(demo.world.ticks, 1);
});
