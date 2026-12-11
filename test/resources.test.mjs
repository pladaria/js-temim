import { partDefinition } from '../src/game/parts.mjs';
import assert from 'node:assert/strict';
import { readFile, readdir } from 'node:fs/promises';
import test from 'node:test';
import { PrsArchive } from '../src/io/prs.mjs';
import { decodeBitmap, decodeShapeTable } from '../src/io/bitmap.mjs';
import { decodePuzzle } from '../src/io/puzzle.mjs';
import { encodeMachine } from '../src/io/write-puzzle.mjs';
import { Resources } from '../src/resources.mjs';
import { SpriteRenderer } from '../src/graphics/sprites.mjs';
import { World } from '../src/game/world.mjs';

const original = (name) => readFile(new URL(`../win31/${name}`, import.meta.url));
const resources = new Resources(new URL('../win31/', import.meta.url), async (url) => ({
    ok: true,
    arrayBuffer: async () => new Uint8Array(await readFile(url)).buffer,
}));
await resources.load();

test('all original PRS entries are read with their inclusive lengths', async () => {
    for (const [name, count] of [
        ['TIMWIN.PRS', 191],
        ['TIM256.PRS', 148],
        ['TIM16.PRS', 148],
    ]) {
        const bytes = await original(name);
        const archive = new PrsArchive(bytes);
        assert.equal(archive.entries.length, count);
        const last = archive.entries.at(-1);
        assert.equal(last.offset + 28 + last.data.length, bytes.length);
    }
});

test('truncated PRS resources and incorrect signatures are rejected', async () => {
    const bytes = new Uint8Array(await original('TIMWIN.PRS'));
    assert.throws(() => new PrsArchive(bytes.subarray(0, -1)), /truncated/);
    const corrupt = bytes.slice();
    corrupt[0] = 0;
    assert.throws(() => new PrsArchive(corrupt), /signature/);
    const length = bytes.slice();
    new DataView(length.buffer).setUint32(72, 10, true);
    assert.throws(() => new PrsArchive(length), /length/);
});

test('every original VGA and 16-color BMP/Pak resource decodes', async () => {
    for (const name of ['TIM256.PRS', 'TIM16.PRS']) {
        const archive = new PrsArchive(await original(name));
        let count = 0;
        for (const entry of archive.entries.filter((item) => item.type === 'BMP')) {
            const bitmap = decodeBitmap(entry.data);
            const frames = decodeShapeTable(archive.get('Pak', entry.id).data, bitmap);
            assert.equal(bitmap.rgba.length, bitmap.width * bitmap.height * 4);
            assert.ok(frames.length > 0);
            for (let index = 0; index < bitmap.indices.length; index++) {
                assert.equal(bitmap.rgba[index * 4 + 3], bitmap.indices[index] === 5 ? 0 : 255);
            }
            count++;
        }
        assert.equal(count, 74);
    }
});

test('the original mixed-endian frame coordinates are retained', () => {
    assert.deepEqual(resources.shape(0).frames[0], { x: 0, y: 0, width: 32, height: 32 });
    assert.deepEqual(resources.shape(4).frames[1], { x: 0, y: 48, width: 72, height: 71 });
    assert.equal(resources.shape(9).frames[0].width, 32);
    const clipped = resources.shape(110).frames[7];
    assert.equal(clipped.width, 165);
    assert.ok(clipped.x + clipped.width > resources.shape(110).bitmap.width);
});

test('all 160 original puzzle layouts and connection indexes parse completely', () => {
    assert.equal(resources.puzzles.length, 160);
    assert.deepEqual(
        resources.puzzles.map((puzzle) => puzzle.id),
        Array.from({ length: 160 }, (_, index) => index + 1),
    );
    const tutorial = resources.puzzle(1);
    assert.equal(tutorial.title, 'TUTORIAL:  PUT THE BALL IN THE HOOP');
    assert.equal(tutorial.objective, 'Make the basketball go through the hoop.');
    assert.equal(tutorial.airPressure, 67);
    assert.equal(tutorial.gravity, 272);
    assert.equal(tutorial.parts.filter((part) => part.group === 'fixed').length, 10);
    assert.equal(tutorial.parts.filter((part) => part.group === 'moving').length, 4);
    assert.equal(tutorial.parts.filter((part) => part.group === 'inventory').length, 9);
    assert.deepEqual(
        [tutorial.parts[10].type, tutorial.parts[10].x, tutorial.parts[10].y],
        [9, 248, 40],
    );
});

test('all original layouts have native sprite commands and roundtrip through TIM export', () => {
    const sprites = new SpriteRenderer(null, resources);
    for (const puzzle of [...resources.puzzles, resources.scene(200), resources.scene(201)]) {
        const world = new World(puzzle);
        const commands = [];
        for (const part of world.visibleParts) sprites.commands(part, 0, commands);
        assert.ok(commands.length > 0, `Puzzle ${puzzle.id}`);
        for (const command of commands) {
            if (!command.kind) {
                assert.ok(
                    resources.shape(command.type).frames[command.frame],
                    `Missing frame ${command.type}:${command.frame} in puzzle ${puzzle.id}`,
                );
                assert.ok(command.layer >= 0 && command.layer <= 5);
            }
        }
        const exported = decodePuzzle(encodeMachine(puzzle, puzzle.parts), { freeform: true });
        assert.equal(exported.version, 0x105);
        assert.equal(exported.parts.length, puzzle.parts.length);
        assert.deepEqual(exported.parts, puzzle.parts);
    }
});

test('all eight supplied machines preserve connections on import and export', async () => {
    const names = (await readdir(new URL('../win31/', import.meta.url))).filter((name) =>
        name.endsWith('.TIM'),
    );
    assert.equal(names.length, 8);
    for (const name of names) {
        const puzzle = decodePuzzle(await original(name), { freeform: true });
        const restored = decodePuzzle(encodeMachine(puzzle, puzzle.parts), { freeform: true });
        assert.deepEqual(restored.parts, puzzle.parts, name);
    }
});

test('malformed part references and extra puzzle data are rejected', () => {
    const puzzle = resources.puzzle(1);
    const bytes = encodeMachine(puzzle, puzzle.parts);
    const trailing = new Uint8Array(bytes.length + 1);
    trailing.set(bytes);
    assert.throws(() => decodePuzzle(trailing, { freeform: true }), /unparsed bytes/);
    const firstPartOffset = 17 + puzzle.objective.length;
    new DataView(bytes.buffer).setUint16(firstPartOffset + 40, 900, true);
    assert.throws(() => decodePuzzle(bytes, { freeform: true }), /Invalid part reference/);
});

test('all puzzles and demonstration scenes simulate with valid animation frames', async () => {
    const { Simulation } = await import('../src/game/simulation.mjs');
    const inputs = [...resources.puzzles, resources.scene(200), resources.scene(201)];
    for (const name of (await readdir(new URL('../win31/', import.meta.url))).filter((name) =>
        name.endsWith('.TIM'),
    ))
        inputs.push(await resources.machine(name));
    for (const puzzle of inputs) {
        const world = new World(puzzle);
        const design = world.snapshot();
        const simulation = new Simulation(world, {
            frameSize(type, state) {
                const frame = resources.shape(type).frames[state];
                return frame ? [frame.width, frame.height] : null;
            },
        });
        for (let tick = 0; tick < 500; tick++) {
            simulation.update();
            for (const body of simulation.targets) {
                if (
                    body.part.appearance & 0x2000 ||
                    [8, 10, 49].includes(body.part.type) ||
                    body.part.width <= 0 ||
                    body.part.height <= 0
                )
                    continue;
                const definition = partDefinition(body.part.type);
                assert.ok(
                    definition.layers?.[body.part.state] ||
                        resources.shape(body.part.type).frames[body.part.state],
                    `Puzzle ${puzzle.id}: ${body.part.type}:${body.part.state}, tick ${tick}`,
                );
            }
        }
        simulation.stop();
        assert.deepEqual(simulation.world.parts, design);
    }
});

test('loading original machines binds endpoint ownership before simulation or editing', () => {
    for (const puzzle of [...resources.puzzles, resources.scene(200), resources.scene(201)]) {
        const world = new World(puzzle);
        for (const owner of world.visibleParts) {
            if (owner.type === 8 && owner.belt?.every((id) => world.part(id)))
                for (const id of owner.belt) assert.deepEqual(world.part(id).belt, owner.belt);
            if (owner.type !== 10) continue;
            const connection = owner.ropes[0].connection;
            if (!connection?.parts.every((id) => world.part(id))) continue;
            for (let index = 0; index < 2; index++) {
                const end = world.part(connection.parts[index]);
                assert.equal(end.ropes[connection.slots[index]].connection, connection);
            }
        }
    }
});

test('the original title and credit machines alternate after their exact step counts', async () => {
    const { Demonstration } = await import('../src/game/scenes.mjs');
    const demo = new Demonstration(resources, {
        frameSize(type, state) {
            const frame = resources.shape(type).frames[state];
            return frame ? [frame.width, frame.height] : null;
        },
    });
    const first = demo.world;
    for (let tick = 0; tick < 272; tick++) assert.equal(demo.update(), false);
    assert.equal(demo.world, first);
    assert.equal(demo.update(), true);
    assert.equal(demo.world.puzzle.id, 201);
    assert.deepEqual(demo.definition.camera, { x: -16, y: 0 });
    for (let tick = 0; tick < 338; tick++) assert.equal(demo.update(), false);
    assert.equal(demo.update(), true);
    assert.equal(demo.world.puzzle.id, 200);
    assert.equal(demo.world.ticks, 0);
});

test('publisher animation retains original frame coordinates, cues and hold', async () => {
    const { PublisherIntro } = await import('../src/game/scenes.mjs');
    const effects = [];
    const intro = new PublisherIntro({ stopMusic() {}, playEffect: (id) => effects.push(id) });
    assert.deepEqual(intro.frame, [
        [632, 14, 3],
        [640, 40, 7],
    ]);
    for (let i = 0; i < 35; i++) assert.equal(intro.update(), false);
    assert.deepEqual(intro.frame, [
        [415, 10, 6],
        [460, 40, 7],
    ]);
    assert.equal(effects.at(-1), 19);
    assert.equal(effects.filter((id) => id === 20).length, 6);
    assert.equal(intro.update(1554), false);
    assert.equal(intro.update(1), true);
});
