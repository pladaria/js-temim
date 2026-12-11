import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import { Resources } from '../src/resources.mjs';
import { Editor } from '../src/game/editor.mjs';
import { EnhancedSimulation } from '../src/game/enhanced-simulation.mjs';
import { PhysicsMode } from '../src/game/physics-mode.mjs';
import { PartType as T, createPart, partDefinition } from '../src/game/parts.mjs';
import { rollOnSurface } from '../src/game/response.mjs';
import { World } from '../src/game/world.mjs';

const resources = new Resources(new URL('../win31/', import.meta.url), async (url) => ({
    ok: true,
    arrayBuffer: async () => new Uint8Array(await readFile(url)).buffer,
}));
await resources.load();
const frameSize = (type, state) => {
    const frame = resources.shape(type).frames[state];
    return frame ? [frame.width, frame.height] : null;
};

function cutLevelNine(mode) {
    const world = new World(resources.puzzle(9));
    assert.ok(new Editor(world).place(14, 209, 154));
    const simulation = new EnhancedSimulation(world, { physicsMode: mode, frameSize });
    for (const id of [7, 14]) {
        const scissors = simulation.body(id);
        scissors.part.secondaryState = 1;
        scissors.behavior.update(simulation, scissors);
    }
    assert.equal(simulation.ropes.lines.length, 4);
    return simulation;
}

test('bucket friction preserves the original flat-surface decrement', () => {
    assert.equal(partDefinition(T.BUCKET).friction, 48);
    assert.equal(partDefinition(T.BRICK_WALL).friction, 24);
    const simulation = cutLevelNine(PhysicsMode.ORIGINAL);
    const bucket = simulation.body(9);
    bucket.contact = { target: simulation.body(0), angle: 0 };
    bucket.contactLeft = bucket.contactRight = true;
    bucket.velocityX = 1536;
    bucket.velocityY = 0;
    // 1090:033f: floor(271 * max(48, 24) / 256) + 32 = 82 fixed-point units.
    rollOnSurface(bucket);
    assert.equal(bucket.velocityX, 1454);
    for (let tick = 1; tick < 19; tick++) rollOnSurface(bucket);
    assert.equal(bucket.velocityX, 0);
});

test('the rope recheck retains floor support without inventing a sideways bucket impulse', () => {
    for (const mode of Object.values(PhysicsMode)) {
        const simulation = cutLevelNine(mode);
        const bucket = simulation.body(9);
        let supported = false;
        for (let step = 0; step < simulation.updatesPerSecond * 2; step++) {
            simulation.update({ continueAfterCompletion: true });
            assert.equal(bucket.x, 225, mode);
            assert.equal(bucket.velocityX, 0, mode);
            if (bucket.contact?.target === simulation.body(0)) {
                supported = true;
                assert.equal(bucket.contactLeft, true, mode);
                assert.equal(bucket.contactRight, true, mode);
            }
        }
        assert.ok(supported, mode);
        assert.equal(bucket.rolling, true, mode);
    }
});

test('all three buckets land and stay on level-9 bricks after both ropes are cut', () => {
    for (const mode of Object.values(PhysicsMode)) {
        const simulation = cutLevelNine(mode);
        const steps = Math.round(simulation.updatesPerSecond * 4.95);
        for (let step = 0; step < steps; step++)
            simulation.update({ continueAfterCompletion: true });
        assert.equal(simulation.completed, true, mode);
        assert.deepEqual(
            [9, 10, 11].map((id) => {
                const body = simulation.body(id);
                return [body.x, body.y, body.velocityX, body.velocityY];
            }),
            [
                [225, 248, 0, 0],
                [420, 248, 0, 0],
                [315, 248, 0, 0],
            ],
            mode,
        );
    }
});

// A real support must also be allowed to disappear if a taut rope lifts its endpoint.
test('a rope that moves the bucket away from the floor clears the old support', () => {
    const floor = createPart(T.BRICK_WALL, 0, 0, 300);
    floor.group = 'fixed';
    floor.width = floor.designWidth = 640;
    const bucket = createPart(T.BUCKET, 1, 100, 252);
    bucket.group = 'moving';
    const hook = createPart(T.EYE_HOOK, 2, 111, 100);
    hook.group = 'fixed';
    const rope = createPart(T.ROPE, 3, 0, 0);
    rope.group = 'fixed';
    rope.ropes[0].connection = { parts: [1, 2], slots: [0, 0] };
    bucket.links[0] = 2;
    hook.links[0] = 1;
    for (const mode of Object.values(PhysicsMode)) {
        const simulation = new EnhancedSimulation(
            new World({
                freeform: true,
                parts: structuredClone([floor, bucket, hook, rope]),
                gravity: 272,
                airPressure: 67,
            }),
            { physicsMode: mode, frameSize },
        );
        const body = simulation.body(1);
        body.contact = { target: simulation.body(0), angle: 0, borderIndex: 0 };
        body.contactLeft = body.contactRight = body.rolling = true;
        body.part.flags |= 3;
        simulation.ropes.line(body).lengths[0] = 32;
        simulation.constrainRope(body);
        assert.ok(body.y < 252, mode);
        assert.equal(body.contact, null, mode);
        assert.equal(body.rolling, false, mode);
        assert.equal(body.part.flags & 7, 0, mode);
    }
});
