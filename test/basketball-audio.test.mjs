import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import { Resources } from '../src/resources.mjs';
import { AudioBackend } from '../src/audio.mjs';
import { ExtraEffect, EXTRA_EFFECT_FILES } from '../src/data/extra-audio.mjs';
import { World } from '../src/game/world.mjs';
import { RenderedSimulation } from './helpers/rendered-simulation.mjs';
import { PartType, createPart } from '../src/game/parts.mjs';

const recording = await readFile(EXTRA_EFFECT_FILES[ExtraEffect.BASKETBALL_BOUNCE]);
const resources = await new Resources(new URL('../win31/', import.meta.url), async (url) => ({
    ok: true,
    arrayBuffer: async () => new Uint8Array(await readFile(url)).buffer,
})).load();
const frameSize = (type, state) => {
    const frame = resources.shape(type).frames[state];
    return frame ? [frame.width, frame.height] : null;
};

function machine(mode, withAudio = true, type = PartType.BASKETBALL) {
    const ball = createPart(type, 0, 120, 40);
    ball.group = 'moving';
    const floor = createPart(PartType.BRICK_WALL, 1, 60, 200);
    floor.group = 'fixed';
    floor.width = floor.designWidth = 240;
    const events = [];
    const simulation = new RenderedSimulation(
        new World({
            parts: [ball, floor],
            freeform: true,
            gravity: 272,
            airPressure: 67,
        }),
        {
            renderMode: mode,
            frameSize,
            audio: withAudio
                ? { playEffect: (id, time, options) => events.push({ id, time, ...options }) }
                : undefined,
        },
    );
    return { simulation, events };
}

test('the attributed basketball recording loads as a compact Ogg Opus asset', () => {
    const encoded = resources.encodedEffects.get(ExtraEffect.BASKETBALL_BOUNCE);
    assert.deepEqual(encoded, new Uint8Array(recording));
    assert.equal(recording.toString('ascii', 0, 4), 'OggS');
    assert.ok(recording.includes(Buffer.from('OpusHead')));
    assert.ok(recording.byteLength < 23212 / 4);
});

test('basketball floor impacts sound in both rendering modes without changing their motion', () => {
    for (const mode of ['original', 'smooth']) {
        const { simulation, events } = machine(mode);
        const silent = machine(mode, false).simulation;
        for (let step = 0; step < simulation.updatesPerSecond * 5; step++) {
            simulation.update();
            silent.update();
        }
        assert.deepEqual(simulation.world.parts, silent.world.parts, mode);
        assert.ok(events.length >= 2 && events.length < 12, `${mode}: ${JSON.stringify(events)}`);
        assert.ok(
            events.every((event) => event.id === ExtraEffect.BASKETBALL_BOUNCE),
            mode,
        );
        for (let index = 1; index < events.length; index++)
            assert.ok(events[index].time - events[index - 1].time > 0.1, mode);
        // Once settled, gravity and rolling contacts must not repeatedly play the WAV.
        for (let step = 0; step < simulation.updatesPerSecond * 10; step++) simulation.update();
        const settledCount = events.length;
        for (let step = 0; step < simulation.updatesPerSecond * 2; step++) simulation.update();
        assert.equal(events.length, settledCount, mode);
    }
});

test('rolling, separating and tiny contacts are silent; a ball striking a basketball sounds', () => {
    const { simulation, events } = machine('original');
    const body = simulation.body(0),
        target = simulation.body(1);
    body.contact = { angle: 0, target };
    for (const [rolling, speed] of [
        [true, 3000],
        [false, -3000],
        [false, 128],
    ]) {
        body.rolling = rolling;
        body.velocityX = 0;
        body.velocityY = speed;
        simulation.playCollisionSound(body, target, false);
    }
    assert.deepEqual(events, []);
    body.rolling = false;
    body.velocityY = 3000;
    simulation.playCollisionSound(body, target, false);
    assert.equal(events.length, 1);
    const baseball = simulation.addBody(createPart(PartType.BASEBALL, 2, 100, 100));
    baseball.contact = { angle: 0, target: body };
    baseball.velocityX = 0;
    baseball.velocityY = 8000;
    simulation.playCollisionSound(baseball, body, true);
    assert.deepEqual(
        events.slice(1).map((event) => event.id),
        [ExtraEffect.BASEBALL_IMPACT, ExtraEffect.BASKETBALL_BOUNCE],
    );
});

test('additional recordings decode once and reuse cached buffers in the shared mixer', async () => {
    const voices = [];
    let decoded = 0;
    const backend = new AudioBackend(resources);
    backend.context = {
        currentTime: 0,
        async decodeAudioData(data) {
            assert.equal(new Uint8Array(data)[0], 79);
            decoded++;
            return { sampleRate: 48000, length: 12608, duration: 12608 / 48000 };
        },
        createBufferSource() {
            const voice = { connect() {}, disconnect() {}, start() {}, stop() {} };
            voices.push(voice);
            return voice;
        },
    };
    await Promise.all([backend.prepareEffects(), backend.prepareEffects()]);
    assert.equal(decoded, Object.keys(EXTRA_EFFECT_FILES).length);
    backend.playEffect(ExtraEffect.BASKETBALL_BOUNCE, 0.055);
    backend.playEffect(ExtraEffect.BASKETBALL_BOUNCE, 0.11);
    assert.equal(decoded, Object.keys(EXTRA_EFFECT_FILES).length);
    assert.equal(voices.length, 2);
    assert.equal(voices[0].buffer, voices[1].buffer);
    assert.equal(backend.effectChannels.has(ExtraEffect.BASKETBALL_BOUNCE), true);
});

test('basketball bounce volume falls with impact strength and weak impacts are silent', () => {
    for (const mode of ['original', 'smooth']) {
        const { simulation, events } = machine(mode);
        const ball = simulation.body(0),
            floor = simulation.body(1);
        ball.contact = { angle: 0, target: floor };
        ball.rolling = false;
        ball.velocityX = 0;
        for (const speed of [0, 256, 512, 1024, -4096]) {
            ball.velocityY = speed;
            simulation.playCollisionSound(ball, floor, false);
        }
        assert.deepEqual(events, [], mode);
        for (const speed of [2048, 3072, 4096, 8192]) {
            ball.velocityY = speed;
            simulation.playCollisionSound(ball, floor, false);
        }
        const volumes = events.map((event) => event.volume);
        assert.ok(Math.abs(volumes[0] - 1 / 9) < 1e-9, mode);
        assert.ok(Math.abs(volumes[1] - 4 / 9) < 1e-9, mode);
        assert.deepEqual(volumes.slice(2), [1, 1], mode);
    }
});

test('strong ball-to-ball impacts sound while weak relative impulses and grazing contacts do not', () => {
    for (const mode of ['original', 'smooth']) {
        const { simulation, events } = machine(mode);
        const ball = simulation.body(0);
        const other = simulation.addBody(createPart(PartType.BASKETBALL, 2, 100, 100));
        ball.contact = { angle: 0, target: other };
        ball.rolling = false;
        ball.velocityX = other.velocityX = 10000;
        for (const [first, second] of [
            [6000, 5500],
            [5500, 6000],
            [1024, -1024],
        ]) {
            ball.velocityY = first;
            other.velocityY = second;
            simulation.playCollisionSound(ball, other, true);
        }
        assert.deepEqual(events, [], mode);
        for (const speed of [4096, 6144, 8192]) {
            ball.velocityY = speed;
            other.velocityY = 0;
            simulation.playCollisionSound(ball, other, true);
        }
        assert.equal(events.length, 3, mode);
        assert.ok(events[0].volume > 0 && events[0].volume < events[1].volume, mode);
        assert.ok(events[1].volume < events[2].volume, mode);
        assert.equal(events[2].volume, 1, mode);
        assert.ok(
            events.every((event) => event.id === ExtraEffect.BASKETBALL_BOUNCE),
            mode,
        );
    }
});

test('tennis floor impacts use their own recording, volume and silence threshold in both rendering modes', () => {
    for (const mode of ['original', 'smooth']) {
        const { simulation, events } = machine(mode, true, PartType.TENNIS_BALL);
        const silent = machine(mode, false, PartType.TENNIS_BALL).simulation;
        for (let step = 0; step < simulation.updatesPerSecond * 5; step++) {
            simulation.update();
            silent.update();
        }
        assert.deepEqual(simulation.world.parts, silent.world.parts, mode);
        assert.ok(events.length >= 2, mode);
        assert.ok(
            events.every((event) => event.id === ExtraEffect.TENNIS_BALL_BOUNCE),
            mode,
        );
        assert.ok(
            events.every((event) => event.volume > 0 && event.volume <= 1),
            mode,
        );
        const ball = simulation.body(0),
            floor = simulation.body(1);
        ball.contact = { angle: 0, target: floor };
        ball.rolling = false;
        ball.velocityX = 0;
        ball.velocityY = 512;
        const count = events.length;
        simulation.playCollisionSound(ball, floor, false);
        assert.equal(events.length, count, mode);
    }
});

test('colliding tennis balls emit one effect per impact and retain the weak-impact cutoff', () => {
    const { simulation, events } = machine('original', true, PartType.TENNIS_BALL);
    const first = simulation.body(0);
    const second = simulation.addBody(createPart(PartType.TENNIS_BALL, 2, 100, 100));
    first.contact = { angle: 0, target: second };
    first.rolling = false;
    first.velocityX = second.velocityX = 0;
    first.velocityY = 1024;
    second.velocityY = -1024;
    simulation.playCollisionSound(first, second, true);
    assert.deepEqual(events, []);
    first.velocityY = 8192;
    second.velocityY = 0;
    simulation.playCollisionSound(first, second, true);
    assert.deepEqual(events, [
        { id: ExtraEffect.TENNIS_BALL_BOUNCE, time: simulation.soundTime, volume: 1 },
    ]);
});

test('bowling impacts replace the old thud and retain physics in both rendering modes', () => {
    for (const mode of ['original', 'smooth']) {
        const { simulation, events } = machine(mode, true, PartType.BOWLING_BALL);
        const silent = machine(mode, false, PartType.BOWLING_BALL).simulation;
        for (let step = 0; step < simulation.updatesPerSecond * 5; step++) {
            simulation.update();
            silent.update();
        }
        assert.deepEqual(simulation.world.parts, silent.world.parts, mode);
        assert.ok(events.length >= 1, mode);
        assert.ok(
            events.every((event) => event.id === ExtraEffect.BOWLING_BALL_IMPACT),
            mode,
        );
        assert.ok(
            events.every((event) => event.volume > 0 && event.volume <= 1),
            mode,
        );
        events.length = 0;
        simulation.body(0).velocityX = 6000;
        for (let step = 0; step < simulation.updatesPerSecond * 0.15; step++) simulation.update();
        assert.equal(
            events.length,
            0,
            'Fast rolling must not retrigger the old thud or new impact',
        );
    }
});

test('bowling impact volume uses the basketball threshold and attenuation curve', () => {
    for (const mode of ['original', 'smooth']) {
        const { simulation, events } = machine(mode, true, PartType.BOWLING_BALL);
        const ball = simulation.body(0),
            floor = simulation.body(1);
        ball.contact = { angle: 0, target: floor };
        ball.rolling = false;
        ball.velocityX = 0;
        for (const speed of [0, 512, 1024, -4096]) {
            ball.velocityY = speed;
            simulation.playCollisionSound(ball, floor, false);
        }
        assert.deepEqual(events, [], mode);
        for (const speed of [2048, 3072, 4096]) {
            ball.velocityY = speed;
            simulation.playCollisionSound(ball, floor, false);
        }
        assert.ok(Math.abs(events[0].volume - 1 / 9) < 1e-9, mode);
        assert.ok(Math.abs(events[1].volume - 4 / 9) < 1e-9, mode);
        assert.equal(events[2].volume, 1, mode);
        assert.ok(
            events.every((event) => event.id === ExtraEffect.BOWLING_BALL_IMPACT),
            mode,
        );
    }
});

for (const [type, effect, name] of [
    [PartType.BASEBALL, ExtraEffect.BASEBALL_IMPACT, 'Baseball'],
    [PartType.CANNONBALL, ExtraEffect.METAL_BALL_IMPACT, 'Metal ball'],
]) {
    test(`${name} impacts use the new recording without changing either physics mode`, () => {
        for (const mode of ['original', 'smooth']) {
            const { simulation, events } = machine(mode, true, type);
            const silent = machine(mode, false, type).simulation;
            for (let step = 0; step < simulation.updatesPerSecond * 5; step++) {
                simulation.update();
                silent.update();
            }
            assert.deepEqual(simulation.world.parts, silent.world.parts, mode);
            assert.ok(events.length >= 1, mode);
            assert.ok(
                events.every((event) => event.id === effect),
                mode,
            );
            assert.ok(
                events.every((event) => event.volume > 0 && event.volume <= 1),
                mode,
            );
        }
    });

    test(`${name} impacts retain the silence threshold and strength-based volume`, () => {
        for (const mode of ['original', 'smooth']) {
            const { simulation, events } = machine(mode, true, type);
            const ball = simulation.body(0),
                floor = simulation.body(1);
            ball.contact = { angle: 0, target: floor };
            ball.rolling = false;
            ball.velocityX = 0;
            for (const speed of [0, 512, 1024, -4096]) {
                ball.velocityY = speed;
                simulation.playCollisionSound(ball, floor, false);
            }
            assert.deepEqual(events, [], mode);
            for (const speed of [2048, 3072, 4096]) {
                ball.velocityY = speed;
                simulation.playCollisionSound(ball, floor, false);
            }
            assert.ok(Math.abs(events[0].volume - 1 / 9) < 1e-9, mode);
            assert.ok(Math.abs(events[1].volume - 4 / 9) < 1e-9, mode);
            assert.equal(events[2].volume, 1, mode);
            assert.ok(
                events.every((event) => event.id === effect),
                mode,
            );
            ball.rolling = true;
            ball.velocityX = 6000;
            ball.velocityY = 4096;
            simulation.playCollisionSound(ball, floor, false);
            assert.equal(events.length, 3, 'Rolling contacts must remain silent');
        }
    });
}
