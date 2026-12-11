// Advance from rendered samples, never a main-thread timer. Keep the original
// MIDI tempo, initial silence and end-of-track silence at every loop boundary.
export class SampleSequencer {
    constructor(synth, sampleRate) {
        this.synth = synth;
        this.sampleRate = sampleRate;
        this.silenceLeft = new Float32Array(128);
        this.silenceRight = new Float32Array(128);
        this.stop();
    }

    play(song, { loop = true } = {}) {
        this.stop();
        this.synth.reset('gm');
        this.events = song.events.map((event) => ({
            frame: Math.round(event.time * this.sampleRate),
            message: event.message,
        }));
        this.durationFrames = Math.round(song.duration * this.sampleRate);
        this.loop = loop;
        this.position = 0;
        this.index = 0;
        this.elapsedFrames = 0;
        this.playing = this.durationFrames > 0;
    }

    stop() {
        this.playing = false;
        this.synth.stopAll(true);
        // SpessaSynth retires stopped voices on the next render quantum.
        this.silenceLeft.fill(0);
        this.silenceRight.fill(0);
        this.synth.process(this.silenceLeft, this.silenceRight, 0, 128);
    }

    render(left, right) {
        left.fill(0);
        right.fill(0);
        let offset = 0;
        while (this.playing && offset < left.length) {
            while (
                this.index < this.events.length &&
                this.events[this.index].frame <= this.position
            ) {
                this.synth.processMessage(this.events[this.index++].message);
            }
            if (this.position >= this.durationFrames) {
                if (!this.loop) {
                    this.stop();
                    break;
                }
                this.position = 0;
                this.index = 0;
                continue;
            }
            const boundary = Math.min(
                this.durationFrames,
                this.events[this.index]?.frame ?? this.durationFrames,
            );
            const count = Math.min(left.length - offset, boundary - this.position);
            this.synth.process(left, right, offset, count);
            offset += count;
            this.position += count;
            this.elapsedFrames += count;
        }
    }
}
