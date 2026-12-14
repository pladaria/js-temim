import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import { AudioBackend } from '../src/audio.mjs';
import { ExtraEffect, EXTRA_EFFECT_FILES } from '../src/data/extra-audio.mjs';
import { World } from '../src/game/world.mjs';
import { EnhancedSimulation } from '../src/game/enhanced-simulation.mjs';
import { Appearance, PartType, createPart } from '../src/game/parts.mjs';

function machine(mode, drive = 1, flipped = false, audible = true, count = 1) {
    const voices = [];
    const audio = new AudioBackend({});
    audio.effects.set(ExtraEffect.JACK_CRANK, { duration: 2.9 });
    audio.effects.set(ExtraEffect.JACK_POP, { duration: 3.442104 });
    audio.context = {
        currentTime: 0,
        createBufferSource() {
            const voice = {
                stops: [],
                connect() {},
                disconnect() {},
                start(time) {
                    this.started = time;
                },
                stop(time) {
                    this.stops.push(time);
                },
            };
            voices.push(voice);
            return voice;
        },
    };
    const parts = Array.from({ length: count }, (_, id) => {
        const part = createPart(PartType.JACK_IN_THE_BOX, id, 100 + id * 100, 200);
        part.group = 'fixed';
        part.secondaryState = drive;
        if (flipped) part.appearance |= Appearance.FLIP_X;
        return part;
    });
    const simulation = new EnhancedSimulation(
        new World({
            parts,
            freeform: true,
            gravity: 272,
            airPressure: 67,
        }),
        { physicsMode: mode, audio: audible ? audio : undefined },
    );
    const tick = () => {
        const previous = simulation.world.ticks;
        while (simulation.world.ticks === previous) simulation.update();
    };
    return { simulation, audio, voices, tick };
}

test('the crank and combined pop recordings are present as compact Opus assets', async () => {
    for (const effect of [ExtraEffect.JACK_CRANK, ExtraEffect.JACK_POP]) {
        const bytes = await readFile(EXTRA_EFFECT_FILES[effect]);
        assert.equal(bytes.toString('ascii', 0, 4), 'OggS');
        assert.ok(bytes.includes(Buffer.from('OpusHead')));
        assert.ok(bytes.length < 70000);
    }
});

test('winding keeps one audio loop and releases it as the combined spring and laugh cue begins', () => {
    for (const mode of ['original', 'enhanced']) {
        for (const drive of [1, -1])
            for (const flipped of [false, true]) {
                const { simulation, audio, voices, tick } = machine(mode, drive, flipped);
                const silent = machine(mode, drive, flipped, false);
                while (simulation.body(0).part.state < 8) {
                    tick();
                    silent.tick();
                    assert.deepEqual(simulation.world.parts, silent.simulation.world.parts);
                    if (simulation.body(0).part.state < 8)
                        assert.ok(audio.effectChannels.has(ExtraEffect.JACK_CRANK));
                }
                const windingTicks = drive * (flipped ? -1 : 1) > 0 ? 48 : 41;
                assert.equal(simulation.world.ticks, windingTicks);
                assert.equal(simulation.body(0).timer, 6);
                assert.equal(voices.filter((voice) => voice.loop).length, 1);
                const crank = voices.find((voice) => voice.loop);
                const spring = voices.find((voice) => !voice.loop);
                assert.equal(crank.loopEnd, 2.9);
                assert.ok(spring);
                assert.equal(spring.buffer, audio.effects.get(ExtraEffect.JACK_POP));
                assert.equal(crank.stops.length, 1);
                assert.ok(Math.abs(crank.stops[0] - spring.started) <= 1 / 60 + 1e-9);
                assert.equal(audio.effectChannels.has(ExtraEffect.JACK_CRANK), false);
                for (let step = 0; step < 20; step++) tick();
                assert.equal(simulation.body(0).part.state, 18);
                assert.equal(
                    voices.length,
                    2,
                    'The combined spring and laugh cue must play once and winding must stay stopped',
                );
            }
    }
});

test('an idle or interrupted crank stays quiet and resumes without changing winding progress', () => {
    for (const mode of ['original', 'enhanced']) {
        const { simulation, audio, voices, tick } = machine(mode, 0);
        tick();
        assert.equal(voices.length, 0);
        const body = simulation.body(0);
        body.part.secondaryState = 1;
        for (let step = 0; step < 12; step++) tick();
        assert.equal(voices.length, 1);
        const progress = [body.part.state, body.timer];
        body.part.secondaryState = 0;
        tick();
        assert.equal(audio.effectChannels.has(ExtraEffect.JACK_CRANK), false);
        for (let step = 0; step < 5; step++) tick();
        assert.deepEqual([body.part.state, body.timer], progress);
        body.part.secondaryState = 1;
        tick();
        assert.equal(voices.length, 2);
        assert.ok(voices[1].loop);
        assert.ok(audio.effectChannels.has(ExtraEffect.JACK_CRANK));
    }
});

test('one box opening leaves the shared crank sound active for another winding box', () => {
    const { simulation, audio, voices, tick } = machine('original', 1, false, true, 2);
    simulation.body(0).part.state = 7;
    simulation.body(0).timer = 5;
    tick();
    assert.equal(simulation.body(0).part.state, 8);
    assert.ok(simulation.body(1).part.state < 8);
    assert.ok(audio.effectChannels.has(ExtraEffect.JACK_CRANK));
    assert.equal(voices.filter((voice) => voice.loop).length, 1);
    assert.deepEqual(voices.find((voice) => voice.loop).stops, []);
});
