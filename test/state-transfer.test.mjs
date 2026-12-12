import assert from 'node:assert/strict';
import test from 'node:test';
import { readFile } from 'node:fs/promises';
import { Resources } from '../src/resources.mjs';
import { World } from '../src/game/world.mjs';
import { Editor } from '../src/game/editor.mjs';
import { SaveStore } from '../src/storage.mjs';
import { PartType, createPart } from '../src/game/parts.mjs';
import { TemimApp, Playback } from '../src/app.mjs';
import { EnhancedSimulation } from '../src/game/enhanced-simulation.mjs';
import { decodeMachineDelta } from '../src/io/machine-delta.mjs';
import puzzle23Design from './fixtures/puzzle-23-design.json' with { type: 'json' };

const KEY = 'js-temim:save:v1';
const resources = await new Resources(new URL('../win31/', import.meta.url), async (url) => ({
    ok: true,
    arrayBuffer: async () => new Uint8Array(await readFile(url)).buffer,
})).load();
function openStore(storage) {
    const store = new SaveStore(storage);
    store.setOriginalPuzzles(resources.puzzles);
    return store;
}
function expanded(store) {
    return {
        ...structuredClone(store.data),
        version: 1,
        machines: Object.fromEntries(
            Object.keys(store.data.machines).map((key) => [key, store.loadMachine(key)]),
        ),
    };
}
function memoryStorage() {
    const values = new Map();
    return {
        values,
        writes: 0,
        getItem(key) {
            return values.get(key) ?? null;
        },
        setItem(key, value) {
            values.set(key, value);
            this.writes++;
        },
    };
}

function state() {
    return {
        version: 1,
        completed: [1, 9, 47],
        currentPuzzle: 9,
        highestUnlocked: 48,
        score: 12345,
        machines: {
            'puzzle:9': [createPart(PartType.SCISSORS, 0, 100, 150)],
            freeform: [createPart(PartType.BASEBALL, 0, 40, 60)],
        },
        machineSettings: {
            freeform: { gravity: 200, airPressure: 60, objective: 'Test', musicId: 1001 },
        },
        preferences: {
            language: 'es-ES',
            soundOn: true,
            musicOn: false,
            scalingAlgorithm: 'original',
            ropeAntialiasing: false,
            physicsMode: 'original',
        },
    };
}

test('export preserves nonsequential progress, designs and all preferences as JSON', () => {
    const storage = memoryStorage();
    storage.setItem(KEY, JSON.stringify(state()));
    const store = openStore(storage);
    // Export must include current preferences even before the next storage write.
    store.data.preferences.musicOn = true;
    const before = expanded(store);
    const writes = storage.writes;
    const exported = store.exportState();
    const restored = openStore(memoryStorage());
    restored.importState(exported);
    assert.deepEqual(expanded(restored), before);
    assert.deepEqual(expanded(store), before);
    assert.equal(storage.writes, writes);
    assert.equal(JSON.parse(exported).version, 2);
    assert.equal(exported.includes('\n'), false);
    assert.equal(Array.isArray(JSON.parse(exported).machines['puzzle:9']), false);
});

test('import replaces the complete save rather than merging, and survives a reload', () => {
    const storage = memoryStorage();
    storage.setItem(KEY, JSON.stringify({ ...state(), machines: { obsolete: [] } }));
    storage.setItem('another-game', 'keep');
    const store = openStore(storage);
    const imported = state();
    store.importState(JSON.stringify(imported));
    assert.deepEqual(expanded(store), imported);
    assert.deepEqual(JSON.parse(storage.getItem(KEY)), store.data);
    assert.deepEqual(expanded(openStore(storage)), imported);
    assert.equal(Object.hasOwn(store.data.machines, 'obsolete'), false);
    assert.equal(storage.getItem('another-game'), 'keep');
});

test('malformed or unsupported backups cannot overwrite any existing state', () => {
    const storage = memoryStorage();
    const store = openStore(storage);
    store.data = state();
    store.write();
    const before = storage.getItem(KEY);
    const data = store.data;
    const writes = storage.writes;
    const invalid = [
        null,
        [],
        {},
        { version: 1 },
        { ...state(), version: 3 },
        { ...state(), completed: [0, 161] },
        { ...state(), completed: {} },
        { ...state(), currentPuzzle: 161 },
        { ...state(), highestUnlocked: 0 },
        { ...state(), score: -1 },
        { ...state(), score: 1.5 },
        { ...state(), machines: { freeform: null } },
        { ...state(), machineSettings: { freeform: [] } },
        { ...state(), preferences: [] },
    ];
    for (const text of ['{broken', ...invalid.map((value) => JSON.stringify(value))]) {
        assert.throws(() => store.importState(text));
        assert.equal(storage.getItem(KEY), before);
        assert.equal(store.data, data);
        assert.equal(storage.writes, writes);
    }
});

test('a rejected storage write leaves the previous save and in-memory state intact', () => {
    const storage = memoryStorage();
    const store = openStore(storage);
    store.write();
    const before = storage.getItem(KEY);
    const data = store.data;
    storage.setItem = () => {
        throw new Error('Storage quota exceeded');
    };
    assert.throws(() => store.importState(JSON.stringify(state())), /Storage quota exceeded/);
    assert.equal(storage.getItem(KEY), before);
    assert.equal(store.data, data);
});

test('legacy saves migrate in place when original levels become available', () => {
    const storage = memoryStorage();
    storage.setItem(KEY, JSON.stringify(state()));
    const store = openStore(storage);
    assert.equal(JSON.parse(storage.getItem(KEY)).version, 2);
    assert.deepEqual(expanded(store), state());
    assert.deepEqual([...storage.values.keys()], [KEY]);
    assert.deepEqual(store.data.machines.freeform, state().machines.freeform);
});

test('unchanged designs for all 160 levels contain no piece data', () => {
    const store = openStore(memoryStorage());
    for (const puzzle of resources.puzzles) {
        const parts = new World(puzzle).parts;
        const key = `puzzle:${puzzle.id}`;
        store.saveMachine(key, parts, puzzle);
        assert.deepEqual(store.data.machines[key], { changes: [] });
        assert.deepEqual(store.loadMachine(key), parts);
    }
});

test('level-11 placements and power connections survive compact save, export and reload', () => {
    const world = new World(resources.puzzle(11));
    const editor = new Editor(world);
    for (const args of [
        [9, 424, 152],
        [10, 403, 93],
        [11, 39, 228],
    ])
        assert.ok(editor.place(...args));
    const parts = world.snapshot();
    const storage = memoryStorage();
    const store = openStore(storage);
    store.saveMachine('puzzle:11', parts, world.puzzle);
    const encoded = store.exportState();
    assert.ok(encoded.length < JSON.stringify(parts).length / 4);
    assert.deepEqual(openStore(storage).loadMachine('puzzle:11'), parts);
    const restored = openStore(memoryStorage());
    restored.importState(encoded);
    assert.deepEqual(restored.loadMachine('puzzle:11'), parts);
    const clone = restored.loadMachine('puzzle:11');
    clone[0].x++;
    assert.deepEqual(restored.loadMachine('puzzle:11'), parts);
});

test('invalid compact references cannot overwrite an existing save', () => {
    const storage = memoryStorage();
    const store = openStore(storage);
    store.write();
    const before = storage.getItem(KEY);
    const data = store.data;
    for (const machine of [
        { changes: [], order: [0, 0] },
        { changes: [], order: [9999] },
        { changes: [{ id: 9999, fields: { x: 1 } }] },
        {
            changes: [
                { id: 0, fields: {} },
                { id: 0, fields: {} },
            ],
        },
        { changes: [{ id: 0, fields: { id: 4 } }] },
        { changes: [{ id: 0, fields: {}, removed: ['type'] }] },
    ]) {
        const invalid = { ...state(), version: 2, machines: { 'puzzle:9': machine } };
        assert.throws(() => store.importState(JSON.stringify(invalid)));
        assert.equal(storage.getItem(KEY), before);
        assert.equal(store.data, data);
    }
});

test('exporting from victory retains the initial design and produces a replayable save', () => {
    const store = openStore(memoryStorage());
    const world = new World(resources.puzzle(23));
    world.restore(decodeMachineDelta(puzzle23Design, world.parts));
    const frameSize = (type, state) => {
        const frame = resources.shape(type).frames[state];
        return frame ? [frame.width, frame.height] : null;
    };
    const simulation = new EnhancedSimulation(world, { physicsMode: 'original', frameSize });
    const initial = structuredClone(simulation.design);
    for (let step = 0; step < 200 && !simulation.completed; step++) simulation.update();
    assert.equal(simulation.completed, true);
    assert.ok(world.parts.length > initial.length, 'The running machine has spawned bullets');
    assert.notDeepEqual(world.parts, initial);
    const app = Object.assign(Object.create(TemimApp.prototype), {
        world,
        simulation,
        save: store,
        playback: Playback.STOPPED,
        victory: { summary: true },
        editor: null,
    });
    store.complete(23);
    app.persistMachine();
    const imported = openStore(memoryStorage());
    imported.importState(store.exportState());
    assert.deepEqual(imported.loadMachine('puzzle:23'), initial);
    assert.ok(imported.data.completed.includes(23));
    const replayWorld = new World(resources.puzzle(23));
    replayWorld.restore(imported.loadMachine('puzzle:23'));
    const replay = new EnhancedSimulation(replayWorld, { physicsMode: 'original', frameSize });
    assert.equal(replay.completed, false);
    for (let step = 0; step < 200 && !replay.completed; step++) replay.update();
    assert.equal(replay.completed, true);
});
