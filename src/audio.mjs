import { EFFECT_IDS, MUSIC_FILES, VOLUME_STEPS } from './data/audio.mjs';
import { decodeSound } from './audio/pcm.mjs';
import { decodeMidi } from './audio/midi.mjs';
import { SoundFontMusic } from './audio/soundfont.mjs';

export class AudioBackend {
    constructor(resources, preferences = {}) {
        this.resources = resources;
        this.preferences = { ...preferences };
        this.context = null;
        this.effects = new Map();
        this.songs = new Map();
        this.selectedMusic = null;
        this.musicGeneration = 0;
        this.currentEffect = null;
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

    // 1038:1863 / 1030:01bc use one digital channel; a new effect replaces the previous one.
    playEffect(id) {
        if (!this.context || this.preferences.soundOn === false || this.disposed) return;
        const resourceId = id < 1001 ? EFFECT_IDS[id] : id;
        if (!resourceId) return;
        if (!this.effects.has(resourceId)) {
            const decoded = decodeSound(this.resources.game.get('SND', resourceId).data);
            const buffer = this.context.createBuffer(1, decoded.samples.length, decoded.sampleRate);
            buffer.copyToChannel(decoded.samples, 0);
            this.effects.set(resourceId, buffer);
        }
        this.stopEffects();
        const voice = this.context.createBufferSource();
        voice.buffer = this.effects.get(resourceId);
        voice.connect(this.effectsGain);
        this.currentEffect = voice;
        voice.onended = () => {
            voice.disconnect();
            if (this.currentEffect === voice) this.currentEffect = null;
        };
        voice.start();
    }

    stopEffect(_id) {
        this.stopEffects();
    }

    stopEffects() {
        this.currentEffect?.stop();
        this.currentEffect = null;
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
