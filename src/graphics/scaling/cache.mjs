import { resolveScalingAlgorithm, scalingAlgorithm } from './algorithms.mjs';

const yieldToBrowser = () => new Promise((resolve) => setTimeout(resolve, 0));

function canvasFromPixels({ width, height, rgba }) {
    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    canvas.getContext('2d').putImageData(new ImageData(rgba, width, height), 0, 0);
    return canvas;
}

// Sources are immutable decoded images or prepared canvases. Variants survive menu changes,
// but weak keys allow images and their cached copies to be collected with their resources.
export class RasterCache {
    constructor(algorithm = 'original', createSurface = canvasFromPixels) {
        this.algorithm = resolveScalingAlgorithm(algorithm);
        this.createSurface = createSurface;
        this.images = new WeakMap();
        this.frames = new WeakMap();
        this.revision = 0;
    }

    setAlgorithm(id) {
        const algorithm = resolveScalingAlgorithm(id);
        if (algorithm !== this.algorithm) this.revision++;
        this.algorithm = algorithm;
    }

    // Populate the same cache used by drawing, yielding between small batches.
    // A changed algorithm cancels an older preparation before it allocates more images.
    async prewarm(
        shapes,
        { sources = [], signal, budget = 4, yieldControl = yieldToBrowser } = {},
    ) {
        const revision = this.revision;
        const cache = this;
        function* tasks() {
            for (const shape of shapes)
                for (const index of shape.frames.keys()) yield () => cache.frame(shape, index);
            for (const source of sources) yield () => cache.get(source);
        }
        let started = performance.now();
        for (const prepare of tasks()) {
            if (signal?.aborted || revision !== this.revision) return false;
            prepare();
            if (performance.now() - started >= budget) {
                await yieldControl();
                started = performance.now();
            }
        }
        return !signal?.aborted && revision === this.revision;
    }

    get(source) {
        let entry = this.images.get(source);
        if (!entry) {
            const rgba =
                source.rgba ??
                source.getContext('2d').getImageData(0, 0, source.width, source.height).data;
            entry = {
                pixels: { width: source.width, height: source.height, rgba },
                variants: new Map(),
            };
            this.images.set(source, entry);
        }
        if (!entry.variants.has(this.algorithm)) {
            const pixels = scalingAlgorithm(this.algorithm).scale(entry.pixels);
            entry.variants.set(this.algorithm, this.createSurface(pixels));
        }
        return entry.variants.get(this.algorithm);
    }

    frame(shape, index) {
        const frame = shape.frames[index];
        let image = this.frames.get(frame);
        if (!image) {
            const { width, height, x, y } = frame;
            const rgba = new Uint8ClampedArray(width * height * 4);
            for (let row = 0; row < height; row++) {
                const start = ((y + row) * shape.bitmap.width + x) * 4;
                rgba.set(shape.bitmap.rgba.subarray(start, start + width * 4), row * width * 4);
            }
            image = { width, height, rgba };
            this.frames.set(frame, image);
        }
        // Crop before filtering: adjacent frames in an atlas must never influence each other.
        return this.get(image);
    }
}
