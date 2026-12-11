import assert from 'node:assert/strict';
import test from 'node:test';
import { createPart, PartType as T } from '../src/game/parts.mjs';
import { World } from '../src/game/world.mjs';
import { Editor } from '../src/game/editor.mjs';
import { resetDesignPart } from '../src/game/design.mjs';
import { ropeSegments } from '../src/graphics/connections.mjs';
import { Simulation } from '../src/game/simulation.mjs';
import { encodeMachine } from '../src/io/write-puzzle.mjs';
import { decodePuzzle } from '../src/io/puzzle.mjs';

function setup(parts) {
    const world = new World({
        freeform: false,
        id: 1,
        parts,
        objective: '',
        musicId: 1001,
        gravity: 272,
        airPressure: 67,
    });
    const editor = new Editor(world);
    for (const part of world.visibleParts) resetDesignPart(part);
    return { world, editor };
}
function tool(type, id) {
    const part = createPart(type, id, -1, -1);
    part.group = 'inventory';
    return part;
}

test('belts connect free shafts within the original 140-pixel bound and roundtrip', () => {
    const { world, editor } = setup([
        createPart(T.MOUSE_MOTOR, 0, 24, 24),
        createPart(T.GEAR, 1, 120, 24),
        tool(T.BELT, 2),
    ]);
    assert.ok(editor.beginConnection(2));
    assert.ok(editor.connection.attach(world.part(0), 40));
    world.part(1).x = 165;
    assert.equal(editor.connection.attach(world.part(1), 165), false);
    world.part(1).x = 120;
    assert.ok(editor.connection.attach(world.part(1), 125));
    assert.equal(editor.connection, null);
    assert.deepEqual(world.part(2).belt, [0, 1]);
    const restored = decodePuzzle(encodeMachine(world.puzzle, world.parts), { freeform: true });
    assert.equal(restored.parts.filter((part) => part.belt?.length === 2).length, 3);
    assert.ok(new Simulation(new World(restored)));
});

test('rope routing through a pulley retains both endpoint slots and attachment ownership', () => {
    const { world, editor } = setup([
        createPart(T.BALLOON, 0, 80, 30),
        createPart(T.EYE_HOOK, 1, 180, 200),
        createPart(T.PULLEY, 2, 100, 100),
        tool(T.ROPE, 3),
    ]);
    editor.beginConnection(3);
    assert.equal(editor.connection.attach(world.part(2), 108), false);
    assert.ok(editor.connection.attach(world.part(0), 90));
    assert.ok(editor.connection.attach(world.part(2), 108));
    assert.ok(editor.connection.attach(world.part(1), 187));
    assert.equal(editor.connection, null);
    assert.deepEqual(world.part(3).ropes[0].connection, { parts: [0, 1], slots: [0, 0] });
    assert.deepEqual(world.part(2).links, [1, 0]);
    assert.equal(world.part(2).pulley, 3);
    assert.equal(ropeSegments(world, world.part(3)).length, 2);
    const restored = decodePuzzle(encodeMachine(world.puzzle, world.parts), { freeform: true });
    assert.ok(new Simulation(new World(restored)));
    editor.selection = 0;
    editor.remove();
    assert.equal(world.part(3).group, 'inventory');
    assert.deepEqual(world.part(2).links, [0xffff, 0xffff]);
    assert.equal(world.part(2).pulley, null);
    assert.equal(world.part(1).ropes[0].connection, null);
});

test('canceling an unfinished rope restores the design without an undo step', () => {
    const { world, editor } = setup([createPart(T.BALLOON, 0, 80, 30), tool(T.ROPE, 1)]);
    const before = world.snapshot();
    editor.beginConnection(1);
    editor.connection.attach(world.part(0), 80);
    editor.cancelConnection();
    assert.deepEqual(world.parts, before);
    assert.equal(editor.history.length, 0);
});

test('electrical appliances choose free sockets and update original socket sprites', () => {
    const { world, editor } = setup([
        createPart(T.GENERATOR, 0, 40, 100),
        tool(T.FAN, 1),
        tool(T.ELECTRIC_MOTOR, 2),
    ]);
    const first = editor.place(1, 120, 100);
    assert.ok(first);
    assert.equal(first.plugs[0], 0);
    assert.equal(world.part(0).plugs[0], 1);
    assert.ok(world.part(0).state & 4);
    editor.selection = 1;
    editor.remove();
    assert.equal(world.part(0).plugs[0], 0xffff);
    assert.equal(world.part(0).state & 4, 0);
});

test('mechanisms use the native 16-pixel grid while movable pieces keep pixel positions', () => {
    const { world, editor } = setup([tool(T.INCLINE, 0), tool(T.BASEBALL, 1)]);
    editor.place(0, 30, 35);
    assert.deepEqual([world.part(0).x, world.part(0).y], [24, 24]);
    editor.place(1, 99, 83);
    assert.deepEqual([world.part(1).x, world.part(1).y], [99, 83]);
});

test('moving a power source unplugs appliances and updates socket appearance', () => {
    const { world, editor } = setup([createPart(T.GENERATOR, 0, 40, 100), tool(T.FAN, 1)]);
    editor.place(1, 120, 100);
    world.part(0).group = 'placed';
    editor.beginDrag(0, 50, 110);
    editor.move(50, 190);
    assert.deepEqual(world.part(0).plugs, [0xffff, 0xffff]);
    assert.equal(world.part(1).plugs[0], 0xffff);
    assert.equal(world.part(0).state & 12, 0);
});

test('rope reconnection retains the fixed end and pulleys and cancels atomically', () => {
    const { world, editor } = setup([
        createPart(T.BALLOON, 0, 80, 30),
        createPart(T.EYE_HOOK, 1, 180, 200),
        createPart(T.PULLEY, 2, 100, 100),
        tool(T.ROPE, 3),
        createPart(T.EYE_HOOK, 4, 240, 200),
    ]);
    editor.beginConnection(3);
    for (const id of [0, 2, 1]) editor.connection.attach(world.part(id), world.part(id).x);
    const before = world.snapshot();
    editor.beginConnection(3);
    assert.equal(editor.connection.first.id, 0);
    assert.equal(editor.connection.last.id, 2);
    assert.equal(world.part(1).ropes[0].connection, null);
    editor.cancelConnection();
    assert.deepEqual(world.parts, before);
    editor.beginConnection(3);
    editor.connection.attach(world.part(4), 247);
    assert.deepEqual(world.part(3).ropes[0].connection.parts, [0, 4]);
    assert.equal(world.part(2).links[0], 4);
    assert.equal(world.part(1).ropes[0].connection, null);
});

test('resize handles keep the opposite edge fixed and retreat to the last legal grid step', () => {
    const wall = createPart(T.BRICK_WALL, 0, 56, 120);
    wall.width = wall.designWidth = 64;
    const obstruction = createPart(T.BRICK_WALL, 1, 152, 120);
    const { world, editor } = setup([wall, obstruction]);
    editor.selection = 0;
    assert.ok(editor.beginResize('x', false));
    editor.resizeTo(190, 120);
    assert.equal(world.part(0).x + world.part(0).width, 152);
    editor.endResize();
    assert.ok(editor.beginResize('x', true));
    const right = world.part(0).x + world.part(0).width;
    editor.resizeTo(90, 120);
    assert.equal(world.part(0).x + world.part(0).width, right);
    assert.equal(world.part(0).x, 88);
    editor.endResize(true);
    assert.equal(world.part(0).x, 56);
});
