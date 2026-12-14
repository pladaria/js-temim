import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import { AudioBackend } from '../src/audio.mjs';
import { PrsArchive } from '../src/io/prs.mjs';
import { RenderedSimulation } from './helpers/rendered-simulation.mjs';
import { Simulation } from '../src/game/simulation.mjs';
import { PartType, createPart } from '../src/game/parts.mjs';
import { ExtraEffect } from '../src/data/extra-audio.mjs';
import { World } from '../src/game/world.mjs';

const archive = new PrsArchive(
    new Uint8Array(await readFile(new URL('../win31/TIMWIN.PRS', import.meta.url))),
);

function backend() {
    const voices = [];
    const audio = new AudioBackend({ game: archive });
    const context = {
        currentTime: 0,
        createBuffer(_channels, length, sampleRate) {
            return { length, sampleRate, duration: length / sampleRate, copyToChannel() {} };
        },
        createBufferSource() {
            const voice = {
                stops: [],
                connect() {},
                disconnect() {
                    this.disconnected = true;
                },
                start(time) {
                    this.started = time;
                },
                stop(time = context.currentTime) {
                    this.stops.push(time);
                },
            };
            voices.push(voice);
            return voice;
        },
    };
    audio.context = context;
    audio.effectsGain = { gain: { value: 1 } };
    audio.musicGain = { gain: { value: 1 } };
    return { audio, context, voices };
}

const near = (actual, expected) =>
    assert.ok(Math.abs(actual - expected) < 1e-9, `${actual} should equal ${expected}`);

test('mechanical restarts retain 55 ms spacing despite 50/66.7 ms display arrival intervals', () => {
    const { audio, context, voices } = backend();
    const arrivals = [];
    for (let tick = 1; tick <= 36; tick++) {
        const time = tick * 0.055;
        context.currentTime = Math.ceil(time * 60 - 1e-9) / 60;
        arrivals.push(context.currentTime);
        audio.playEffect(2, time);
        assert.ok(voices.at(-1).started >= context.currentTime);
    }
    assert.ok(arrivals.some((time, index) => index && time - arrivals[index - 1] > 0.06));
    for (let index = 1; index < voices.length; index++) {
        near(voices[index].started - voices[index - 1].started, 0.055);
        near(voices[index - 1].stops[0], voices[index].started);
    }
    assert.equal(audio.effects.size, 1);
    assert.ok(voices.every((voice) => !voice.loop));
});

test('distinct effects mix, and retriggering or stopping one leaves the others audible', () => {
    const { audio, context, voices } = backend();
    audio.playEffect(2, 0.055);
    audio.playEffect(1, 0.055);
    assert.deepEqual(voices[0].stops, []);
    assert.deepEqual(voices[1].stops, []);
    near(voices[0].started, voices[1].started);
    audio.playEffect(1, 0.11);
    near(voices[1].stops[0], voices[2].started);
    assert.deepEqual(voices[0].stops, []);
    audio.stopEffect(1, 0.165);
    near(voices[2].stops[0], 0.165);
    assert.deepEqual(voices[0].stops, []);
    assert.equal(audio.effectChannels.get(2), voices[0]);
    assert.equal(audio.effectChannels.has(1), false);
    context.currentTime = 0.02;
    audio.playEffect(19);
    near(voices.at(-1).started, 0.02);
    assert.deepEqual(voices[0].stops, []);
    audio.stopEffect(2);
    near(voices[0].stops[0], 0.02);
    assert.deepEqual(voices.at(-1).stops, []);
});

test('stopping, muting and a fresh machine cancel every queued digital voice', () => {
    for (const stop of [
        (audio) => audio.stopEffects(),
        (audio) => audio.resetEffectClock(),
        (audio) => audio.configure({ soundOn: false, musicOn: false }),
    ]) {
        const { audio, context, voices } = backend();
        audio.playEffect(1, 0.055);
        audio.playEffect(2, 0.11);
        context.currentTime = 0.01;
        stop(audio);
        assert.ok(voices.every((voice) => voice.stops.includes(0.01)));
        assert.equal(audio.effectVoices.size, 0);
        assert.equal(audio.effectChannels.size, 0);
        assert.equal(audio.effectClockOrigin, null);
    }
});

test('a pause or a delayed frame resumes the audio clock without immediate restart bursts', () => {
    const { audio, context, voices } = backend();
    audio.playEffect(1, 0.055);
    context.currentTime = 1;
    for (const time of [0.11, 0.165, 0.22]) audio.playEffect(1, time);
    near(voices[1].started, 1.055);
    near(voices[2].started, 1.11);
    near(voices[3].started, 1.165);
    audio.resetEffectClock();
    context.currentTime = 2;
    audio.playEffect(1, 0.055);
    near(voices.at(-1).started, 2.055);
});

test('ended voices release references without clearing a later queued effect', () => {
    const { audio, voices } = backend();
    audio.playEffect(1, 0.055);
    audio.playEffect(1, 0.11);
    voices[0].onended();
    assert.equal(audio.effectVoices.size, 1);
    assert.equal(audio.effectChannels.get(1), voices[1]);
    assert.equal(voices[0].disconnected, true);
    voices[1].onended();
    assert.equal(audio.effectVoices.size, 0);
    assert.equal(audio.effectChannels.size, 0);
});

test('native and interpolated conveyors keep sample loops alive on their animation clock', () => {
    const sequences = [];
    for (const mode of ['legacy', 'original', 'smooth']) {
        const part = createPart(PartType.CONVEYOR, 0, 100, 100);
        part.group = 'fixed';
        part.secondaryState = 1;
        const events = [];
        const options = {
            renderMode: mode,
            audio: { playLoopEffect: (id, time) => events.push([id, time]) },
        };
        const Constructor = mode === 'legacy' ? Simulation : RenderedSimulation;
        const simulation = new Constructor(
            new World({
                parts: [part],
                freeform: true,
                gravity: 272,
                airPressure: 67,
            }),
            options,
        );
        for (let step = 0; step < 36; step++) simulation.update();
        assert.equal(events.length, 36, mode);
        for (let tick = 0; tick < events.length; tick++) {
            assert.equal(events[tick][0], ExtraEffect.CONVEYOR_LOOP);
            near(events[tick][1], (tick + 1) * 0.055);
        }
        sequences.push(events);
    }
    for (let index = 0; index < 36; index++) near(sequences[2][index][1], sequences[0][index][1]);
});

test('a second mechanism update within the same native tick keeps sound alive without retriggering', () => {
    for (const [type, effect] of [
        [PartType.FAN, 9],
        [PartType.VACUUM_CLEANER, 21],
    ]) {
        const part = createPart(type, 0, 100, 100);
        part.group = 'fixed';
        part.secondaryState = 1;
        const calls = [];
        const simulation = new Simulation(
            new World({
                parts: [part],
                freeform: true,
                gravity: 272,
                airPressure: 67,
            }),
            { audio: { playEffect: (id) => calls.push(id) } },
        );
        const body = simulation.body(0);
        body.previousState = body.part.state;
        body.behavior.update(simulation, body);
        body.behavior.update(simulation, body);
        assert.deepEqual(calls, [effect], `Part type ${type}`);
        assert.ok(simulation.loopSounds.has(effect), `Part type ${type}`);
        body.previousState = body.part.state;
        body.behavior.update(simulation, body);
        assert.deepEqual(calls, [effect, effect], `Next native tick, part type ${type}`);
    }
});

test('electric motors share one continuous loop that stops on the last power cut at playback speed', () => {
    const { audio, context, voices } = backend();
    const effect = ExtraEffect.ELECTRIC_MOTOR_LOOP;
    audio.effects.set(effect, { duration: 4.4245 });
    const parts = [0, 1].map((id) => {
        const part = createPart(PartType.ELECTRIC_MOTOR, id, 100 + id * 100, 100);
        part.group = 'fixed';
        part.secondaryState = 1;
        return part;
    });
    const simulation = new Simulation(
        new World({ parts, freeform: true, gravity: 272, airPressure: 67 }),
        { audio, playbackIntervalMs: 1000 / 30 },
    );
    for (let tick = 1; tick <= 150; tick++) {
        context.currentTime = tick / 30;
        if (tick === 2) simulation.body(0).part.secondaryState = 0;
        simulation.update();
    }
    assert.equal(voices.length, 1);
    const [voice] = voices;
    assert.equal(audio.effectChannels.get(effect), voice);
    assert.equal(voice.loop, true);
    near(voice.loopEnd, 4.4245);
    assert.deepEqual(voice.stops, []);
    simulation.body(1).part.secondaryState = 0;
    context.currentTime = 151 / 30;
    simulation.update();
    assert.equal(audio.effectChannels.has(effect), false);
    near(voice.stops[0] - voice.started, 5);
});

test('generators share a loop independently of the electric motor', () => {
    const { audio, voices } = backend();
    const generator = ExtraEffect.GENERATOR_LOOP;
    const motor = ExtraEffect.ELECTRIC_MOTOR_LOOP;
    audio.effects.set(generator, { duration: 7.317 });
    audio.effects.set(motor, { duration: 4.4245 });
    const parts = [PartType.GENERATOR, PartType.GENERATOR, PartType.ELECTRIC_MOTOR].map(
        (type, id) => {
            const part = createPart(type, id, 100 + id * 100, 100);
            part.group = 'fixed';
            part.secondaryState = id === 1 ? -1 : 1;
            return part;
        },
    );
    const simulation = new Simulation(
        new World({ parts, freeform: true, gravity: 272, airPressure: 67 }),
        { audio },
    );
    simulation.update();
    const loop = audio.effectChannels.get(generator);
    const motorLoop = audio.effectChannels.get(motor);
    assert.equal(loop.loop, true);
    near(loop.loopEnd, 7.317);
    simulation.body(0).part.secondaryState = 0;
    simulation.update();
    assert.equal(audio.effectChannels.get(generator), loop);
    assert.deepEqual(loop.stops, []);
    simulation.body(1).part.secondaryState = 0;
    simulation.update();
    assert.equal(voices.length, 2);
    assert.equal(loop.stops.length, 1);
    assert.equal(audio.effectChannels.has(generator), false);
    assert.equal(audio.effectChannels.get(motor), motorLoop);
    assert.deepEqual(motorLoop.stops, []);
});

test('sample loops retain one voice and repeat the complete original recording', () => {
    const { audio, context, voices } = backend();
    audio.playLoopEffect(1, 0.055);
    for (let tick = 2; tick <= 100; tick++) {
        context.currentTime = tick * 0.055;
        audio.playLoopEffect(1, tick * 0.055);
    }
    assert.equal(voices.length, 1);
    assert.equal(audio.effectVoices.size, 1);
    assert.equal(voices[0].loop, true);
    assert.equal(voices[0].loopStart, 0);
    near(voices[0].loopEnd, 6672 / 11127);
    assert.deepEqual(voices[0].stops, []);
    audio.stopEffect(1);
    near(voices[0].stops[0], context.currentTime);
});

test('pausing stops sample loops, leaves one-shots playing and permits loop resumption', () => {
    const { audio, context, voices } = backend();
    audio.playLoopEffect(1, 0.055);
    audio.playEffect(2, 0.055);
    context.currentTime = 0.1;
    audio.stopLoopEffects();
    near(voices[0].stops[0], 0.1);
    assert.deepEqual(voices[1].stops, []);
    assert.equal(audio.effectChannels.has(1), false);
    assert.equal(audio.effectChannels.get(2), voices[1]);
    audio.playLoopEffect(1, 0.165);
    assert.equal(voices.length, 3);
    assert.equal(voices[2].loop, true);
    assert.equal(audio.effectChannels.get(1), voices[2]);
    audio.stopEffects();
    assert.equal(audio.effectVoices.size, 0);
});

test('multiple conveyors share one loop until the last running conveyor stops in both rendering modes', () => {
    for (const mode of ['original', 'smooth']) {
        const { audio, voices } = backend();
        audio.effects.set(ExtraEffect.CONVEYOR_LOOP, { duration: 18.155 });
        const parts = [0, 1].map((id) => {
            const part = createPart(PartType.CONVEYOR, id, 100 + id * 100, 100);
            part.group = 'fixed';
            part.secondaryState = 1;
            return part;
        });
        const simulation = new RenderedSimulation(
            new World({
                parts,
                freeform: true,
                gravity: 272,
                airPressure: 67,
            }),
            { renderMode: mode, audio },
        );
        const advance = () => {
            const tick = simulation.world.ticks;
            while (simulation.world.ticks === tick) simulation.update();
        };
        advance();
        assert.equal(voices.length, 1, mode);
        simulation.body(0).part.secondaryState = 0;
        advance();
        assert.deepEqual(voices[0].stops, [], mode);
        assert.ok(audio.effectChannels.has(ExtraEffect.CONVEYOR_LOOP), mode);
        simulation.body(1).part.secondaryState = 0;
        advance();
        assert.equal(voices[0].stops.length, 1, mode);
        assert.equal(audio.effectChannels.has(ExtraEffect.CONVEYOR_LOOP), false, mode);
    }
});
