import { MusicEngine } from './music-engine.mjs';

class SoundFontProcessor extends AudioWorkletProcessor {
    constructor() {
        super();
        this.engine = null;
        this.disposed = false;
        this.statusFrames = 0;
        this.port.onmessage = ({ data }) => {
            try {
                if (data.type === 'initialize') {
                    this.engine = new MusicEngine(data.bank, sampleRate);
                } else if (data.type === 'play') {
                    this.engine.sequencer.play(data.song);
                } else if (data.type === 'stop') {
                    this.engine?.sequencer.stop();
                } else if (data.type === 'dispose') {
                    this.engine?.dispose();
                    this.engine = null;
                    this.disposed = true;
                }
                this.port.postMessage({
                    id: data.id,
                    metrics: {
                        voices: this.engine?.synth.voiceCount ?? 0,
                        time: (this.engine?.sequencer.elapsedFrames ?? 0) / sampleRate,
                    },
                });
            } catch (error) {
                this.port.postMessage({ id: data.id, error: error.message });
            }
        };
    }

    process(_inputs, outputs) {
        if (this.disposed) return false;
        const [left, right] = outputs[0];
        if (this.engine?.sequencer.playing) this.engine.sequencer.render(left, right);
        this.statusFrames += left.length;
        if (this.statusFrames >= sampleRate / 4) {
            this.statusFrames = 0;
            this.port.postMessage({
                status: {
                    voices: this.engine?.synth.voiceCount ?? 0,
                    time: (this.engine?.sequencer.elapsedFrames ?? 0) / sampleRate,
                },
            });
        }
        return true;
    }
}

registerProcessor('temim-soundfont', SoundFontProcessor);
