import assert from 'node:assert/strict';
import test from 'node:test';
import { AudioBackend } from '../src/audio.mjs';
import { ExtraEffect } from '../src/data/extra-audio.mjs';

const effect = ExtraEffect.CONVEYOR_LOOP;

function pendingAudio() {
    const encoded = Uint8Array.from([79, 103, 103, 83]);
    const resources = { encodedEffects: new Map([[effect, encoded]]) };
    const audio = new AudioBackend(resources);
    const voices = [];
    const gains = [];
    let decodes = 0;
    let resolve;
    audio.context = {
        currentTime: 0,
        decodeAudioData(data) {
            decodes++;
            assert.notEqual(data, encoded.buffer);
            return new Promise((ready) => {
                resolve = ready;
            });
        },
        createGain() {
            const gain = {
                gain: { value: 1 },
                connect() {},
                disconnect() {
                    this.disconnected = true;
                },
            };
            gains.push(gain);
            return gain;
        },
        createBufferSource() {
            const voice = {
                playbackRate: { value: 1 },
                connect() {},
                disconnect() {},
                start() {},
                stop() {},
            };
            voices.push(voice);
            return voice;
        },
        close() {},
    };
    audio.effectsGain = { gain: { value: 1 }, disconnect() {} };
    audio.musicGain = { gain: { value: 1 }, disconnect() {} };
    return {
        audio,
        voices,
        gains,
        get decodes() {
            return decodes;
        },
        async finish() {
            const loading = audio.effectLoads.get(effect);
            resolve({ duration: 18.155, sampleRate: 48000, length: 871440 });
            await loading;
        },
    };
}

test('compressed loop requests decode once and start a single voice after decoding', async () => {
    const state = pendingAudio();
    for (let tick = 1; tick <= 5; tick++) state.audio.playLoopEffect(effect, tick * 0.055);
    assert.equal(state.decodes, 1);
    assert.equal(state.voices.length, 0);
    await state.finish();
    assert.equal(state.voices.length, 1);
    assert.equal(state.voices[0].loop, true);
    assert.equal(state.voices[0].loopEnd, 18.155);
    state.audio.playLoopEffect(effect, 0.33);
    assert.equal(state.decodes, 1);
    assert.equal(state.voices.length, 1);
});

test('stopping, pausing, muting or disposing during decoding never starts stale audio', async () => {
    for (const cancel of [
        (audio) => audio.stopEffect(effect, 0.11),
        (audio) => audio.stopLoopEffects(),
        (audio) => audio.stopEffects(),
        (audio) => audio.resetEffectClock(),
        (audio) => audio.configure({ soundOn: false, musicOn: false }),
        (audio) => audio.dispose(),
    ]) {
        const state = pendingAudio();
        state.audio.playLoopEffect(effect, 0.055);
        cancel(state.audio);
        await state.finish();
        assert.equal(state.voices.length, 0);
        assert.equal(state.audio.pendingEffects.size, 0);
        assert.equal(state.audio.effectLoads.size, 0);
    }
});

test('resuming a cancelled decode reuses its result and starts only the new request', async () => {
    const state = pendingAudio();
    state.audio.playLoopEffect(effect, 0.055);
    state.audio.stopLoopEffects();
    state.audio.playLoopEffect(effect, 0.11);
    await state.finish();
    assert.equal(state.decodes, 1);
    assert.equal(state.voices.length, 1);
    assert.equal(state.audio.pendingEffects.size, 0);
});

test('preloading populates the PCM cache without starting playback', async () => {
    const state = pendingAudio();
    const first = state.audio.prepareEffects();
    const second = state.audio.prepareEffects();
    await state.finish();
    await Promise.all([first, second]);
    assert.equal(state.decodes, 1);
    assert.equal(state.voices.length, 0);
    state.audio.playLoopEffect(effect, 0.055);
    assert.equal(state.voices.length, 1);
    assert.equal(state.decodes, 1);
});

test('voice volume and playback rate survive decoding without changing master gain', async () => {
    const state = pendingAudio();
    const masterVolume = state.audio.effectsGain.gain.value;
    state.audio.playEffect(effect, 0.055, { volume: 0.25, playbackRate: 2 });
    await state.finish();
    assert.equal(state.voices.length, 1);
    assert.equal(state.voices[0].playbackRate.value, 2);
    assert.equal(state.gains.length, 1);
    assert.equal(state.gains[0].gain.value, 0.25);
    assert.equal(state.audio.effectsGain.gain.value, masterVolume);
    state.voices[0].onended();
    assert.equal(state.gains[0].disconnected, true);
    state.audio.playEffect(effect, 0.11, { volume: 0 });
    assert.equal(state.voices.length, 1, 'An inaudible request must not restart a sound');
    state.audio.playEffect(effect, 0.165);
    assert.equal(state.voices[1].playbackRate.value, 1);
    assert.equal(state.decodes, 1);
});
