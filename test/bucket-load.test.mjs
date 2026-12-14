import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import { Resources } from '../src/resources.mjs';
import { World } from '../src/game/world.mjs';
import { RenderedSimulation } from './helpers/rendered-simulation.mjs';
import { PartType as T, partDefinition } from '../src/game/parts.mjs';
import { collectBucketContents } from '../src/game/behaviors/containers.mjs';
import { detectContacts } from '../src/game/collisions.mjs';
import { decodeMachineDelta } from '../src/io/machine-delta.mjs';
import puzzle29Design from './fixtures/puzzle-29-design.json' with { type: 'json' };
import puzzle29SolvedDesign from './fixtures/puzzle-29-solved-design.json' with { type: 'json' };

const resources = await new Resources(new URL('../win31/', import.meta.url), async (url) => ({
    ok: true,
    arrayBuffer: async () => new Uint8Array(await readFile(url)).buffer,
})).load();
const frameSize = (type, state) => {
    const frame = resources.shape(type).frames[state];
    return frame ? [frame.width, frame.height] : null;
};
function puzzle29(mode, design = puzzle29Design) {
    const world = new World(resources.puzzle(29));
    world.restore(decodeMachineDelta(design, world.parts));
    return new RenderedSimulation(world, { renderMode: mode, frameSize });
}

test('a loaded puzzle-29 bucket descends and lifts its counterweight in both rendering modes', () => {
    for (const mode of ['original', 'smooth']) {
        const simulation = puzzle29(mode);
        const bucket = simulation.body(32),
            counterweight = simulation.body(33);
        const metalBall = simulation.body(34),
            tennisBall = simulation.body(35);
        const totalLength = simulation.ropes.line(bucket).lengths.reduce((a, b) => a + b);
        let loadedAt = null;
        let interiorContact = false;
        for (let step = 0; step < simulation.updatesPerSecond * 12; step++) {
            simulation.update({ continueAfterCompletion: true });
            if (!bucket.contents?.includes(metalBall)) continue;
            loadedAt ??= { bucketY: bucket.y, counterY: counterweight.y };
            interiorContact ||= metalBall.contact?.target === bucket;
            assert.notEqual(bucket.contact?.target, metalBall, mode);
            assert.notEqual(counterweight.contact?.target, tennisBall, mode);
        }
        assert.ok(loadedAt, `The cannonball must enter the bucket in ${mode}`);
        assert.ok(bucket.y - loadedAt.bucketY > 40, mode);
        assert.ok(loadedAt.counterY - counterweight.y > 40, mode);
        assert.equal(bucket.y, 264, mode);
        if (mode === 'original') assert.equal(counterweight.y, 212);
        // A sideways landing changes the diagonal span and the counterweight height.
        // Check the actual taut geometry rather than assuming both anchors stayed vertical.
        const line = simulation.ropes.line(bucket);
        assert.equal(simulation.ropes.distance(line, 0).length, line.lengths[0], mode);
        assert.equal(simulation.ropes.distance(line, 1).length, line.lengths[1], mode);
        assert.equal(
            bucket.mass,
            partDefinition(T.BUCKET).mass + partDefinition(T.CANNONBALL).mass,
        );
        assert.equal(
            counterweight.mass,
            partDefinition(T.BUCKET).mass + partDefinition(T.TENNIS_BALL).mass,
        );
        assert.ok(
            interiorContact,
            `The load must still collide with the bucket interior in ${mode}`,
        );
        assert.equal(
            simulation.ropes.line(bucket).lengths.reduce((a, b) => a + b),
            totalLength,
        );
    }
});

test('bucket load exclusion is directional and expires when the collected load leaves', () => {
    const simulation = puzzle29('original');
    const bucket = simulation.body(33),
        ball = simulation.body(35);
    simulation.setPosition(bucket, 468, 264);
    bucket.previousX = 468;
    bucket.previousY = 264;
    simulation.setPosition(ball, 476, 288);
    ball.previousX = 476;
    ball.previousY = 288;
    assert.deepEqual(collectBucketContents(simulation, bucket), [ball]);
    simulation.setPosition(bucket, 468, 263);
    bucket.contact = null;
    detectContacts(bucket, [bucket, ball]);
    assert.equal(bucket.y, 263, 'The bucket can lift without colliding with its own tennis ball');
    assert.equal(bucket.contact, null);
    // The same sweep must still hit an unowned ball; this is not a blanket collision mask.
    bucket.contents = [];
    simulation.setPosition(bucket, 468, 263);
    detectContacts(bucket, [bucket, ball]);
    assert.equal(bucket.y, 264);
    assert.equal(bucket.contact?.target, ball);
    bucket.contents = [ball];
    simulation.setPosition(ball, 476, 290);
    ball.previousX = 476;
    ball.previousY = 288;
    ball.contact = null;
    detectContacts(ball, [bucket, ball]);
    assert.equal(ball.contact?.target, bucket, 'The reverse collision remains active');
    simulation.setPosition(ball, 100, 100);
    ball.previousX = 100;
    ball.previousY = 100;
    ball.contact = null;
    collectBucketContents(simulation, bucket);
    assert.deepEqual(
        bucket.contents,
        [],
        'Containment is refreshed on each native collection pass',
    );
});

test('light counterweights settle within one pixel of the native equilibrium', () => {
    const positions = [];
    for (const mode of ['original', 'smooth']) {
        const simulation = puzzle29(mode, puzzle29SolvedDesign);
        const left = simulation.body(30),
            right = simulation.body(31);
        const line = simulation.ropes.line(left);
        const totalLength = line.lengths[0] + line.lengths[1];
        const design = structuredClone(simulation.design);
        for (let step = 0; step < simulation.updatesPerSecond * 4; step++)
            simulation.update({ continueAfterCompletion: true });
        assert.equal(left.mass, 105, mode);
        assert.equal(right.mass, 105, mode);
        assert.deepEqual(
            left.contents.map((body) => body.part.id),
            [37],
            mode,
        );
        assert.deepEqual(
            right.contents.map((body) => body.part.id),
            [36],
            mode,
        );
        const settled = [left.y, right.y];
        for (let step = 0; step < simulation.updatesPerSecond; step++) {
            simulation.update({ continueAfterCompletion: true });
            assert.deepEqual([left.y, right.y], settled, mode);
            assert.equal(line.lengths[0] + line.lengths[1], totalLength, mode);
        }
        positions.push(settled);
        simulation.stop();
        assert.deepEqual(simulation.world.parts, design, 'Stopping must restore the design');
    }
    assert.deepEqual(positions[0], [215, 221]);
    assert.ok(positions[1].every((y, index) => Math.abs(y - positions[0][index]) <= 1));
});

test('a suspended metal load retains native acceleration at common times', () => {
    const simulations = ['original', 'smooth'].map((mode) => {
        const world = new World(resources.puzzle(29));
        world.restore(decodeMachineDelta(puzzle29SolvedDesign, world.parts));
        // Start the cannonball inside the suspended bucket, before any ramp impacts.
        for (const [id, y] of [
            [32, 212],
            [33, 264],
            [34, 212],
            [35, 288],
        ])
            world.part(id).y = y;
        world.part(34).x = 362;
        return new RenderedSimulation(world, { renderMode: mode, frameSize });
    });
    const [original, interpolated] = simulations;
    // 1090:01b0 / 0240: +271 velocity units per native tick, then position += velocity.
    // 1080:1464 collects both loads before moving the buckets; 10a8:3cc1 lifts the
    // lighter bucket, so the heavy bucket must retain this acceleration throughout.
    const nativeSamples = [
        [108815, 271],
        [109357, 542],
        [110170, 813],
        [111254, 1084],
        [112609, 1355],
        [114235, 1626],
        [116132, 1897],
        [118300, 2168],
        [120739, 2439],
        [123449, 2710],
    ];
    for (const [position, velocity] of nativeSamples) {
        original.update();
        assert.equal(original.body(32).positionY, position);
        assert.equal(original.body(32).velocityY, velocity);
        assert.equal(original.body(32).mass, 28100);
    }
    let previousVelocity = 0;
    for (let step = 0; step < 10; step++) {
        interpolated.update();
        assert.ok(
            interpolated.body(32).velocityY > previousVelocity,
            'Rendering interpolation must not stop an unobstructed heavy bucket',
        );
        previousVelocity = interpolated.body(32).velocityY;
    }
    for (const key of ['positionY', 'velocityY'])
        assert.ok(Math.abs(interpolated.body(32)[key] - original.body(32)[key]) < 1e-7, key);
    assert.equal(interpolated.body(33).y, original.body(33).y);
    assert.equal(interpolated.body(32).mass, 28100);
    assert.equal(interpolated.world.ticks, 10);
});

test('the loaded bucket crosses the same height range at the native descent speed', () => {
    const durations = [];
    for (const mode of ['original', 'smooth']) {
        const simulation = puzzle29(mode, puzzle29SolvedDesign);
        const bucket = simulation.body(32);
        let started = null,
            finished = null;
        for (let step = 0; step < simulation.updatesPerSecond * 16; step++) {
            simulation.update({ continueAfterCompletion: true });
            if (
                started === null &&
                bucket.y >= 213 &&
                bucket.contents?.includes(simulation.body(34))
            )
                started = simulation.elapsedPhysicsSeconds;
            if (started !== null && bucket.y === 264) {
                finished = simulation.elapsedPhysicsSeconds;
                break;
            }
        }
        assert.notEqual(started, null, mode);
        assert.notEqual(finished, null, mode);
        durations.push(finished - started);
    }
    assert.ok(Math.abs(durations[0] - 0.66) < 1e-9);
    assert.ok(Math.abs(durations[1] - durations[0]) <= 1 / 60);
});

test('the solved puzzle-29 weight layout still completes in original mode', () => {
    const simulation = puzzle29('original', puzzle29SolvedDesign);
    for (let step = 0; step < simulation.updatesPerSecond * 16; step++) {
        simulation.update();
        if (simulation.completed) break;
    }
    assert.equal(simulation.completed, true);
    assert.equal(simulation.world.ticks, 206);
    assert.ok(simulation.body(29).y >= 368, 'The baseball must fall off the bottom');
});
