import assert from 'node:assert/strict';
import test from 'node:test';
import { World } from '../src/game/world.mjs';
import { Editor } from '../src/game/editor.mjs';
import { PartType, createPart } from '../src/game/parts.mjs';
import { atmosphere, integrateMotion } from '../src/game/atmosphere.mjs';
import { Simulation, PendingMechanicError } from '../src/game/simulation.mjs';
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
    assert.deepEqual([world.part(0).x, world.part(0).y], [32, 32]);
    editor.beginDrag(0, 36, 36);
    editor.move(85, 100);
    assert.deepEqual([world.part(0).x, world.part(0).y], [80, 96]);
    editor.drag = null;
    assert.ok(editor.undo());
    assert.deepEqual([world.part(0).x, world.part(0).y], [32, 32]);
    editor.selection = 0;
    editor.remove();
    assert.equal(world.part(0).group, 'inventory');
    assert.ok(editor.undo());
    assert.equal(world.part(0).group, 'placed');
});

test('freeform TIM export keeps placed balls in the moving list and walls in the fixed list', () => {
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

test('unsupported behaviors and contact never silently produce invented physics', () => {
    const cat = createPart(PartType.POKEY_THE_CAT, 0, 80, 80);
    assert.throws(() => new Simulation(new World(machine([cat]))), PendingMechanicError);
    const ball = createPart(PartType.BOWLING_BALL, 0, 80, 80);
    const wall = createPart(PartType.BRICK_WALL, 1, 80, 120);
    const world = new World(machine([ball, wall]));
    const simulation = new Simulation(world);
    let stopped = false;
    for (let tick = 0; tick < 50; tick++) {
        const before = world.snapshot();
        try {
            simulation.update();
        } catch (error) {
            assert.ok(error instanceof PendingMechanicError);
            assert.deepEqual(world.snapshot(), before);
            stopped = true;
            break;
        }
    }
    assert.ok(stopped);
    simulation.stop();
    assert.deepEqual(world.parts, machine([ball, wall]).parts);
});

test('local saves keep completed IDs distinct from merely visited puzzles and saved machines', () => {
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
