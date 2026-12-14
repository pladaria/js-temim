import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import { Resources } from '../src/resources.mjs';
import { Demonstration } from '../src/game/scenes.mjs';
import { UPDATES_PER_SECOND } from '../src/game/timing.mjs';

const resources = await new Resources(new URL('../win31/', import.meta.url), async (url) => ({
    ok: true,
    arrayBuffer: async () => new Uint8Array(await readFile(url)).buffer,
})).load();
const options = {
    frameSize(type, state) {
        const frame = resources.shape(type).frames[state];
        return frame ? [frame.width, frame.height] : null;
    },
};

test('title and credits use the original complete simulation clock', () => {
    for (const index of [0, 1]) {
        const demo = new Demonstration(resources, options, index);
        assert.equal(demo.updatesPerSecond, UPDATES_PER_SECOND);
        for (let step = 0; step < 10; step++) demo.update();
        assert.equal(demo.world.ticks, 10);
        assert.ok(Math.abs(demo.simulation.elapsedPhysicsSeconds - 0.55) < 1e-12);
    }
});

test('title and credit durations retain their original logical tick counts', () => {
    for (const index of [0, 1]) {
        const demo = new Demonstration(resources, options, index);
        const world = demo.world;
        const ticks = demo.definition.ticks;
        for (let step = 1; step <= ticks; step++) {
            const changed = demo.update();
            assert.equal(changed, step === ticks);
            if (!changed) {
                const state = world.snapshot();
                for (const alpha of [0, 0.25, 0.5, 0.75]) demo.render(alpha);
                assert.deepEqual(world.parts, state, 'Drawing must not change the demonstration');
            }
        }
        assert.equal(world.ticks, ticks);
        assert.equal(demo.index, (index + 1) % 2);
        assert.equal(demo.world.ticks, 0);
        assert.equal(demo.render(0.5), demo.world, 'A scene switch must discard old snapshots');
    }
});
