import assert from 'node:assert/strict';
import test from 'node:test';
import { TemimApp, Screen, Playback } from '../src/app.mjs';
import { World } from '../src/game/world.mjs';
import { SpriteRenderer } from '../src/graphics/sprites.mjs';
import { Editor } from '../src/game/editor.mjs';
import { Appearance, PartType as T, createPart } from '../src/game/parts.mjs';
import { resetDesignPart } from '../src/game/design.mjs';
import { connectionTargets, nearestConnectionTarget } from '../src/input/connection-targets.mjs';

function setup(type = T.BASEBALL) {
    const item = createPart(type, 0, -1, -1);
    item.group = 'inventory';
    const world = new World({
        id: 1,
        parts: [
            item,
            createPart(T.BRICK_WALL, 1, 200, 150),
            createPart(T.BALLOON, 2, 80, 80),
            createPart(T.EYE_HOOK, 3, 300, 240),
        ],
        gravity: 272,
        airPressure: 67,
    });
    for (const part of world.parts) resetDesignPart(part);
    const editor = new Editor(world);
    const captures = [],
        saved = [];
    const app = Object.assign(Object.create(TemimApp.prototype), {
        world,
        editor,
        screen: Screen.MACHINE,
        playback: Playback.STOPPED,
        options: { width: 640, height: 440 },
        camera: { x: -8, y: -8 },
        pointer: { x: 0, y: 0, inside: true },
        pendingPart: null,
        placementDrag: null,
        dialog: null,
        simulation: null,
        audio: { unlock() {} },
        canvas: {
            focus() {},
            setPointerCapture: (id) => captures.push(id),
            getBoundingClientRect: () => ({ left: 100, top: 50, width: 1280, height: 880 }),
        },
        ui: { hit: (x, y) => (x >= 576 && y >= 100 && y <= 144 ? { action: 'part:0' } : null) },
        sprites: {
            attachmentOrigin: (part) => part,
            hit: (w, x, y) =>
                w.visibleParts.find(
                    (p) => x > p.x && x < p.x + p.width && y > p.y && y < p.y + p.height,
                ) ?? null,
        },
        save: { saveMachine: (_key, parts) => saved.push(structuredClone(parts)) },
    });
    return { app, world, editor, saved, captures };
}

function event(type, x, y, pointerType = 'mouse', pointerId = 1) {
    return {
        type,
        clientX: 100 + x * 2,
        clientY: 50 + y * 2,
        pointerType,
        pointerId,
        button: 0,
        preventDefault() {},
    };
}

test('mouse, pen and touch drawer drags commit once on release and support undo', () => {
    for (const pointerType of ['mouse', 'pen', 'touch']) {
        const { app, world, editor, saved, captures } = setup();
        const before = world.snapshot();
        app.pointerDown(event('pointerdown', 600, 120, pointerType));
        assert.deepEqual(captures, [1]);
        app.pointerMove(event('pointermove', 360, 80, pointerType));
        const preview = app.pendingPlacement();
        assert.ok(preview.valid);
        assert.deepEqual(world.parts, before, 'Preview must not change the design or inventory');
        assert.equal(editor.history.length, 0);
        app.pointerUp(event('pointerup', 360, 80, pointerType));
        assert.equal(world.part(0).group, 'placed');
        assert.deepEqual([world.part(0).x, world.part(0).y], [preview.part.x, preview.part.y]);
        assert.equal(app.pendingPart, null);
        assert.equal(app.placementDrag, null);
        assert.equal(editor.history.length, 1);
        assert.equal(saved.length, 1);
        app.pointerUp(event('lostpointercapture', 360, 80, pointerType));
        assert.equal(saved.length, 1);
        assert.ok(editor.undo());
        assert.deepEqual(world.parts, before);
        assert.ok(editor.redo());
        assert.equal(world.part(0).group, 'placed');
    }
});

test('a tap with small jitter retains the original click-to-place workflow', () => {
    const { app, world, editor } = setup();
    app.pointerDown(event('pointerdown', 600, 120, 'touch'));
    app.pointerUp(event('pointerup', 601, 120, 'touch'));
    assert.equal(app.placementDrag, null);
    assert.deepEqual(app.pendingPart, { id: 0 });
    assert.equal(editor.history.length, 0);
    app.pointerDown(event('pointerdown', 360, 80, 'touch'));
    app.pointerUp(event('pointerup', 360, 80, 'touch'));
    assert.equal(world.part(0).group, 'placed');
    assert.deepEqual([world.part(0).x, world.part(0).y], [352, 72]);
});

test('blocked, outside and cancelled drops return the item without saving or undo entries', () => {
    for (const [type, x, y] of [
        ['pointerup', 216, 160],
        ['pointerup', -20, 200],
        ['pointerup', 600, 210],
        ['pointercancel', 360, 80],
        ['lostpointercapture', 360, 80],
        ['blur', 360, 80],
    ]) {
        const { app, world, editor, saved } = setup();
        const before = world.snapshot();
        app.pointerDown(event('pointerdown', 600, 120, 'touch'));
        app.pointerMove(event('pointermove', x, y, 'touch'));
        app.pointerUp(type === 'blur' ? undefined : event(type, x, y, 'touch'));
        assert.deepEqual(world.parts, before, `${type} at ${x}, ${y}`);
        assert.equal(editor.history.length, 0);
        assert.equal(app.pendingPart, null);
        assert.equal(app.placementDrag, null);
        assert.equal(saved.length, 0);
    }
});

test('a second finger cannot move or release the active drawer drag', () => {
    const { app, world } = setup();
    app.pointerDown(event('pointerdown', 600, 120, 'touch'));
    app.pointerDown(event('pointerdown', 360, 80, 'touch', 2));
    app.pointerMove(event('pointermove', 360, 80, 'touch', 2));
    app.pointerUp(event('pointerup', 360, 80, 'touch', 2));
    assert.equal(app.placementDrag.pointerId, 1);
    assert.equal(app.placementDrag.moved, false);
    assert.equal(world.part(0).group, 'inventory');
    app.pointerUp(event('pointerup', 360, 80, 'touch'));
    assert.equal(world.part(0).group, 'placed', 'Final release coordinates must be used');
});

test('dragging a rope onto a highlighted anchor attaches its first end; taps finish it', () => {
    const { app, world, editor, saved } = setup(T.ROPE);
    app.pointerDown(event('pointerdown', 600, 120, 'touch'));
    const target = app.connectionTargets().find((t) => t.part.id === 2);
    assert.ok(target);
    // The marker is also a hit target just outside the original balloon bounds.
    const x = target.x - app.camera.x,
        y = target.y - app.camera.y + 3;
    app.pointerMove(event('pointermove', x, y, 'touch'));
    assert.equal(app.connectionTarget().part.id, 2);
    app.pointerUp(event('pointerup', x, y, 'touch'));
    assert.equal(editor.connection.first.id, 2);
    assert.equal(app.placementDrag, null);
    assert.equal(saved.length, 0, 'An unfinished rope must not be persisted');
    const end = app.connectionTargets().find((t) => t.part.id === 3);
    app.pointerDown(event('pointerdown', end.x - app.camera.x, end.y - app.camera.y, 'touch'));
    app.pointerUp(event('pointerup', end.x - app.camera.x, end.y - app.camera.y, 'touch'));
    assert.equal(editor.connection, null);
    assert.deepEqual(world.part(0).ropes[0].connection.parts, [2, 3]);
    assert.equal(editor.history.length, 1);
    assert.equal(saved.length, 1);
    editor.undo();
    assert.equal(world.part(0).group, 'inventory');
});

test('an invalid or interrupted rope drop restores its inventory and connection history', () => {
    for (const type of ['pointerup', 'pointercancel']) {
        const { app, world, editor, saved } = setup(T.ROPE);
        const before = world.snapshot();
        app.pointerDown(event('pointerdown', 600, 120));
        app.pointerMove(event('pointermove', 360, 80));
        app.pointerUp(event(type, 360, 80));
        assert.deepEqual(world.parts, before);
        assert.equal(editor.connection, null);
        assert.equal(editor.history.length, 0);
        assert.equal(saved.length, 0);
    }
});

test('connection markers respect occupied endpoints, initial pulleys and both slots', () => {
    const { app, world, editor } = setup(T.ROPE);
    const pulley = createPart(T.PULLEY, 4, 240, 160);
    const teeter = createPart(T.TEETER_TOTTER, 5, 400, 200);
    world.parts.push(pulley, teeter);
    resetDesignPart(pulley);
    resetDesignPart(teeter);
    editor.beginConnection(0);
    let targets = connectionTargets(editor.connection);
    assert.equal(
        targets.some((t) => t.part === pulley),
        false,
    );
    assert.deepEqual(
        targets.filter((t) => t.part === teeter).map((t) => t.slot),
        [0, 1],
    );
    teeter.ropes[0].connection = { parts: [5, 3], slots: [0, 0] };
    world.part(3).appearance |= Appearance.HIDDEN;
    targets = connectionTargets(editor.connection);
    assert.deepEqual(
        targets.filter((t) => t.part === teeter).map((t) => t.slot),
        [1],
    );
    assert.equal(
        targets.some((t) => t.part.id === 3),
        false,
    );
    const anchor = targets.find((t) => t.part.id === 2);
    assert.equal(nearestConnectionTarget(targets, anchor.x + 3, anchor.y + 2), anchor);
    assert.equal(nearestConnectionTarget(targets, -100, -100), null);
    editor.connection.attach(world.part(2), anchor.attachX);
    targets = connectionTargets(editor.connection);
    assert.equal(
        targets.some((t) => t.part.id === 2),
        false,
    );
    assert.equal(
        targets.some((t) => t.part === pulley),
        true,
    );
});

test('belt markers respect the original shaft availability and maximum span', () => {
    const { app, world, editor } = setup(T.BELT);
    const motor = createPart(T.MOUSE_MOTOR, 4, 80, 80);
    const gear = createPart(T.GEAR, 5, 160, 80);
    const far = createPart(T.GEAR, 6, 300, 80);
    world.parts.push(motor, gear, far);
    for (const part of [motor, gear, far]) resetDesignPart(part);
    editor.beginConnection(0);
    const first = app.connectionTargets().find((t) => t.part === motor);
    assert.ok(first);
    assert.equal(first.x, motor.x + motor.beltPosition[0] + motor.beltWidth / 2);
    editor.connection.attach(motor, first.attachX);
    const targets = app.connectionTargets();
    assert.equal(
        targets.some((t) => t.part === gear),
        true,
    );
    assert.equal(
        targets.some((t) => t.part === far),
        false,
    );
});

function connected(kind) {
    const state = setup(kind);
    const { app, world, editor } = state;
    app.sprites.selectionBounds = SpriteRenderer.prototype.selectionBounds;
    const parts =
        kind === T.ROPE
            ? [
                  createPart(T.PULLEY, 4, 170, 140),
                  createPart(T.PULLEY, 5, 270, 140),
                  createPart(T.TEETER_TOTTER, 6, 370, 140),
              ]
            : [
                  createPart(T.GEAR, 4, 120, 60),
                  createPart(T.GEAR, 5, 220, 60),
                  createPart(T.GEAR, 6, 180, 110),
                  createPart(T.GEAR, 7, 440, 60),
              ];
    for (const part of parts) {
        resetDesignPart(part);
        world.parts.push(part);
    }
    editor.beginConnection(0);
    for (const id of kind === T.ROPE ? [2, 4, 5, 3] : [4, 5])
        assert.ok(editor.connection.attach(world.part(id), world.part(id).x));
    function start(end, pointer = 'mouse') {
        const box = app.sprites.selectionBounds(world, world.part(0), end);
        const x = box.x + box.width / 2 - app.camera.x;
        const y = box.y + box.height / 2 - app.camera.y;
        const before = world.snapshot();
        assert.equal(app.connectionEndpoint(x + app.camera.x, y + app.camera.y).end, end);
        assert.deepEqual(world.parts, before, 'Hovering must not reverse the connection');
        app.pointerDown(event('pointerdown', x, y, pointer));
        return { x, y };
    }
    return { ...state, start };
}

test('dragging either rope end retains both pulleys and the selected teeter slot', () => {
    for (const end of [0, 1]) {
        const { app, editor, world, start, saved } = connected(T.ROPE);
        const before = world.snapshot();
        start(end, 'touch');
        assert.equal(editor.connection.first.id, end === 0 ? 3 : 2);
        const target = app.connectionTargets().find((t) => t.part.id === 6 && t.slot === 1);
        const x = target.x - app.camera.x,
            y = target.y - app.camera.y;
        app.pointerMove(event('pointermove', x, y, 'touch'));
        editor.connection.preview(target);
        app.pointerUp(event('pointerup', x, y, 'touch', 2));
        assert.ok(editor.connection, 'A second finger cannot drop the rope');
        app.pointerUp(event('pointerup', x, y, 'touch'));
        assert.equal(editor.connection, null);
        const line = world.part(0).ropes[0].connection;
        assert.deepEqual(line.parts, end === 0 ? [6, 3] : [2, 6]);
        assert.deepEqual(line.slots, end === 0 ? [1, 0] : [0, 1]);
        assert.equal(world.part(6).ropes[1].connection, line);
        assert.deepEqual(world.part(4).links, [5, line.parts[0]]);
        assert.deepEqual(world.part(5).links, [line.parts[1], 4]);
        assert.equal(world.part(end === 0 ? 2 : 3).ropes[0].connection, null);
        assert.equal(saved.length, 1);
        assert.equal(editor.history.length, 2);
        editor.undo();
        assert.deepEqual(world.parts, before);
        editor.redo();
        assert.deepEqual(world.parts, saved[0]);
    }
});

test('either belt end can move to a free shaft by dragging or by clicking twice', () => {
    for (const end of [0, 1]) {
        for (const click of [false, true]) {
            const { app, world, start, saved } = connected(T.BELT);
            const origin = start(end);
            if (click) app.pointerUp(event('pointerup', origin.x, origin.y));
            const target = app.connectionTargets().find((t) => t.part.id === 6);
            const x = target.x - app.camera.x,
                y = target.y - app.camera.y;
            if (click) app.pointerDown(event('pointerdown', x, y));
            app.pointerUp(event('pointerup', x, y));
            const ends = end === 0 ? [6, 5] : [4, 6];
            for (const id of [0, ...ends]) assert.deepEqual(world.part(id).belt, ends);
            assert.equal(world.part(4 + end).belt, null);
            assert.equal(saved.length, 1);
        }
    }
});

test('an invalid or interrupted endpoint drag restores the entire design and redo stack', () => {
    for (const kind of [T.ROPE, T.BELT]) {
        for (const action of ['pointercancel', 'lostpointercapture', 'pointerup', 'blur']) {
            const { app, editor, world, start, saved } = connected(kind);
            editor.checkpoint();
            editor.undo();
            const before = world.snapshot();
            start(0);
            app.pointerMove(event('pointermove', 465, 85));
            app.pointerUp(action === 'blur' ? undefined : event(action, 465, 85));
            assert.equal(app.placementDrag, null);
            assert.equal(editor.connection, null);
            assert.equal(editor.history.length, 1);
            assert.equal(editor.future.length, 1);
            assert.deepEqual(world.parts, before);
            assert.equal(saved.length, 0);
        }
    }
});
