import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import test from 'node:test';
import { PrsArchive } from '../src/io/prs.mjs';
import { decodeSound } from '../src/audio/pcm.mjs';
import { decodeMidi } from '../src/audio/midi.mjs';
import { SampleSequencer } from '../src/audio/sample-sequencer.mjs';
import { MusicEngine } from '../src/audio/music-engine.mjs';
import { MUSIC_FILES, EFFECT_IDS, VOLUME_STEPS } from '../src/data/audio.mjs';

const bytes = async (name) =>
    new Uint8Array(await readFile(new URL(`../win31/${name}`, import.meta.url)));

test('all 26 effects decode at their stored sample rates and use the ID translation', async () => {
    const archive = new PrsArchive(await bytes('TIMWIN.PRS'));
    assert.deepEqual(EFFECT_IDS.slice(21), [51, 54, 58, 61, 62, 64]);
    assert.deepEqual(VOLUME_STEPS, [0, 8192, 20480, 32768, 40960, 53248, 65535]);
    for (const id of EFFECT_IDS.slice(1)) {
        const source = archive.get('SND', id).data;
        const sound = decodeSound(source);
        assert.equal(sound.samples.length, source[2] | (source[3] << 8));
        assert.ok([11127, 22255].includes(sound.sampleRate));
        for (let i = 0; i < sound.samples.length; i++)
            assert.equal(sound.samples[i], (source[i + 6] - 128) / 128);
    }
});

test('all 21 music files retain their channel events, controller data and duration', async () => {
    for (const name of Object.values(MUSIC_FILES)) {
        const song = decodeMidi(await bytes(name));
        assert.ok(song.duration > 1, name);
        assert.ok(
            song.events.some((event) => (event.message[0] & 0xf0) === 0x90),
            name,
        );
        assert.ok(
            song.events.every(
                (event, index) =>
                    event.time >= 0 && (!index || song.events[index - 1].time <= event.time),
            ),
            name,
        );
    }
});

test('MIDI tempo changes retain microsecond precision, running status and trailing silence', () => {
    const track = [
        0, 0xff, 0x51, 3, 0x07, 0xa1, 0x21, 0, 0x90, 60, 100, 96, 60, 0, 0, 0xff, 0x51, 3, 0x03,
        0xd0, 0x91, 96, 0x90, 64, 100, 96, 64, 0, 96, 0xff, 0x2f, 0,
    ];
    const data = Uint8Array.from([
        77,
        84,
        104,
        100,
        0,
        0,
        0,
        6,
        0,
        0,
        0,
        1,
        0,
        96,
        77,
        84,
        114,
        107,
        0,
        0,
        0,
        track.length,
        ...track,
    ]);
    const song = decodeMidi(data);
    assert.deepEqual(
        song.events.map((event) => event.message),
        [
            [0x90, 60, 100],
            [0x90, 60, 0],
            [0x90, 64, 100],
            [0x90, 64, 0],
        ],
    );
    assert.equal(song.events[1].time, 0.500001);
    assert.ok(Math.abs(song.events[2].time - 0.750002) < 1e-12);
    assert.ok(Math.abs(song.duration - 1.250004) < 1e-12);
    assert.throws(() => decodeMidi(data.slice(0, -1)), /Truncated/);
});

test('audio-sample scheduling preserves initial/trailing silence and loops without timers', () => {
    let playing = false;
    let resets = 0;
    const synth = {
        stopAll: () => {
            playing = false;
        },
        reset: () => resets++,
        processMessage: (message) => {
            playing = message[0] === 0x90;
        },
        process: (left, right, start, count) => {
            left.fill(Number(playing), start, start + count);
            right.fill(Number(playing), start, start + count);
        },
    };
    const sequencer = new SampleSequencer(synth, 10);
    sequencer.play({
        events: [
            { time: 0.2, message: [0x90, 60, 100] },
            { time: 0.5, message: [0x80, 60, 0] },
        ],
        duration: 1,
    });
    const left = new Float32Array(24);
    const right = new Float32Array(24);
    sequencer.render(left, right);
    assert.deepEqual(
        [...left],
        [0, 0, 1, 1, 1, 0, 0, 0, 0, 0, 0, 0, 1, 1, 1, 0, 0, 0, 0, 0, 0, 0, 1, 1],
    );
    assert.deepEqual(left, right);
    assert.equal(resets, 1);
    sequencer.stop();
    sequencer.render(left, right);
    assert.ok(left.every((value) => value === 0));
    assert.equal(sequencer.playing, false);
});

for (const filename of ['GeneralUser-GS.sf2', 'GeneralUser-GS-optimized.sf2']) {
    test(`${filename} renders music and releases voices between songs`, async () => {
        const bank = await readFile(new URL(`../src/assets/audio/${filename}`, import.meta.url));
        const data = bank.buffer.slice(bank.byteOffset, bank.byteOffset + bank.byteLength);
        const engine = new MusicEngine(data, 44100);
        const song = decodeMidi(await bytes('TIM.MID'));
        const left = new Float32Array(128);
        const right = new Float32Array(128);
        try {
            let energy = 0;
            engine.sequencer.play(song);
            for (let frame = 0; frame < 44100 * 3; frame += 128) {
                engine.sequencer.render(left, right);
                energy += left.reduce((sum, value) => sum + value * value, 0);
                assert.ok(engine.synth.voiceCount <= 128);
            }
            assert.ok(Math.sqrt(energy / (44100 * 3)) > 0.001);
            for (let change = 0; change < 80; change++) {
                engine.sequencer.play(song);
                engine.sequencer.render(left, right);
                engine.sequencer.stop();
                assert.equal(engine.synth.voiceCount, 0);
            }
        } finally {
            engine.dispose();
        }
    });
}

test('the optimized bank matches its verified source and soundtrack manifest', async () => {
    const base = new URL('../src/assets/audio/', import.meta.url);
    const report = JSON.parse(await readFile(new URL('GeneralUser-GS-optimized.sf2.json', base)));
    const digest = (data) => createHash('sha256').update(data).digest('hex');
    const source = await readFile(new URL('GeneralUser-GS.sf2', base));
    const optimized = await readFile(new URL('GeneralUser-GS-optimized.sf2', base));
    const originalHash = '9575028c7a1f589f5770fccc8cff2734566af40cd26ed836944e9a5152688cfe';
    assert.equal(digest(source), originalHash, 'The original bank must remain unmodified');
    assert.equal(report.source.sha256, originalHash);
    assert.equal(digest(optimized), report.subset.sha256);
    assert.equal(optimized.byteLength, report.subset.bytes);
    assert.ok(optimized.byteLength < source.byteLength);
    assert.equal(report.validation.passed, true);
    assert.ok(report.validation.keyVelocityCombinations > 100000);
    assert.deepEqual(
        report.songs.map((song) => song.filename),
        Object.values(MUSIC_FILES),
    );
    for (const song of report.songs)
        assert.equal(digest(await bytes(song.filename)), song.sha256, song.filename);
});
