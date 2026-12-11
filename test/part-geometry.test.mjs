import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import { Resources } from '../src/resources.mjs';
import {
    Appearance,
    PART_NAMES,
    PartType as T,
    createPart,
    partDefinition,
    vgaShapeId,
} from '../src/game/parts.mjs';
import { resetDesignPart } from '../src/game/design.mjs';
import { Simulation } from '../src/game/simulation.mjs';
import { World } from '../src/game/world.mjs';
import { SpriteRenderer } from '../src/graphics/sprites.mjs';
import { collisionBorder } from '../src/game/collisions.mjs';

const resources = new Resources(new URL('../win31/', import.meta.url), async (url) => ({
    ok: true,
    arrayBuffer: async () => new Uint8Array(await readFile(url)).buffer,
}));
await resources.load();
const points = [T.BELT, T.ROPE, T.SEVERED_ROPE];
const frameSize = (type, state) => {
    assert.ok(!points.includes(type), 'Point records must not look up an auxiliary sprite');
    const frame = resources.shape(type).frames[state];
    return frame ? [frame.width, frame.height] : null;
};
const machine = (parts = []) => ({ freeform: true, parts, gravity: 272, airPressure: 67 });

test('all 66 initial collision outlines match the original vertex-count table', () => {
    for (let type = 0; type < PART_NAMES.length; type++) {
        const simulation = new Simulation(new World(machine([createPart(type, 0, 100, 100)])), {
            frameSize,
        });
        // 1070:008c computes all four switch normals, then exposes only its first edge.
        const count = type === T.LIGHT_SWITCH ? 1 : partDefinition(type).collisionVertexCount;
        assert.equal(simulation.body(0).border.length, count, PART_NAMES[type]);
    }
});

test('zero-vertex helpers remain nonphysical with positive sprite dimensions', () => {
    const types = PART_NAMES.map((_, type) => type).filter(
        (type) => partDefinition(type).collisionVertexCount === 0,
    );
    assert.deepEqual(types, [7, 8, 10, 23, 29, 30, 38, 41, 49, 58]);
    for (const type of types) {
        const part = createPart(type, 0, 100, 100);
        part.width = 100;
        part.height = 100;
        assert.deepEqual(collisionBorder(part), [], PART_NAMES[type]);
    }
});

test('editor reset and simulation both retain zero-size connection records', () => {
    for (const type of points) {
        const part = createPart(type, 0, 100, 100);
        part.width = 56;
        part.height = 47;
        resetDesignPart(part, frameSize);
        assert.deepEqual([part.width, part.height], [0, 0]);
        const simulation = new Simulation(new World(machine([part])), { frameSize });
        assert.deepEqual([simulation.body(0).part.width, simulation.body(0).part.height], [0, 0]);
        const renderer = new SpriteRenderer(null, resources);
        assert.deepEqual(renderer.bounds(part), { x: 100, y: 100, width: 0, height: 0 });
        const commands = [];
        renderer.commands(part, 0, commands);
        if (type === T.SEVERED_ROPE) assert.deepEqual(commands, []);
        else assert.equal(commands[0].kind, type === T.BELT ? 'belt' : 'rope');
    }
});

test('zero-size factory defaults do not hide genuine explosion images', () => {
    const simulation = new Simulation(new World(machine()), { frameSize });
    const blast = simulation.spawn(T.EXPLOSION, 100, 100, 'fixed');
    assert.deepEqual([blast.part.width, blast.part.height], [72, 61]);
    assert.equal(blast.border.length, 0);
    const commands = [];
    new SpriteRenderer(null, resources).commands(blast.part, 0, commands);
    assert.ok(commands.length > 0);
    assert.equal(commands[0].type, T.EXPLOSION);
});

test('spawned parts copy their resolved initial dimensions into the base size', () => {
    const simulation = new Simulation(new World(machine()), { frameSize });
    for (const [type, size] of [
        [T.BULLET, [40, 7]],
        [T.CANNONBALL, [24, 23]],
        [T.EXPLOSION, [72, 61]],
        [T.SEVERED_ROPE, [0, 0]],
    ]) {
        const body = simulation.spawn(type, 100, 100);
        assert.deepEqual([body.part.baseWidth, body.part.baseHeight], size, PART_NAMES[type]);
        assert.deepEqual([body.part.width, body.part.height], size, PART_NAMES[type]);
    }
});

test('the two shared VGA resource IDs are never used as standalone sprites for connections', () => {
    const groups = new Map();
    for (let type = 0; type < PART_NAMES.length; type++) {
        const id = vgaShapeId(type);
        if (!groups.has(id)) groups.set(id, []);
        groups.get(id).push(type);
    }
    assert.deepEqual(
        [...groups.values()].filter((types) => types.length > 1),
        [
            [T.BELT, T.BASKETBALL],
            [T.SEVERED_ROPE, T.ELECTRIC_MOTOR],
        ],
    );
});

test('electric motors retain the original five-point outline for both orientations', () => {
    const part = createPart(T.ELECTRIC_MOTOR, 0, 100, 200);
    assert.deepEqual(
        collisionBorder(part).map(({ x, y }) => [x, y]),
        [
            [0, 19],
            [26, 0],
            [53, 24],
            [48, 46],
            [6, 46],
        ],
    );
    part.appearance |= Appearance.FLIP_X;
    assert.deepEqual(
        collisionBorder(part).map(({ x, y }) => [x, y]),
        [
            [0, 24],
            [27, 0],
            [53, 19],
            [47, 46],
            [5, 46],
        ],
    );
    for (const flip of [0, Appearance.FLIP_X]) {
        const motor = createPart(T.ELECTRIC_MOTOR, 0, 100, 200);
        motor.group = 'fixed';
        motor.appearance |= flip;
        const simulation = new Simulation(
            new World(machine([motor, createPart(T.BOWLING_BALL, 1, 110, 130)])),
            { frameSize },
        );
        let contacted = false;
        for (let tick = 0; tick < 30; tick++) {
            simulation.update();
            if (simulation.body(1).contact?.target === simulation.body(0)) contacted = true;
        }
        assert.ok(contacted, 'A falling ball must collide with the real electric motor');
    }
});
