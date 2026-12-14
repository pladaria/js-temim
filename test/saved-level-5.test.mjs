import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import { Resources } from '../src/resources.mjs';
import { World } from '../src/game/world.mjs';
import { RenderedSimulation } from './helpers/rendered-simulation.mjs';
import { decodeMachineDelta } from '../src/io/machine-delta.mjs';
import design from './fixtures/puzzle-5-design.json' with { type: 'json' };

const resources = await new Resources(new URL('../win31/', import.meta.url), async (url) => ({
    ok: true,
    arrayBuffer: async () => new Uint8Array(await readFile(url)).buffer,
})).load();
const frameSize = (type, index) => {
    const frame = resources.shape(type).frames[index];
    return frame ? [frame.width, frame.height] : null;
};

test('the level-5 baseball enters the joined ramp rolling and reaches the goal in both rendering modes', () => {
    for (const renderMode of ['original', 'smooth']) {
        const world = new World(resources.puzzle(5));
        world.restore(decodeMachineDelta(design, world.parts));
        const simulation = new RenderedSimulation(world, { renderMode, frameSize });
        let enteredRamp = false;
        for (let step = 0; step < 20 * simulation.updatesPerSecond; step++) {
            simulation.update();
            const baseball = simulation.body(23);
            if (!enteredRamp && baseball.contact?.target === simulation.body(5)) {
                assert.equal(baseball.rolling, true, renderMode);
                assert.equal(baseball.contact.angle, simulation.body(5).border[0].angle);
                enteredRamp = true;
            }
            if (simulation.completed) break;
        }
        assert.ok(enteredRamp, renderMode);
        assert.equal(simulation.completed, true, renderMode);
    }
});
