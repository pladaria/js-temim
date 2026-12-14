import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import { Resources } from '../src/resources.mjs';
import { World } from '../src/game/world.mjs';
import { RenderedSimulation } from './helpers/rendered-simulation.mjs';
import { PartType as T } from '../src/game/parts.mjs';
import { decodeMachineDelta } from '../src/io/machine-delta.mjs';
import puzzle28Design from './fixtures/puzzle-28-design.json' with { type: 'json' };

const resources = await new Resources(new URL('../win31/', import.meta.url), async (url) => ({
    ok: true,
    arrayBuffer: async () => new Uint8Array(await readFile(url)).buffer,
})).load();
const frameSize = (type, state) => {
    const frame = resources.shape(type).frames[state];
    return frame ? [frame.width, frame.height] : null;
};
function puzzle28(mode) {
    const world = new World(resources.puzzle(28));
    world.restore(decodeMachineDelta(puzzle28Design, world.parts));
    return new RenderedSimulation(world, { renderMode: mode, frameSize });
}

test('the same puzzle-28 teeters fill all six pots without catapulting the bowling ball', () => {
    const results = [];
    for (const mode of ['original', 'smooth']) {
        const simulation = puzzle28(mode);
        const bowling = simulation.body(24);
        let highest = bowling.y,
            upwardVelocity = 0;
        for (let step = 0; step < simulation.updatesPerSecond * 12; step++) {
            simulation.update({ continueAfterCompletion: true });
            highest = Math.min(highest, bowling.y);
            upwardVelocity = Math.min(upwardVelocity, bowling.velocityY);
        }
        assert.equal(simulation.completed, true, mode);
        const baseballs = simulation.bodies.filter((b) => b.part.type === T.BASEBALL);
        assert.equal(baseballs.length, 6);
        assert.deepEqual(
            baseballs.map((b) => b.y).sort((a, b) => a - b),
            [57, 105, 153, 201, 249, 297],
            mode,
        );
        results.push({ highest, upwardVelocity, gravity: bowling.environment.acceleration });
    }
    assert.ok(
        results[1].highest >= results[0].highest - 2,
        'A light baseball must not send the bowling ball above its native trajectory',
    );
    assert.ok(
        Math.abs(results[1].upwardVelocity - results[0].upwardVelocity) < results[0].gravity,
        'The strongest upward impulse must stay within one native gravity increment',
    );
});
