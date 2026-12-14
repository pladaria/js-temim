import assert from 'node:assert/strict';
import test from 'node:test';
import { TemimApp, Playback } from '../src/app.mjs';
import { configuration } from '../src/configuration.mjs';
import { SpriteAnimations } from '../src/graphics/sprite-animations.mjs';
import { MotionInterpolation } from '../src/graphics/motion-interpolation.mjs';
import { RenderedSimulation } from './helpers/rendered-simulation.mjs';
import { RenderMode } from './helpers/rendered-simulation.mjs';
import { PartType, createPart } from '../src/game/parts.mjs';
import { World } from '../src/game/world.mjs';

function harness(mode, delay = configuration.completionDelaySeconds) {
    const world = new World({
        id: 1,
        parts: [createPart(PartType.BASKETBALL, 0, 425, 137)],
        gravity: 272,
        airPressure: 67,
        freeform: false,
    });
    const events = [];
    const app = Object.assign(Object.create(TemimApp.prototype), {
        options: { ...configuration, completionDelaySeconds: delay },
        world,
        simulation: new RenderedSimulation(world, { renderMode: mode }),
        completionElapsedSeconds: null,
        interpolation: new MotionInterpolation(),
        spriteAnimations: new SpriteAnimations(15),
        playback: Playback.RUNNING,
        victory: null,
        resources: { passwords: ['ROBOT'] },
        score: { designBonus: 10, runBonus: 20, award: () => 30 },
        save: { complete: (id, total) => events.push(['save', id, total]) },
        audio: {
            stopEffects: () => events.push(['stop']),
            playEffect: (id) => events.push(['sound', id]),
        },
    });
    return { app, events };
}

function reachGoal(app) {
    for (let step = 0; step < 20 && !app.simulation.completed; step++) app.advanceSimulation();
    assert.equal(app.simulation.completed, true);
}

test('victory honors the configured delay with moving physics in both rendering modes', () => {
    for (const mode of Object.values(RenderMode)) {
        const { app, events } = harness(mode);
        const delay = app.options.completionDelaySeconds;
        const steps = Math.ceil((delay * 1000) / app.playbackIntervalMs - 1e-9);
        reachGoal(app);
        if (delay === 0) {
            assert.equal(app.victory.summary, true);
            assert.deepEqual(events, [['stop'], ['save', 1, 30], ['sound', 19]]);
            continue;
        }
        assert.equal(app.completionElapsedSeconds, 0);
        assert.equal(app.victory, null);
        const ball = app.simulation.body(0);
        const winningY = ball.positionY;
        for (let step = 1; step < steps; step++) {
            app.advanceSimulation();
            assert.equal(app.victory, null);
            assert.equal(app.playback, Playback.RUNNING);
            assert.deepEqual(events, []);
        }
        assert.equal(app.simulation.completed, true, 'Victory must remain latched');
        app.advanceSimulation();
        assert.ok(ball.positionY > winningY, 'Physics must keep moving after victory');
        if (delay >= 1) assert.ok(ball.y > 152, 'The ball has left the winning area');
        assert.equal(app.victory.summary, true);
        assert.equal(app.playback, Playback.STOPPED);
        assert.deepEqual(events, [['stop'], ['save', 1, 30], ['sound', 19]]);
    }
});

test('the delay accepts fractional seconds and zero restores immediate completion', () => {
    const { app } = harness(RenderMode.SMOOTH, 0.25);
    app.options.simulationSpeed = 1.1;
    reachGoal(app);
    for (let step = 0; step < 4; step++) app.advanceSimulation();
    assert.equal(app.victory, null);
    app.advanceSimulation();
    assert.equal(app.victory.summary, true);
    const immediate = harness(RenderMode.ORIGINAL, 0).app;
    reachGoal(immediate);
    assert.equal(immediate.victory.summary, true);
});

test('stopping during the delay clears the pending completion and restores the design', () => {
    const { app, events } = harness(RenderMode.SMOOTH);
    reachGoal(app);
    app.advanceSimulation();
    assert.ok(app.completionElapsedSeconds > 0);
    app.stop();
    assert.equal(app.completionElapsedSeconds, null);
    assert.equal(app.simulation, null);
    assert.equal(app.victory, null);
    assert.equal(app.world.part(0).y, 137);
    assert.deepEqual(events, [['stop']]);
});

test('completed simulations remain frozen unless continuation is explicitly requested', () => {
    for (const mode of Object.values(RenderMode)) {
        const { app } = harness(mode);
        reachGoal(app);
        const position = app.simulation.body(0).positionY;
        const ticks = app.world.ticks;
        app.simulation.update();
        assert.equal(app.simulation.body(0).positionY, position);
        assert.equal(app.world.ticks, ticks);
        app.simulation.update({ continueAfterCompletion: true });
        assert.ok(app.simulation.body(0).positionY > position);
    }
});

test('invalid completion delays are rejected before creating the canvas', () => {
    for (const value of [-1, NaN, Infinity, '1'])
        assert.throws(
            () => new TemimApp(null, { completionDelaySeconds: value }),
            /completionDelaySeconds/,
        );
});
