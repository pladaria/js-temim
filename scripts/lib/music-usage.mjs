import { createHash } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { decodeMidi } from '../../src/audio/midi.mjs';
import { MUSIC_FILES } from '../../src/data/audio.mjs';

export const patchKey = (patch) =>
    `${patch.isGMGSDrum ? 'drum' : 'melodic'}:${patch.bankMSB}:${patch.bankLSB}:${patch.program}`;
export const sha256 = (bytes) => createHash('sha256').update(bytes).digest('hex');
export const arrayBuffer = (bytes) =>
    bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength);
export const sorted = (values) => [...values].sort((a, b) => a - b);

// Follow the same merged event order and per-song GM reset as SampleSequencer.
// Track note-ons, not merely program changes: unplayed programs need no samples.
export function analyzeSong(song) {
    const channels = Array.from({ length: 16 }, (_, channel) => ({
        program: 0,
        bankMSB: 0,
        bankLSB: 0,
        isGMGSDrum: channel === 9,
    }));
    const presets = new Map();
    const controllers = new Set();
    let notes = 0;
    for (const { message } of song.events) {
        const [status, first, second] = message;
        if (status >= 0xf0)
            throw new Error('System-exclusive events require a separate patch-state analysis');
        const command = status & 0xf0;
        const channel = channels[status & 15];
        if (command === 0xc0) channel.program = first;
        if (command === 0xb0) {
            controllers.add(first);
            // Refuse bank changes and key remapping rather than silently making a wrong subset.
            if (![1, 7, 10, 64].includes(first))
                throw new Error(`Unsupported controller in SoundFont subset analysis: ${first}`);
        }
        if (command !== 0x90 || second === 0) continue;
        const key = patchKey(channel);
        if (!presets.has(key))
            presets.set(key, { patch: { ...channel }, keys: new Map(), notes: 0 });
        const usage = presets.get(key);
        if (!usage.keys.has(first)) usage.keys.set(first, new Set());
        usage.keys.get(first).add(second);
        usage.notes++;
        notes++;
    }
    return { presets, controllers: sorted(controllers), notes };
}

export function mergeKeys(target, source) {
    for (const [key, velocities] of source) {
        if (!target.has(key)) target.set(key, new Set());
        for (const velocity of velocities) target.get(key).add(velocity);
    }
}

export async function analyzeMusic(directory = new URL('../../win31/', import.meta.url)) {
    const presets = new Map();
    const songs = [];
    for (const filename of Object.values(MUSIC_FILES)) {
        const bytes = await readFile(new URL(filename, directory));
        const midi = decodeMidi(bytes);
        const usage = analyzeSong(midi);
        for (const [key, entry] of usage.presets) {
            if (!presets.has(key))
                presets.set(key, { patch: entry.patch, keys: new Map(), notes: 0 });
            const combined = presets.get(key);
            mergeKeys(combined.keys, entry.keys);
            combined.notes += entry.notes;
        }
        songs.push({
            filename,
            sha256: sha256(bytes),
            durationSeconds: midi.duration,
            noteOns: usage.notes,
            controllers: usage.controllers,
            presets: [...usage.presets.keys()],
        });
    }
    return { presets, songs };
}
