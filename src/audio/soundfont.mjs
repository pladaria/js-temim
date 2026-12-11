const SOUNDFONT_URL = new URL('../assets/audio/GeneralUser-GS-optimized.sf2', import.meta.url);
const WORKLET_URL = new URL('./music-worklet.mjs', import.meta.url);
const WORKER_URL = new URL('./music-worker.mjs', import.meta.url);

export class SoundFontMusic {
    constructor(context, destination) {
        this.context = context;
        this.destination = destination;
        this.disposed = false;
        this.error = null;
        this.abort = new AbortController();
        this.pending = new Map();
        this.nextId = 0;
        this.generation = 0;
        this.status = { voices: 0, time: 0 };
        this.mode = context.audioWorklet ? 'worklet' : 'worker';
        this.ready = this.initialize().catch((error) => {
            if (this.disposed) return;
            this.error = error;
            throw error;
        });
    }

    async initialize() {
        const response = await fetch(SOUNDFONT_URL, { signal: this.abort.signal });
        if (!response.ok) throw new Error(`Could not load SoundFont: ${response.status}`);
        const bank = await response.arrayBuffer();
        if (this.disposed) return;
        if (this.mode === 'worklet') {
            await this.context.audioWorklet.addModule(WORKLET_URL);
            if (this.disposed) return;
            this.node = new AudioWorkletNode(this.context, 'temim-soundfont', {
                numberOfInputs: 0,
                numberOfOutputs: 1,
                outputChannelCount: [2],
            });
            this.node.addEventListener('processorerror', () =>
                this.fail(new Error('SoundFont audio processor failed')),
            );
            this.port = this.node.port;
            this.node.connect(this.destination);
        } else {
            this.worker = new Worker(WORKER_URL, { type: 'module' });
            this.worker.addEventListener('error', (event) =>
                this.fail(new Error(event.message || 'SoundFont music worker failed')),
            );
            this.port = this.worker;
        }
        this.port.onmessage = ({ data }) => {
            if (data.status) {
                this.status = data.status;
                return;
            }
            const request = this.pending.get(data.id);
            if (!request) return;
            this.pending.delete(data.id);
            if (data.error) request.reject(new Error(data.error));
            else request.resolve(data);
        };
        await this.request('initialize', { bank, sampleRate: this.context.sampleRate }, [bank]);
    }

    fail(error) {
        if (this.disposed) return;
        this.error = error;
        for (const request of this.pending.values()) request.reject(error);
        this.pending.clear();
        console.warn('Could not render MIDI:', error);
    }

    request(type, data = {}, transfer = []) {
        if (this.disposed) return Promise.resolve(null);
        if (this.error) return Promise.reject(this.error);
        return new Promise((resolve, reject) => {
            const id = ++this.nextId;
            this.pending.set(id, { type, resolve, reject });
            try {
                this.port.postMessage({ type, id, ...data }, transfer);
            } catch (error) {
                this.pending.delete(id);
                reject(error);
            }
        });
    }

    async play(song) {
        const generation = ++this.generation;
        const result = await this.request('play', { song });
        if (this.disposed || generation !== this.generation || !result) return;
        if (this.mode === 'worker') {
            const buffer = this.context.createBuffer(
                2,
                result.left.length,
                this.context.sampleRate,
            );
            buffer.copyToChannel(result.left, 0);
            buffer.copyToChannel(result.right, 1);
            this.voice = this.context.createBufferSource();
            this.voice.buffer = buffer;
            this.voice.loop = true;
            this.voice.connect(this.destination);
            this.voice.start();
        }
    }

    stop() {
        this.generation++;
        if (this.voice) {
            this.voice.stop();
            this.voice.disconnect();
            this.voice = null;
        }
        // A cancelled worker render will never reply; release its waiting callers now.
        for (const [id, request] of this.pending) {
            if (request.type === 'play') {
                request.resolve(null);
                this.pending.delete(id);
            }
        }
        if (this.port && !this.disposed) this.port.postMessage({ type: 'stop' });
    }

    dispose() {
        if (this.disposed) return;
        this.stop();
        this.disposed = true;
        this.abort.abort();
        for (const request of this.pending.values()) request.resolve(null);
        this.pending.clear();
        if (this.port) this.port.postMessage({ type: 'dispose' });
        this.node?.disconnect();
        this.node?.port.close();
        this.worker?.terminate();
    }
}
