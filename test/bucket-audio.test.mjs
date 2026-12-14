import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import { ExtraEffect, EXTRA_EFFECT_FILES } from '../src/data/extra-audio.mjs';
import { World } from '../src/game/world.mjs';
import { EnhancedSimulation } from '../src/game/enhanced-simulation.mjs';
import { PartType, createPart } from '../src/game/parts.mjs';
import { collectBucketContents } from '../src/game/behaviors/containers.mjs';

function machine(mode, cargo, audible = true) {
    const bucket = createPart(PartType.BUCKET, 0, 120, cargo ? 200 : 40);
    bucket.group = 'moving';
    const floor = createPart(PartType.BRICK_WALL, 1, 60, 200 + bucket.height);
    floor.group = 'fixed';
    floor.width = floor.designWidth = 240;
    const parts = [bucket, floor];
    if (cargo) {
        const ball = createPart(PartType.BASEBALL, 2, 133, 40);
        ball.group = 'moving';
        parts.push(ball);
    }
    const events = [];
    const simulation = new EnhancedSimulation(
        new World({
            parts,
            freeform: true,
            gravity: 272,
            airPressure: 67,
        }),
        {
            physicsMode: mode,
            audio: audible
                ? { playEffect: (id, time, options) => events.push({ id, time, ...options }) }
                : undefined,
        },
    );
    return { simulation, events };
}

function inside(simulation, speed) {
    const bucket = simulation.body(0),
        ball = simulation.body(2);
    simulation.setPosition(ball, 133, 215);
    ball.previousX = ball.x;
    ball.previousY = ball.y;
    ball.velocityY = speed;
    bucket.previousX = bucket.x;
    bucket.previousY = bucket.y;
    bucket.velocityY = 0;
    return { bucket, ball };
}

test('the isolated bucket impact is stored as compressed Opus', async () => {
    const bytes = await readFile(EXTRA_EFFECT_FILES[ExtraEffect.BUCKET_IMPACT]);
    assert.equal(bytes.toString('ascii', 0, 4), 'OggS');
    assert.ok(bytes.includes(Buffer.from('OpusHead')));
    assert.ok(bytes.length < 20000);
});

test('a falling bucket sounds once on landing without changing either physics mode', () => {
    for (const mode of ['original', 'enhanced']) {
        const { simulation, events } = machine(mode, false);
        const silent = machine(mode, false, false).simulation;
        for (let step = 0; step < simulation.updatesPerSecond * 5; step++) {
            simulation.update();
            silent.update();
        }
        assert.deepEqual(simulation.world.parts, silent.world.parts, mode);
        assert.equal(events.length, 1, mode);
        assert.equal(events[0].id, ExtraEffect.BUCKET_IMPACT, mode);
        assert.ok(events[0].volume > 0 && events[0].volume <= 1, mode);
    }
});

test('a falling object clanks when captured and stays quiet while carried', () => {
    for (const mode of ['original', 'enhanced']) {
        const { simulation, events } = machine(mode, true);
        const silent = machine(mode, true, false).simulation;
        for (let step = 0; step < simulation.updatesPerSecond * 5; step++) {
            simulation.update();
            silent.update();
        }
        assert.deepEqual(simulation.world.parts, silent.world.parts, mode);
        assert.ok(simulation.body(0).contents.includes(simulation.body(2)), mode);
        assert.equal(events.length, 1, mode);
        assert.equal(events[0].id, ExtraEffect.BUCKET_IMPACT, mode);
        for (let step = 0; step < simulation.updatesPerSecond * 2; step++) simulation.update();
        assert.equal(events.length, 1, mode);
    }
});

test('repeated collection passes do not retrigger a captured object', () => {
    const { simulation, events } = machine('original', true);
    const { bucket, ball } = inside(simulation, 4096);
    for (let pass = 0; pass < 3; pass++) {
        ball.velocityY = 4096;
        assert.deepEqual(collectBucketContents(simulation, bucket), [ball]);
    }
    assert.equal(events.length, 1);
    assert.equal(events[0].id, ExtraEffect.BUCKET_IMPACT);
    assert.equal(ball.velocityY, bucket.velocityY);
});

test('weak entry stays silent but a strong exterior strike produces a bucket sound', () => {
    const { simulation, events } = machine('original', true);
    const { bucket, ball } = inside(simulation, 512);
    assert.deepEqual(collectBucketContents(simulation, bucket), [ball]);
    assert.deepEqual(events, []);
    ball.contact = { angle: 0x4000, target: bucket };
    ball.velocityX = 4096;
    ball.velocityY = 0;
    bucket.velocityX = bucket.velocityY = 0;
    simulation.playCollisionSound(ball, bucket, true);
    assert.deepEqual(
        events.map((event) => event.id),
        [ExtraEffect.BASEBALL_IMPACT, ExtraEffect.BUCKET_IMPACT],
    );
    assert.equal(events[1].volume, 1);
});
