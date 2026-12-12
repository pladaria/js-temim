import assert from 'node:assert/strict';
import test from 'node:test';
import { World } from '../src/game/world.mjs';
import { Editor } from '../src/game/editor.mjs';
import { PartType, createPart } from '../src/game/parts.mjs';
import { atmosphere, integrateMotion } from '../src/game/atmosphere.mjs';
import { Simulation } from '../src/game/simulation.mjs';
import { encodeMachine } from '../src/io/write-puzzle.mjs';
import { decodePuzzle } from '../src/io/puzzle.mjs';
import { SaveStore } from '../src/storage.mjs';

function machine(parts = []) {
    return { freeform: true, parts, objective: '', musicId: 1001, gravity: 272, airPressure: 67 };
}

test('original Earth atmosphere integer values are preserved', () => {
    assert.deepEqual(atmosphere(272, 67, PartType.BOWLING_BALL), {
        acceleration: 269,
        terminalVelocity: 9695,
    });
    assert.deepEqual(atmosphere(272, 67, PartType.BALLOON), {
        acceleration: -198,
        terminalVelocity: 9695,
    });
    assert.deepEqual(atmosphere(272, 67, PartType.BULLET), {
        acceleration: 0,
        terminalVelocity: 12288,
    });
    assert.equal(atmosphere(272, 67, PartType.EIGHT_BALL).acceleration, 0);
    assert.equal(atmosphere(0, 67, PartType.BOWLING_BALL).acceleration, 1);
});

test('velocity, force and nine-bit fixed-point positions preserve integer truncation', () => {
    const body = {
        x: 10,
        y: 20,
        positionX: 5120,
        positionY: 10240,
        velocityX: 0,
        velocityY: 0,
        mass: 200,
    };
    const environment = atmosphere(272, 67, PartType.BOWLING_BALL);
    integrateMotion(body, environment);
    assert.equal(body.velocityY, 269);
    assert.equal(body.y, 20);
    assert.equal(body.force, 53800);
    integrateMotion(body, environment);
    assert.equal(body.velocityY, 538);
    assert.equal(body.positionY, 11047);
    assert.equal(body.y, 21);
    body.velocityY = 9690;
    integrateMotion(body, environment);
    assert.equal(body.velocityY, 9695);
});

test('placing, moving, undoing and returning a bin part preserve the initial design', () => {
    const part = createPart(PartType.INCLINE, 0, -1, -1);
    part.group = 'inventory';
    const world = new World({ ...machine([part]), freeform: false, id: 1 });
    const editor = new Editor(world);
    assert.equal(editor.place(0, 30, 35).group, 'placed');
    assert.deepEqual([world.part(0).x, world.part(0).y], [24, 24]);
    editor.beginDrag(0, 36, 36);
    editor.move(85, 100);
    assert.deepEqual([world.part(0).x, world.part(0).y], [72, 88]);
    editor.drag = null;
    assert.ok(editor.undo());
    assert.deepEqual([world.part(0).x, world.part(0).y], [24, 24]);
    editor.selection = 0;
    editor.remove();
    assert.equal(world.part(0).group, 'inventory');
    assert.ok(editor.undo());
    assert.equal(world.part(0).group, 'placed');
});

test('TIM export places balls in the moving list and walls in the fixed list', () => {
    const world = new World(machine());
    const editor = new Editor(world);
    editor.add(PartType.BOWLING_BALL, 80, 80);
    editor.add(PartType.BRICK_WALL, 80, 240);
    const decoded = decodePuzzle(encodeMachine(world.puzzle, world.parts), { freeform: true });
    assert.equal(decoded.parts[0].type, PartType.BRICK_WALL);
    assert.equal(decoded.parts[0].group, 'fixed');
    assert.equal(decoded.parts[1].type, PartType.BOWLING_BALL);
    assert.equal(decoded.parts[1].group, 'moving');
});

test('all original part types have a native behavior entry', async () => {
    const { BEHAVIORS } = await import('../src/game/behaviors/index.mjs');
    for (let type = 0; type < 66; type++) assert.ok(BEHAVIORS.has(type), `Missing type ${type}`);
});

test('a ball bounces on a wall and stopping restores the complete design', () => {
    const ball = createPart(PartType.BOWLING_BALL, 0, 80, 80);
    const wall = createPart(PartType.BRICK_WALL, 1, 80, 280);
    wall.width = wall.designWidth = 160;
    const world = new World(machine([ball, wall]));
    const design = world.snapshot();
    const simulation = new Simulation(world);
    let bounced = false;
    for (let tick = 0; tick < 200; tick++) {
        const previousVelocity = simulation.bodies[0].velocityY;
        simulation.update();
        if (previousVelocity > 0 && simulation.bodies[0].velocityY < 0) bounced = true;
        assert.ok(world.part(0).y + world.part(0).height <= wall.y);
    }
    assert.ok(bounced);
    assert.equal(world.part(0).y, 248);
    simulation.stop();
    assert.deepEqual(world.parts, design);
    assert.equal(world.ticks, 0);
});

test('local saves distinguish completed puzzles, visited puzzles and designs', () => {
    const values = new Map();
    const storage = {
        getItem: (key) => values.get(key),
        setItem: (key, value) => values.set(key, value),
    };
    const store = new SaveStore(storage);
    store.data.currentPuzzle = 12;
    store.saveMachine('puzzle:12', []);
    assert.deepEqual(new SaveStore(storage).data.completed, []);
    store.complete(3);
    store.complete(12);
    store.complete(3);
    assert.deepEqual(new SaveStore(storage).data.completed, [3, 12]);
    assert.equal(store.complete(161), false);
});

test('old fast-rope preferences are discarded without changing saves or other preferences', () => {
    const saved = {
        version: 1,
        completed: [1, 2],
        currentPuzzle: 3,
        preferences: { fasterRopeUpdate: true, musicOn: false, physicsMode: 'original' },
    };
    let encoded = JSON.stringify(saved);
    const store = new SaveStore({
        getItem: () => encoded,
        setItem: (_key, value) => (encoded = value),
    });
    assert.deepEqual(store.data.preferences, { musicOn: false, physicsMode: 'original' });
    assert.deepEqual(store.data.completed, [1, 2]);
    assert.equal(store.data.currentPuzzle, 3);
    store.write();
    assert.equal(Object.hasOwn(JSON.parse(encoded).preferences, 'fasterRopeUpdate'), false);
});

test('runtime order stays stable and spawned pieces join the mass order', () => {
    const world = new World(
        machine([
            createPart(PartType.BASEBALL, 0, 10, 0),
            createPart(PartType.BASEBALL, 1, 10, 50),
            createPart(PartType.BOWLING_BALL, 2, 90, 50),
        ]),
    );
    const simulation = new Simulation(world);
    const order = world.orderedParts.map((part) => part.id);
    simulation.setPosition(simulation.body(0), 10, 500);
    assert.deepEqual(
        world.orderedParts.map((part) => part.id),
        order,
    );
    const light = simulation.spawn(PartType.BALLOON, 100, 100);
    assert.equal(world.orderedParts[0].id, light.part.id);
    simulation.stop();
    assert.deepEqual(
        world.orderedParts.map((part) => part.id),
        order,
    );
});

test('moving-body separation compares actual centers, including unequal widths', async () => {
    const { collideMovingBodies, bounceOffSurface } = await import('../src/game/response.mjs');
    const world = new World(
        machine([
            createPart(PartType.BASKETBALL, 0, 0, 0),
            createPart(PartType.BASKETBALL, 1, 20, 32),
        ]),
    );
    const simulation = new Simulation(world);
    const [first, second] = [simulation.body(0), simulation.body(1)];
    first.part.width = 64;
    first.velocityY = 0;
    collideMovingBodies(first, second);
    assert.equal(first.velocityX, -1024);
    assert.equal(second.velocityX, 1024);
    first.contact = { angle: 0, target: second };
    first.contactLeft = first.contactRight = true;
    first.velocityX = 0;
    first.velocityY = -1024;
    bounceOffSurface(first);
    assert.equal(first.velocityY, 704); // -(-1024 * 192 >> 8) - 64.
});

test('freeform settings and locks survive storage alongside legacy designs', () => {
    const values = new Map();
    const storage = {
        getItem: (key) => values.get(key),
        setItem: (key, value) => values.set(key, value),
    };
    const world = new World(machine([createPart(PartType.BASKETBALL, 0, 80, 80)]));
    const editor = new Editor(world);
    editor.selection = 0;
    assert.ok(editor.toggleLock());
    assert.equal(editor.editable(world.part(0)), false);
    assert.equal(editor.canInspect(world.part(0)), true);
    const store = new SaveStore(storage);
    const puzzle = {
        ...world.puzzle,
        gravity: 123,
        airPressure: 87,
        objective: 'A saved machine.',
    };
    store.saveMachine('freeform', world.snapshot(), puzzle);
    const saved = new SaveStore(storage);
    assert.ok(Array.isArray(saved.data.machines.freeform));
    assert.deepEqual(saved.data.machineSettings.freeform, {
        gravity: 123,
        airPressure: 87,
        objective: 'A saved machine.',
        musicId: 1001,
    });
    const restored = new World({ ...puzzle, parts: saved.data.machines.freeform });
    const restoredEditor = new Editor(restored);
    restoredEditor.selection = 0;
    assert.ok(restoredEditor.toggleLock());
    assert.ok(restoredEditor.beginDrag(0, 80, 80));
});

test('moving impacts sample a common tick boundary without shifting the actual bodies', async () => {
    const { collideMovingBodies } = await import('../src/game/response.mjs');
    for (const [sampleStep, targetY] of [
        [0, 0],
        [0.5, 1],
        [-0.5, -1],
    ]) {
        const first = createPart(PartType.BASEBALL, 0, 0, 0);
        const second = createPart(PartType.BASEBALL, 1, 20, targetY);
        const simulation = new Simulation(new World(machine([first, second])));
        const a = simulation.body(0);
        const b = simulation.body(1);
        a.velocityX = 512;
        a.velocityY = 1024;
        collideMovingBodies(a, b, sampleStep);
        // At the sample time the centers have equal Y. Equal masses exchange horizontal
        // velocity, retain their tangential velocity, then apply the native one-half damping.
        assert.deepEqual([a.velocityX, a.velocityY, b.velocityX, b.velocityY], [0, 512, 256, 0]);
        assert.deepEqual([a.x, a.y, b.x, b.y], [0, 0, 20, targetY]);
        assert.equal(a.responded && b.responded, true);
    }
});
