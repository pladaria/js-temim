import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import { EnhancedSimulation } from '../src/game/enhanced-simulation.mjs';
import { Simulation } from '../src/game/simulation.mjs';
import { PhysicsMode, resolvePhysicsMode } from '../src/game/physics-mode.mjs';
import { Appearance, PartType as T, createPart } from '../src/game/parts.mjs';
import { World } from '../src/game/world.mjs';
import { Resources } from '../src/resources.mjs';
import { SpriteRenderer } from '../src/graphics/sprites.mjs';

const machine = (parts) => ({ freeform: true, parts, gravity: 272, airPressure: 67 });
const resources = new Resources(new URL('../win31/', import.meta.url), async (url) => ({
    ok: true,
    arrayBuffer: async () => new Uint8Array(await readFile(url)).buffer,
}));
await resources.load();
const frameSize = (type, state) => {
    const frame = resources.shape(type).frames[state];
    return frame ? [frame.width, frame.height] : null;
};

test('an unconfigured simulation retains original physics and rejects invalid modes', () => {
    for (const value of [undefined, null, '', 'unknown', 'original'])
        assert.equal(resolvePhysicsMode(value), PhysicsMode.ORIGINAL);
    assert.equal(resolvePhysicsMode('enhanced'), PhysicsMode.ENHANCED);
    const simulation = new EnhancedSimulation(new World(machine([])));
    assert.equal(simulation.mode, PhysicsMode.ORIGINAL);
    assert.equal(simulation.updatesPerSecond, 1000 / 55);
});

test('original mode matches the legacy path for every shipped puzzle', () => {
    for (const puzzle of resources.puzzles) {
        const original = new Simulation(new World(puzzle), { frameSize });
        const selectable = new EnhancedSimulation(new World(puzzle), { frameSize });
        for (let tick = 0; tick < 60; tick++) {
            original.update();
            selectable.update();
            assert.equal(selectable.completed, original.completed, `Puzzle ${puzzle.id}`);
        }
        assert.deepEqual(selectable.world.parts, original.world.parts, `Puzzle ${puzzle.id}`);
        assert.equal(selectable.world.ticks, original.world.ticks);
    }
});

test('60 Hz integrates motion on every step while the original clock advances at 55 ms', () => {
    const simulation = new EnhancedSimulation(
        new World(machine([createPart(T.BOWLING_BALL, 0, 0, 0)])),
        { physicsMode: PhysicsMode.ENHANCED },
    );
    assert.equal(simulation.updatesPerSecond, 60);
    let previous = 0;
    for (let step = 0; step < 60; step++) {
        simulation.update();
        assert.ok(
            simulation.body(0).positionY > previous,
            'Physics must advance between logic ticks',
        );
        previous = simulation.body(0).positionY;
    }
    assert.equal(simulation.physicsSteps, 60);
    assert.equal(simulation.world.ticks, 18);
});

test('projectiles retain their real-time speed rather than becoming 3.3 times faster', () => {
    const make = (mode) => {
        const result = new EnhancedSimulation(new World(machine([createPart(T.BULLET, 0, 0, 0)])), {
            physicsMode: mode,
        });
        result.body(0).velocityX = 12288;
        return result;
    };
    const original = make(PhysicsMode.ORIGINAL);
    const enhanced = make(PhysicsMode.ENHANCED);
    // 3.3 seconds is exactly 60 original steps or 198 enhanced steps.
    for (let step = 0; step < 60; step++) original.update();
    for (let step = 0; step < 198; step++) enhanced.update();
    assert.equal(original.body(0).x, 1440);
    assert.ok(Math.abs(enhanced.body(0).x - 1440) <= 1);
    assert.equal(enhanced.world.ticks, original.world.ticks);
});

test('gravity preserves fall duration and velocity units across different integration rates', () => {
    const make = (mode) =>
        new EnhancedSimulation(new World(machine([createPart(T.BOWLING_BALL, 0, 0, 0)])), {
            physicsMode: mode,
        });
    const original = make(PhysicsMode.ORIGINAL);
    const enhanced = make(PhysicsMode.ENHANCED);
    for (let step = 0; step < 60; step++) original.update();
    for (let step = 0; step < 198; step++) enhanced.update();
    assert.ok(Math.abs(enhanced.body(0).y - original.body(0).y) < 20);
    assert.equal(enhanced.body(0).velocityY, original.body(0).velocityY);
});

test('explosion animation and goal confirmation retain original wall-clock durations', () => {
    const stick = createPart(T.DYNAMITE, 0, 200, 200);
    stick.group = 'fixed';
    const simulation = new EnhancedSimulation(new World(machine([stick])), {
        physicsMode: PhysicsMode.ENHANCED,
    });
    simulation.body(0).part.secondaryState = 1;
    for (let step = 0; step < 19; step++) simulation.update();
    assert.equal(simulation.body(0).part.appearance & Appearance.HIDDEN, 0);
    simulation.update();
    assert.ok(simulation.body(0).part.appearance & Appearance.HIDDEN);
    assert.equal(simulation.world.ticks, 6);
    const motor = createPart(T.MOUSE_MOTOR, 0, 0, 0);
    motor.group = 'fixed';
    const goal = new EnhancedSimulation(
        new World({ ...machine([motor]), id: 6, freeform: false }),
        { physicsMode: PhysicsMode.ENHANCED },
    );
    goal.body(0).part.secondaryState = 1;
    for (let step = 0; step < 16; step++) goal.update();
    assert.equal(goal.completed, false);
    goal.update();
    assert.equal(goal.completed, true);
    assert.equal(goal.world.ticks, 5);
});

test('switching modes preserves the current machine and stopping restores the design', () => {
    const simulation = new EnhancedSimulation(
        new World(machine([createPart(T.BOWLING_BALL, 0, 0, 0)])),
        { physicsMode: PhysicsMode.ENHANCED },
    );
    const design = structuredClone(simulation.design);
    for (let step = 0; step < 15; step++) simulation.update();
    const parts = simulation.world.snapshot();
    const velocity = simulation.body(0).velocityY;
    simulation.setMode(PhysicsMode.ORIGINAL);
    assert.deepEqual(simulation.world.parts, parts);
    assert.equal(simulation.body(0).velocityY, velocity);
    assert.equal(simulation.updatesPerSecond, 1000 / 55);
    simulation.update();
    simulation.setMode(PhysicsMode.ENHANCED);
    simulation.update();
    simulation.stop();
    assert.deepEqual(simulation.world.parts, design);
    assert.equal(simulation.world.ticks, 0);
});

test('experimental physics runs all 160 supplied machines with finite state and valid sprites', () => {
    const sprites = new SpriteRenderer(null, resources);
    for (const puzzle of resources.puzzles) {
        const simulation = new EnhancedSimulation(new World(puzzle), {
            physicsMode: PhysicsMode.ENHANCED,
            frameSize,
        });
        for (let step = 0; step < 180 && !simulation.completed; step++) simulation.update();
        for (const body of simulation.targets) {
            for (const value of [
                body.x,
                body.y,
                body.positionX,
                body.positionY,
                body.velocityX,
                body.velocityY,
            ])
                assert.ok(Number.isFinite(value), `Puzzle ${puzzle.id}, part ${body.part.id}`);
            if (
                !(body.part.appearance & Appearance.HIDDEN) &&
                body.part.width > 0 &&
                body.part.height > 0
            ) {
                const commands = [];
                sprites.commands(body.part, 0, commands);
                assert.ok(commands.length, `Puzzle ${puzzle.id}, type ${body.part.type}`);
                for (const command of commands)
                    if (!command.kind)
                        assert.ok(resources.shape(command.type).frames[command.frame]);
            }
        }
    }
});
