import { MusicEngine } from './music-engine.mjs';

// Non-secure LAN origins do not expose AudioWorklet. Render a single active
// song off the main thread, then let an AudioBufferSource keep its exact tempo.
let engine;
let generation = 0;
self.onmessage = async ({ data }) => {
    const current = ++generation;
    try {
        if (data.type === 'initialize') {
            engine = new MusicEngine(data.bank, data.sampleRate);
        } else if (data.type === 'play') {
            engine.sequencer.play(data.song, { loop: false });
            const length = engine.sequencer.durationFrames;
            const left = new Float32Array(length);
            const right = new Float32Array(length);
            const blockLeft = new Float32Array(128);
            const blockRight = new Float32Array(128);
            for (let offset = 0; offset < length; offset += 128) {
                if (current !== generation) return;
                engine.sequencer.render(blockLeft, blockRight);
                const count = Math.min(128, length - offset);
                left.set(blockLeft.subarray(0, count), offset);
                right.set(blockRight.subarray(0, count), offset);
                // Yield so screen changes can cancel a render before it fills a song buffer.
                if (offset % 131072 === 0) await new Promise((resolve) => setTimeout(resolve, 0));
            }
            if (current !== generation) return;
            self.postMessage({ id: data.id, left, right }, [left.buffer, right.buffer]);
            return;
        } else if (data.type === 'stop') {
            engine?.sequencer.stop();
        }
        self.postMessage({ id: data.id });
    } catch (error) {
        self.postMessage({ id: data.id, error: error.message });
    }
};
