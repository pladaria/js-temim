import { EFFECT_IDS, MUSIC_FILES, VOLUME_STEPS } from './data/audio.mjs';
import { decodeSound } from './audio/pcm.mjs';
import { decodeMidi } from './audio/midi.mjs';
import { SoundFontMusic } from './audio/soundfont.mjs';

// Buffer one original update so display-frame jitter cannot retime digital restarts.
const EFFECT_LOOKAHEAD_SECONDS = 0.055;

export class AudioBackend {
    constructor(resources, preferences = {}) {
        this.resources = resources;
        this.preferences = { ...preferences };
        this.context = null;
        this.effects = new Map();
        this.effectLoads = new Map();
        this.pendingEffects = new Map();
        this.effectsReady = Promise.resolve();
        this.songs = new Map();
        this.selectedMusic = null;
        this.musicGeneration = 0;
        this.effectChannels = new Map();
        this.effectVoices = new Map();
        this.effectClockOrigin = null;
        this.lastEffectTime = null;
        this.disposed = false;
    }

    // Called synchronously from a user gesture, including on mobile browsers.
    unlock() {
        if (this.disposed) return;
        if (!this.context) {
            const Context = globalThis.AudioContext ?? globalThis.webkitAudioContext;
            if (!Context) return;
            this.context = new Context();
            this.effectsGain = this.context.createGain();
            this.musicGain = this.context.createGain();
            this.effectsGain.connect(this.context.destination);
            this.musicGain.connect(this.context.destination);
            this.music = new SoundFontMusic(this.context, this.musicGain);
            this.music.ready.catch((error) => {
                if (!this.disposed) console.warn('Could not initialize MIDI:', error);
            });
            this.configure(this.preferences);
            this.effectsReady = this.prepareEffects();
            this.effectsReady.catch((error) => {
                if (!this.disposed) console.warn('Could not decode additional effects:', error);
            });
            if (this.selectedMusic) this.startMusic(this.selectedMusic);
        }
        this.context.resume().catch((error) => console.warn('Could not resume audio:', error));
    }

    configure(preferences) {
        const wasEnabled = this.preferences.musicOn ?? true;
        this.preferences = { ...preferences };
        const volume = VOLUME_STEPS[Math.max(0, Math.min(6, preferences.volume ?? 4))] / 65535;
        if (this.context) {
            this.effectsGain.gain.value = preferences.soundOn === false ? 0 : volume;
            this.musicGain.gain.value = preferences.musicOn === false ? 0 : volume;
        }
        if (preferences.soundOn === false) this.stopEffects();
        if (preferences.musicOn === false) this.stopMusicVoice();
        else if (!wasEnabled && this.selectedMusic && this.context)
            this.startMusic(this.selectedMusic);
    }

    playMusic(id) {
        if (id === 0xffff || !MUSIC_FILES[id]) {
            this.stopMusic();
            return;
        }
        if (this.selectedMusic === id) return;
        this.selectedMusic = id;
        this.stopMusicVoice();
        if (this.context && this.preferences.musicOn !== false) this.startMusic(id);
    }

    async startMusic(id) {
        if (!this.context || this.preferences.musicOn === false || this.disposed) return;
        const generation = ++this.musicGeneration;
        try {
            if (!this.songs.has(id))
                this.songs.set(id, this.resources.bytes(MUSIC_FILES[id]).then(decodeMidi));
            const [song] = await Promise.all([this.songs.get(id), this.music.ready]);
            if (generation !== this.musicGeneration || this.disposed) return;
            await this.music.play(song);
        } catch (error) {
            if (this.disposed) return;
            this.songs.delete(id);
            console.warn(`Could not play original MIDI ${id}:`, error);
        }
    }

    stopMusicVoice() {
        this.musicGeneration++;
        this.music?.stop();
    }

    stopMusic() {
        this.selectedMusic = null;
        this.stopMusicVoice();
    }

    async prepareEffects() {
        if (!this.context || this.disposed) return;
        await Promise.all(
            [...(this.resources.encodedEffects?.keys() ?? [])].map((id) => this.decodeEffect(id)),
        );
    }

    decodeEffect(id) {
        if (this.effects.has(id)) return Promise.resolve(this.effects.get(id));
        if (!this.effectLoads.has(id)) {
            // decodeAudioData consumes its ArrayBuffer. Retain the encoded asset for retries.
            const bytes = this.resources.encodedEffects.get(id);
            const loading = this.context
                .decodeAudioData(bytes.slice().buffer)
                .then((buffer) => {
                    if (!this.disposed) this.effects.set(id, buffer);
                    return buffer;
                })
                .finally(() => this.effectLoads.delete(id));
            this.effectLoads.set(id, loading);
        }
        return this.effectLoads.get(id);
    }

    // Mix distinct samples. Repeated requests replace only the same effect's voice.
    playEffect(id, simulationTime, { loop = false, volume = 1, playbackRate = 1 } = {}) {
        if (!this.context || this.preferences.soundOn === false || this.disposed) return;
        if (!Number.isFinite(volume) || volume <= 0) return;
        if (!Number.isFinite(playbackRate) || playbackRate <= 0) return;
        volume = Math.min(1, volume);
        const resourceId = id < 1001 ? EFFECT_IDS[id] : id;
        if (!resourceId) return;
        if (!this.effects.has(resourceId)) {
            if (this.resources.encodedEffects?.has(resourceId)) {
                const request = { simulationTime, loop, volume, playbackRate };
                this.pendingEffects.set(resourceId, request);
                this.decodeEffect(resourceId)
                    .then(() => {
                        if (this.pendingEffects.get(resourceId) !== request) return;
                        this.pendingEffects.delete(resourceId);
                        this.playEffect(id, simulationTime, { loop, volume, playbackRate });
                    })
                    .catch((error) => {
                        if (this.pendingEffects.get(resourceId) !== request) return;
                        this.pendingEffects.delete(resourceId);
                        if (!this.disposed) console.warn('Could not decode effect:', id, error);
                    });
                return;
            }
            const decoded = decodeSound(this.resources.game.get('SND', resourceId).data);
            const buffer = this.context.createBuffer(1, decoded.samples.length, decoded.sampleRate);
            buffer.copyToChannel(decoded.samples, 0);
            this.effects.set(resourceId, buffer);
        }
        const when = this.effectTime(simulationTime);
        if (loop && this.effectChannels.get(resourceId)?.loop) return;
        if (simulationTime === undefined) this.stopEffect(id);
        this.effectChannels.get(resourceId)?.stop(when);
        const voice = this.context.createBufferSource();
        voice.buffer = this.effects.get(resourceId);
        if (playbackRate !== 1) voice.playbackRate.value = playbackRate;
        voice.loop = loop;
        if (loop) {
            voice.loopStart = 0;
            voice.loopEnd = voice.buffer.duration;
        }
        const gain = volume === 1 ? null : this.context.createGain();
        if (gain) {
            gain.gain.value = volume;
            gain.connect(this.effectsGain);
        }
        voice.connect(gain ?? this.effectsGain);
        this.effectChannels.set(resourceId, voice);
        this.effectVoices.set(voice, resourceId);
        voice.onended = () => {
            voice.disconnect();
            gain?.disconnect();
            this.effectVoices.delete(voice);
            if (this.effectChannels.get(resourceId) === voice)
                this.effectChannels.delete(resourceId);
        };
        voice.start(when);
    }

    playLoopEffect(id, simulationTime) {
        this.playEffect(id, simulationTime, { loop: true });
    }

    stopLoopEffects() {
        for (const [id, request] of this.pendingEffects)
            if (request.loop) this.pendingEffects.delete(id);
        for (const [voice, resourceId] of this.effectVoices) {
            if (!voice.loop) continue;
            voice.stop();
            this.effectVoices.delete(voice);
            if (this.effectChannels.get(resourceId) === voice)
                this.effectChannels.delete(resourceId);
        }
    }

    effectTime(simulationTime) {
        const now = this.context.currentTime;
        if (simulationTime === undefined) return now;
        // A pause, a new machine or a long stall starts a fresh audio timeline.
        if (
            this.effectClockOrigin === null ||
            simulationTime < this.lastEffectTime ||
            this.effectClockOrigin + simulationTime < now
        ) {
            this.effectClockOrigin = now + EFFECT_LOOKAHEAD_SECONDS - simulationTime;
        }
        this.lastEffectTime = simulationTime;
        return this.effectClockOrigin + simulationTime;
    }

    stopEffect(id, simulationTime) {
        if (!this.context) return;
        const resourceId = id < 1001 ? EFFECT_IDS[id] : id;
        if (!resourceId) return;
        this.pendingEffects.delete(resourceId);
        const when = this.effectTime(simulationTime);
        if (simulationTime === undefined) {
            for (const [voice, effect] of this.effectVoices)
                if (effect === resourceId) voice.stop(when);
        } else this.effectChannels.get(resourceId)?.stop(when);
        this.effectChannels.delete(resourceId);
    }

    resetEffectClock() {
        this.stopEffects();
    }

    stopEffects() {
        // Include voices already queued ahead of the visible frame.
        for (const voice of this.effectVoices.keys()) voice.stop();
        this.effectVoices.clear();
        this.effectChannels.clear();
        this.pendingEffects.clear();
        this.effectClockOrigin = null;
        this.lastEffectTime = null;
    }

    dispose() {
        if (this.disposed) return;
        this.disposed = true;
        this.stopMusic();
        this.stopEffects();
        this.music?.dispose();
        this.effectsGain?.disconnect();
        this.musicGain?.disconnect();
        this.context?.close();
    }
}
