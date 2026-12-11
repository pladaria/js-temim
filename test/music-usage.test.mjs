import assert from 'node:assert/strict';
import test from 'node:test';
import { analyzeMusic, analyzeSong, mergeKeys } from '../scripts/lib/music-usage.mjs';

const song = (...messages) => ({ events: messages.map((message) => ({ time: 0, message })) });

test('instrument analysis tracks program changes, default programs and positive note-ons', () => {
    const result = analyzeSong(
        song(
            [0x90, 60, 100],
            [0xc0, 30],
            [0x90, 64, 80],
            [0x90, 64, 120],
            [0x90, 65, 0],
            [0x80, 60, 64],
            [0xc0, 40],
        ),
    );
    assert.equal(result.notes, 3);
    assert.deepEqual([...result.presets.keys()], ['melodic:0:0:0', 'melodic:0:0:30']);
    assert.deepEqual(
        result.presets.get('melodic:0:0:30').keys,
        new Map([[64, new Set([80, 120])]]),
    );
    assert.equal(analyzeSong(song([0x90, 60, 100])).presets.has('melodic:0:0:0'), true);
});

test('percussion remains separate from melodic programs on other channels', () => {
    const result = analyzeSong(song([0xc1, 25], [0x91, 60, 100], [0xc9, 1], [0x99, 38, 90]));
    assert.equal(result.presets.get('melodic:0:0:25').patch.isGMGSDrum, false);
    assert.equal(result.presets.get('drum:0:0:1').patch.isGMGSDrum, true);
});

test('combining songs retains every note and velocity required by shared presets', () => {
    const keys = new Map([[60, new Set([80])]]);
    mergeKeys(
        keys,
        new Map([
            [60, new Set([100])],
            [64, new Set([90])],
        ]),
    );
    assert.deepEqual(
        keys,
        new Map([
            [60, new Set([80, 100])],
            [64, new Set([90])],
        ]),
    );
});

test('unknown patch remapping is rejected instead of silently omitting required samples', () => {
    for (const message of [
        [0xf0, 0x7e, 0x7f, 9, 1, 0xf7],
        [0xb0, 0, 1],
        [0xb0, 101, 0],
    ])
        assert.throws(() => analyzeSong(song(message)), /analysis/);
});

test('all 21 songs use 38 melodic programs and two drum program requests', async () => {
    const analysis = await analyzeMusic();
    assert.equal(analysis.songs.length, 21);
    assert.equal(analysis.presets.size, 40);
    assert.equal([...analysis.presets.values()].filter((p) => p.patch.isGMGSDrum).length, 2);
    assert.equal(
        analysis.songs.reduce((sum, item) => sum + item.noteOns, 0),
        45511,
    );
    assert.deepEqual(
        [...new Set(analysis.songs.flatMap((item) => item.controllers))].sort((a, b) => a - b),
        [1, 7, 10, 64],
    );
});
