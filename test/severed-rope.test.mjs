import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import { Resources } from '../src/resources.mjs';
import { Editor } from '../src/game/editor.mjs';
import { World } from '../src/game/world.mjs';
import { RenderedSimulation } from './helpers/rendered-simulation.mjs';
import { RenderMode } from './helpers/rendered-simulation.mjs';
import { Simulation } from '../src/game/simulation.mjs';
import { PartType, createPart } from '../src/game/parts.mjs';
import { SpriteRenderer } from '../src/graphics/sprites.mjs';
import { ropeSegments } from '../src/graphics/connections.mjs';

const resources = new Resources(new URL('../win31/', import.meta.url), async (url) => ({
    ok: true,
    arrayBuffer: async () => new Uint8Array(await readFile(url)).buffer,
}));
await resources.load();
const spriteResources = {
    shape(type) {
        assert.notEqual(type, PartType.SEVERED_ROPE, 'A cut end has no sprite resource');
        return resources.shape(type);
    },
};
const frameSize = (type, state) => {
    const frame = spriteResources.shape(type).frames[state];
    return frame ? [frame.width, frame.height] : null;
};

test('cutting both level-9 ropes creates invisible point endpoints in both rendering modes', () => {
    for (const mode of Object.values(RenderMode)) {
        const world = new World(resources.puzzle(9));
        assert.ok(new Editor(world).place(14, 209, 154));
        const simulation = new RenderedSimulation(world, { renderMode: mode, frameSize });
        // Activate both original scissors at their shipped/placed positions, without bypassing
        // blade intersection or the runtime cut operation.
        for (const id of [7, 14]) {
            const scissors = simulation.body(id);
            scissors.part.secondaryState = 1;
            scissors.behavior.update(simulation, scissors);
            assert.equal(scissors.part.state, 1);
        }
        const ends = simulation.bodies.filter((body) => body.part.type === PartType.SEVERED_ROPE);
        assert.equal(ends.length, 4);
        assert.equal(simulation.ropes.lines.length, 4);
        const renderer = new SpriteRenderer(null, spriteResources);
        for (let step = 0; step < 20; step++) {
            for (const end of ends) {
                assert.deepEqual([end.part.width, end.part.height], [0, 0]);
                assert.deepEqual(renderer.bounds(end.part), {
                    x: end.x,
                    y: end.y,
                    width: 0,
                    height: 0,
                });
                const commands = [];
                renderer.commands(end.part, 0, commands);
                assert.deepEqual(commands, []);
            }
            for (const line of simulation.ropes.lines)
                assert.ok(ropeSegments(world, line.owner.part).length > 0);
            simulation.update();
        }
        assert.ok(
            ends.some((end) => end.y !== end.initialY),
            'Cut ends must keep simulating',
        );
    }
});

test('severed endpoints never become selectable motor-sized sprites', () => {
    const point = createPart(PartType.SEVERED_ROPE, 0, 100, 100);
    point.group = 'moving';
    const world = new World({ freeform: true, parts: [point], gravity: 272, airPressure: 67 });
    const simulation = new Simulation(world, { frameSize });
    const renderer = new SpriteRenderer(null, spriteResources);
    assert.deepEqual([point.width, point.height], [0, 0]);
    assert.equal(renderer.hit(world, 110, 110), null);
    simulation.update();
    assert.deepEqual([point.width, point.height], [0, 0]);
});
