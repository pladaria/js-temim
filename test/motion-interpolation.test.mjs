import assert from 'node:assert/strict';
import test from 'node:test';
import { SpriteAnimations } from '../src/graphics/sprite-animations.mjs';
import { MotionInterpolation } from '../src/graphics/motion-interpolation.mjs';
import { World } from '../src/game/world.mjs';
import { Simulation } from '../src/game/simulation.mjs';
import { Appearance, PartType as T, createPart } from '../src/game/parts.mjs';
import { UPDATES_PER_SECOND } from '../src/game/timing.mjs';
import { TemimApp, Playback, Screen } from '../src/app.mjs';
import { SaveStore } from '../src/storage.mjs';
import { configuration } from '../src/configuration.mjs';
import { SpriteRenderer } from '../src/graphics/sprites.mjs';
import { beltSegments, ropeSegments } from '../src/graphics/connections.mjs';

const machine = (parts) => new World({ freeform: true, parts, gravity: 0, airPressure: 67 });

test('rendered positions interpolate without changing physical coordinates or state', () => {
    const world = machine([createPart(T.BASKETBALL, 0, 100, 100)]);
    const interpolation = new MotionInterpolation();
    assert.equal(interpolation.view(world, 0.5), world);
    interpolation.capture(world);
    world.part(0).x = 120;
    world.part(0).y = 140;
    world.part(0).state = 1;
    const snapshot = world.snapshot();
    for (const alpha of [0, 0.25, 0.5, 0.75]) {
        const view = interpolation.view(world, alpha);
        assert.equal(view.part(0).x, 100 + 20 * alpha);
        assert.equal(view.part(0).y, 100 + 40 * alpha);
        assert.equal(view.part(0).state, 1, 'Sprite frames remain discrete');
        assert.notEqual(view.part(0), world.part(0));
    }
    assert.deepEqual(world.parts, snapshot);
    assert.equal(interpolation.view(world, 1), world);
    assert.equal(interpolation.view(world, Infinity), world);
    assert.equal(interpolation.view(world, -1).part(0).x, 100);
});

test('births, reused IDs, visibility changes, cuts and scene resets do not smear', () => {
    const world = machine([createPart(T.BASKETBALL, 0, 100, 100)]);
    const interpolation = new MotionInterpolation();
    interpolation.capture(world);
    world.parts.push(createPart(T.BULLET, 1, 200, 200));
    assert.equal(interpolation.view(world, 0).part(1).x, 200);
    world.part(0).appearance |= Appearance.HIDDEN;
    world.part(0).x = 300;
    assert.equal(interpolation.view(world, 0).part(0).x, 300);
    world.parts[0] = createPart(T.BASKETBALL, 0, 400, 400);
    assert.equal(interpolation.view(world, 0).part(0).x, 400);
    interpolation.capture(world);
    world.part(0).x = 500;
    world.part(0).width++;
    assert.equal(interpolation.view(world, 0).part(0).x, 500);
    const other = machine([createPart(T.BASKETBALL, 0, 50, 50)]);
    assert.equal(interpolation.view(other, 0.5), other);
});

test('render order and light targets refer to the same interpolated parts', () => {
    const lens = createPart(T.MAGNIFYING_GLASS, 0, 10, 10);
    const rocket = createPart(T.ROCKET, 1, 20, 20);
    const world = machine([lens, rocket]);
    world.runtimeOrder = [world.part(1), world.part(0)];
    world.part(0).focus = world.part(1);
    const interpolation = new MotionInterpolation();
    interpolation.capture(world);
    world.part(1).x = 40;
    const view = interpolation.view(world, 0.5);
    assert.equal(view.part(0).focus, view.part(1));
    assert.equal(view.orderedParts[0], view.part(1));
    assert.equal(view.part(1).x, 30);
    assert.equal(world.part(0).focus, world.part(1));
});

test('rope endpoints and unanchored belts follow their rendered objects', () => {
    const first = createPart(T.GEAR, 0, 20, 20);
    const second = createPart(T.GEAR, 1, 100, 20);
    const belt = createPart(T.BELT, 2, 0, 0);
    belt.belt = [0, 1];
    const world = machine([first, second, belt]);
    const interpolation = new MotionInterpolation();
    interpolation.capture(world);
    world.part(0).x += 40;
    const before = beltSegments(world, world.part(2));
    const view = interpolation.view(world, 0.5);
    const drawn = beltSegments(view, view.part(2));
    assert.equal(drawn[0][0].x, before[0][0].x - 20);
    assert.equal(drawn[0][1].x, before[0][1].x);

    const hook = createPart(T.EYE_HOOK, 3, 10, 10);
    const bucket = createPart(T.BUCKET, 4, 10, 90);
    const rope = createPart(T.ROPE, 5, 0, 0);
    rope.ropes[0].connection = { parts: [3, 4], slots: [0, 0] };
    hook.links[0] = 4;
    bucket.links[0] = 3;
    const ropeWorld = machine([hook, bucket, rope]);
    interpolation.capture(ropeWorld);
    ropeWorld.part(4).y += 20;
    const ropeView = interpolation.view(ropeWorld, 0.5);
    const currentEnd = ropeSegments(ropeWorld, ropeWorld.part(5))[0].end;
    const drawnEnd = ropeSegments(ropeView, ropeView.part(5))[0].end;
    assert.equal(drawnEnd.y, currentEnd.y - 10);
});

test('cached belt anchors keep the native crank attachment through animation changes', () => {
    const world = machine([createPart(T.JACK_IN_THE_BOX, 0, 100, 200)]);
    world.beltAnchors = new Map([[0, { x: 110, y: 210, width: 10 }]]);
    const interpolation = new MotionInterpolation();
    interpolation.capture(world);
    world.part(0).state = 10;
    const view = interpolation.view(world, 0.5);
    assert.deepEqual(view.beltAnchors.get(0), world.beltAnchors.get(0));
    assert.notEqual(view.beltAnchors, world.beltAnchors);
});

test('sprites accept subpixel translations only for interpolated rendering', () => {
    const calls = [];
    const context = {
        save() {},
        restore() {},
        scale() {},
        drawImage() {},
        translate: (...args) => calls.push(args),
    };
    const renderer = new SpriteRenderer(context, {
        shape: () => ({ frames: [{ width: 16, height: 16 }] }),
    });
    renderer.rasters.frame = () => ({});
    renderer.frame(0, 0, 10.25, 20.75);
    renderer.frame(0, 0, 10.25, 20.75, { pixelSnap: false });
    assert.deepEqual(calls, [
        [10, 21],
        [10.25, 20.75],
    ]);
});

test('Smooth animations migrates old preferences without changing progress or machine data', () => {
    for (const [mode, expected] of [
        ['original', false],
        ['enhanced', true],
    ]) {
        const input = JSON.stringify({
            version: 2,
            completed: [1, 4],
            currentPuzzle: 5,
            machines: { 'puzzle:1': { changes: [], added: [] } },
            preferences: { physicsMode: mode, musicOn: false },
        });
        const save = new SaveStore({ getItem: () => input });
        assert.deepEqual(save.data.preferences, { smoothAnimations: expected, musicOn: false });
        assert.deepEqual(save.data.completed, [1, 4]);
        assert.equal(save.data.currentPuzzle, 5);
        assert.deepEqual(save.data.machines, JSON.parse(input).machines);
        assert.equal(
            Object.hasOwn(JSON.parse(save.exportState()).preferences, 'physicsMode'),
            false,
        );
    }
    const save = new SaveStore({
        getItem: () =>
            JSON.stringify({
                version: 2,
                preferences: { physicsMode: 'original', smoothAnimations: true },
            }),
    });
    assert.equal(save.data.preferences.smoothAnimations, true);
});

for (const [speed, ticks] of [
    [1, 18],
    [1.1, 20],
    [1.65, 30],
]) {
    test(`One second at ${speed}x plays ${ticks} native updates with the same trajectory`, () => {
        const previousDocument = globalThis.document,
            previousRAF = globalThis.requestAnimationFrame;
        globalThis.document = { hidden: false };
        globalThis.requestAnimationFrame = () => 0;
        try {
            const positions = [];
            const world = machine([createPart(T.BASKETBALL, 0, 100, 100)]);
            const simulation = new Simulation(world);
            // One pixel per step gives fractional positions at two and three draws per tick.
            simulation.body(0).velocityX = 512;
            const interpolation = new MotionInterpolation();
            const app = Object.assign(Object.create(TemimApp.prototype), {
                options: { ...configuration, simulationSpeed: speed },
                save: { data: { preferences: {} } },
                world,
                simulation,
                interpolation,
                screen: Screen.MACHINE,
                spriteAnimations: new SpriteAnimations(15),
                playback: Playback.RUNNING,
                lastFrame: 0,
                accumulator: 0,
                completionElapsedSeconds: null,
                audio: { stopLoopEffects() {} },
                updateButtonRepeat() {},
                draw() {
                    const view = interpolation.view(
                        world,
                        this.accumulator / this.playbackIntervalMs,
                    );
                    positions.push(view.part(0).x);
                },
            });
            for (let frame = 1; frame <= 60; frame++) app.frame((frame * 1000) / 60);
            assert.equal(world.ticks, ticks);
            assert.ok(new Set(positions).size > 40, 'Rendering must move between physics updates');
            assert.ok(positions.some((x) => !Number.isInteger(x)));
            const reference = new Simulation(machine([createPart(T.BASKETBALL, 0, 100, 100)]));
            reference.body(0).velocityX = 512;
            for (let tick = 0; tick < ticks; tick++) reference.update();
            assert.deepEqual(world.parts, reference.world.parts);
            const before = world.snapshot();
            app.setSmoothAnimations = TemimApp.prototype.setSmoothAnimations;
            app.save.write = () => true;
            app.setSmoothAnimations(false);
            assert.equal(app.simulation, simulation);
            assert.deepEqual(world.parts, before);
            assert.equal(simulation.updatesPerSecond, UPDATES_PER_SECOND);
        } finally {
            if (previousDocument === undefined) delete globalThis.document;
            else globalThis.document = previousDocument;
            if (previousRAF === undefined) delete globalThis.requestAnimationFrame;
            else globalThis.requestAnimationFrame = previousRAF;
        }
    });
}

test('invalid playback speeds are rejected before creating the canvas', () => {
    for (const simulationSpeed of [0, -1, NaN, Infinity, 11, '1'])
        assert.throws(() => new TemimApp(null, { simulationSpeed }), /simulationSpeed/);
});

test('manual stepping displays the completed native update immediately while paused', () => {
    const world = machine([createPart(T.BASKETBALL, 0, 100, 100)]);
    const simulation = new Simulation(world);
    simulation.body(0).velocityX = 1024;
    const interpolation = new MotionInterpolation();
    const app = Object.assign(Object.create(TemimApp.prototype), {
        world,
        simulation,
        interpolation,
        screen: Screen.MACHINE,
        spriteAnimations: new SpriteAnimations(15),
        playback: Playback.PAUSED,
        accumulator: 0,
        victory: null,
        beginSimulation: () => true,
    });
    app.command('step');
    assert.equal(world.ticks, 1);
    assert.equal(world.part(0).x, 102);
    assert.equal(interpolation.view(world, 0).part(0).x, 102);
    assert.equal(app.playback, Playback.PAUSED);
});
