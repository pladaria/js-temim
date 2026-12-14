import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import { Resources } from '../src/resources.mjs';
import { SaveStore } from '../src/storage.mjs';
import { World } from '../src/game/world.mjs';
import { RenderedSimulation, RenderMode } from './helpers/rendered-simulation.mjs';
import designs from './fixtures/saved-levels-1-35.json' with { type: 'json' };

const resources = await new Resources(new URL('../win31/', import.meta.url), async (url) => ({
    ok: true,
    arrayBuffer: async () => new Uint8Array(await readFile(url)).buffer,
})).load();
const save = new SaveStore({ getItem: () => JSON.stringify(designs), setItem() {} });
save.setOriginalPuzzles(resources.puzzles);
const frameSize = (type, index) => {
    const frame = resources.shape(type).frames[index];
    return frame ? [frame.width, frame.height] : null;
};

for (let id = 1; id <= 35; id++) {
    test(`saved level ${id} completes with identical physics with and without interpolation`, () => {
        const results = [];
        for (const renderMode of Object.values(RenderMode)) {
            const world = new World(resources.puzzle(id));
            world.restore(save.loadMachine(`puzzle:${id}`));
            const simulation = new RenderedSimulation(world, { renderMode, frameSize });
            const hash = createHash('sha256');
            for (let tick = 0; tick < 300 * simulation.updatesPerSecond; tick++) {
                simulation.update();
                hash.update(
                    JSON.stringify([
                        world.parts,
                        simulation.targets.map((body) => [
                            body.part.id,
                            body.positionX,
                            body.positionY,
                            body.velocityX,
                            body.velocityY,
                            body.mass,
                            body.timer,
                            body.contact?.target.part.id,
                            body.contact?.angle,
                        ]),
                    ]),
                );
                if (simulation.completed) break;
            }
            assert.equal(simulation.completed, true, renderMode);
            results.push({ ticks: world.ticks, hash: hash.digest('hex') });
        }
        assert.deepEqual(results[0], results[1]);
    });
}
