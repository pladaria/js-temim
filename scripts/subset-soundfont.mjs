import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { dirname, resolve } from 'node:path';
import { GeneratorTypes, SoundBankLoader, SpessaLog } from 'spessasynth_core';
import {
    analyzeMusic,
    arrayBuffer,
    mergeKeys,
    patchKey,
    sha256,
    sorted,
} from './lib/music-usage.mjs';

const [input, output, mode = 'presets'] = process.argv.slice(2);
if (!input || !output || !['presets', 'notes'].includes(mode))
    throw new Error(
        'Usage: node scripts/subset-soundfont.mjs INPUT.sf2 OUTPUT.sf2 [presets|notes]',
    );
if (resolve(input) === resolve(output)) throw new Error('The output must not overwrite the source');
SpessaLog.setLogLevel(false, false, false);
const source = await readFile(input);
const bank = SoundBankLoader.fromArrayBuffer(arrayBuffer(source));
const analysis = await analyzeMusic();
const resolved = new Map();
const fallback = [];
for (const usage of analysis.presets.values()) {
    const preset = bank.getPreset(usage.patch, 'gm');
    if (!preset) throw new Error(`Missing preset ${patchKey(usage.patch)}`);
    if (!resolved.has(preset)) resolved.set(preset, new Map());
    mergeKeys(resolved.get(preset), usage.keys);
    if (patchKey(preset) !== patchKey(usage.patch))
        fallback.push({ requested: patchKey(usage.patch), resolved: patchKey(preset) });
}
const counts = (soundBank) => ({
    presets: soundBank.presets.length,
    instruments: soundBank.instruments.length,
    samples: soundBank.samples.length,
});
const before = counts(bank);
const sampleHashes = new WeakMap();
function sampleIdentity(sample) {
    if (sampleHashes.has(sample)) return sampleHashes.get(sample);
    const pcm = sample.getAudioData();
    const identity = {
        name: sample.name,
        rate: sample.sampleRate,
        root: sample.originalKey,
        correction: sample.pitchCorrection,
        type: sample.sampleType,
        loopStart: sample.loopStart,
        loopEnd: sample.loopEnd,
        pcm: sha256(Buffer.from(pcm.buffer, pcm.byteOffset, pcm.byteLength)),
    };
    sampleHashes.set(sample, identity);
    return identity;
}
function signature(preset, keys) {
    const hash = createHash('sha256');
    let combinations = 0;
    for (const key of sorted(keys.keys())) {
        // Keep every velocity layer for each played key, not just the observed velocities.
        for (let velocity = 1; velocity <= 127; velocity++) {
            const voices = preset.getVoiceParameters(key, velocity).map((voice) => {
                const generators = Array.from(voice.generators);
                // Resource indices change when unused elements are removed.
                generators[GeneratorTypes.instrument] = generators[GeneratorTypes.sampleID] = 0;
                return {
                    generators,
                    modulators: voice.modulators.map((mod) => mod.toString()),
                    sample: sampleIdentity(voice.sample),
                    stereoPartner: voice.sample.linkedSample
                        ? sampleIdentity(voice.sample.linkedSample)
                        : null,
                };
            });
            hash.update(JSON.stringify([key, velocity, voices]));
            combinations++;
        }
    }
    return { sha256: hash.digest('hex'), combinations };
}
const expected = new Map();
for (const [preset, keys] of resolved) expected.set(patchKey(preset), signature(preset, keys));
for (const preset of [...bank.presets]) if (!resolved.has(preset)) bank.deletePreset(preset);

if (mode === 'notes') {
    const instruments = new Map();
    const contains = (zone, global, key) => {
        const range = zone.hasKeyRange ? zone.keyRange : global.keyRange;
        return key >= range.min && key <= range.max;
    };
    // Union the needs of every referencing preset before trimming shared instruments.
    for (const [preset, keys] of resolved) {
        for (let index = preset.zones.length - 1; index >= 0; index--) {
            const zone = preset.zones[index];
            const needed = sorted(keys.keys()).filter((key) =>
                contains(zone, preset.globalZone, key),
            );
            if (!needed.length) {
                preset.deleteZone(index);
                continue;
            }
            if (!instruments.has(zone.instrument)) instruments.set(zone.instrument, new Set());
            for (const key of needed) instruments.get(zone.instrument).add(key);
        }
    }
    for (const [instrument, keys] of instruments) {
        for (let index = instrument.zones.length - 1; index >= 0; index--)
            if (
                ![...keys].some((key) =>
                    contains(instrument.zones[index], instrument.globalZone, key),
                )
            )
                instrument.deleteZone(index, true);
    }
}
bank.removeUnusedElements();
bank.flush();
const binary = bank.writeSF2({ software: 'js-temim SoundFont subset / SpessaSynth 4.4.16' });
// Validate the file after serialization, including sample PCM, stereo links, loop points,
// generators and modulators for every played key at all 127 nonzero velocities.
const result = SoundBankLoader.fromArrayBuffer(binary);
let combinations = 0;
for (const [preset, keys] of resolved) {
    const actual = result.getPreset(preset, 'gm');
    assert.equal(patchKey(actual), patchKey(preset));
    const check = signature(actual, keys);
    assert.deepEqual(check, expected.get(patchKey(preset)), `Sound changed: ${preset.name}`);
    combinations += check.combinations;
}
const presets = [...resolved].map(([preset, keys]) => ({
    patch: patchKey(preset),
    name: preset.name,
    program: preset.program,
    gmProgram: preset.program + 1,
    drums: preset.isGMGSDrum,
    keys: sorted(keys.keys()),
    noteVelocityCombinations: [...keys.values()].reduce((sum, values) => sum + values.size, 0),
}));
const names = new Map(
    [...analysis.presets].map(([key, usage]) => [key, bank.getPreset(usage.patch, 'gm').name]),
);
const report = {
    mode,
    source: { filename: input, bytes: source.byteLength, sha256: sha256(source), ...before },
    subset: {
        filename: output,
        bytes: binary.byteLength,
        sha256: sha256(new Uint8Array(binary)),
        ...counts(result),
    },
    reductionPercent: 100 * (1 - binary.byteLength / source.byteLength),
    melodicInstruments: presets.filter((preset) => !preset.drums).length,
    drumKits: presets.filter((preset) => preset.drums).length,
    fallback,
    validation: { passed: true, keyVelocityCombinations: combinations },
    presets,
    songs: analysis.songs.map((song) => ({
        ...song,
        instruments: song.presets.map((patch) => names.get(patch)),
    })),
};
await mkdir(dirname(resolve(output)), { recursive: true });
await writeFile(output, new Uint8Array(binary));
await writeFile(`${output}.json`, `${JSON.stringify(report, null, 4)}\n`);
console.log(
    JSON.stringify(
        {
            sourceBytes: source.byteLength,
            subsetBytes: binary.byteLength,
            reductionPercent: report.reductionPercent,
            melodicInstruments: report.melodicInstruments,
            drumKits: report.drumKits,
            ...report.validation,
            output,
        },
        null,
        4,
    ),
);
