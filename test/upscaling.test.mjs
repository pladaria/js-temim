import assert from 'node:assert/strict';
import test from 'node:test';
import { RasterCache } from '../src/graphics/scaling/cache.mjs';
import {
    SCALING_ALGORITHMS,
    resolveScalingAlgorithm,
} from '../src/graphics/scaling/algorithms.mjs';
import { SpriteRenderer } from '../src/graphics/sprites.mjs';
import { TemimApp } from '../src/app.mjs';
import { SaveStore } from '../src/storage.mjs';
import { configuration } from '../src/configuration.mjs';

const image = (width, height, colors) => ({
    width,
    height,
    rgba: new Uint8ClampedArray(colors.flat()),
});

function recordingCache(algorithm = 'xbrz4x') {
    const created = [];
    const cache = new RasterCache(algorithm, (pixels) => {
        const surface = { ...pixels };
        created.push(surface);
        return surface;
    });
    return { cache, created };
}

test('cache retains one surface per source and algorithm across repeated menu changes', () => {
    const { cache, created } = recordingCache();
    const source = image(1, 1, [[123, 45, 67, 255]]);
    const filtered = cache.get(source);
    assert.equal(filtered.width, 4);
    assert.equal(cache.get(source), filtered);
    assert.equal(created.length, 1);
    cache.setAlgorithm('original');
    const original = cache.get(source);
    assert.equal(original.width, 1);
    assert.deepEqual(original.rgba, source.rgba);
    for (let i = 0; i < 10; i++) {
        cache.setAlgorithm('xbrz4x');
        assert.equal(cache.get(source), filtered);
        cache.setAlgorithm('original');
        assert.equal(cache.get(source), original);
    }
    assert.equal(created.length, 2);
});

test('frames are filtered independently and resource aliases share their cached copy', () => {
    const { cache, created } = recordingCache();
    const shape = {
        bitmap: image(2, 1, [
            [255, 0, 0, 255],
            [0, 0, 255, 255],
        ]),
        frames: [
            { x: 0, y: 0, width: 1, height: 1 },
            { x: 1, y: 0, width: 1, height: 1 },
        ],
    };
    const left = cache.frame(shape, 0);
    const right = cache.frame(shape, 1);
    assert.equal(cache.frame(shape, 0), left);
    assert.equal(cache.frame(shape, 1), right);
    assert.equal(created.length, 2);
    assert.deepEqual(left.rgba, new Uint8ClampedArray(Array(16).fill([255, 0, 0, 255]).flat()));
    assert.deepEqual(right.rgba, new Uint8ClampedArray(Array(16).fill([0, 0, 255, 255]).flat()));
});

test('prepared interface canvases are read only once and can use every registered scaler', () => {
    const { cache } = recordingCache();
    let reads = 0;
    const source = {
        width: 1,
        height: 1,
        getContext: () => ({
            getImageData: () => {
                reads++;
                return { data: new Uint8ClampedArray([80, 90, 100, 255]) };
            },
        }),
    };
    for (const algorithm of SCALING_ALGORITHMS) {
        cache.setAlgorithm(algorithm.id);
        const first = cache.get(source);
        assert.equal(cache.get(source), first);
    }
    assert.equal(reads, 1);
});

test('scaled frames retain logical placement, flips, crops and destination sizes', () => {
    const shape = {
        bitmap: image(2, 1, [
            [255, 0, 0, 255],
            [0, 0, 255, 255],
        ]),
        frames: [{ x: 0, y: 0, width: 2, height: 1 }],
    };
    const calls = [];
    const context = Object.fromEntries(
        ['save', 'restore', 'translate', 'scale', 'drawImage'].map((key) => [
            key,
            (...args) => calls.push([key, ...args]),
        ]),
    );
    const renderer = new SpriteRenderer(context, { shape: () => shape });
    renderer.rasters = recordingCache().cache;
    renderer.frame(0, 0, 10.4, 20.4, { flipX: true, width: 6, height: 3 });
    assert.deepEqual(
        calls.map(([key, ...args]) =>
            key === 'drawImage' ? [key, ...args.slice(1)] : [key, ...args],
        ),
        [['save'], ['translate', 16, 20], ['scale', -1, 1], ['drawImage', 0, 0, 6, 3], ['restore']],
    );
    assert.equal(calls.find(([key]) => key === 'drawImage')[1].width, 8);
    renderer.frameRegion(0, 0, { x: 1, y: 0, width: 1, height: 1 }, 4, 5, 6, 7);
    assert.deepEqual(calls.at(-1).slice(2), [4, 0, 4, 4, 4, 5, 6, 7]);
});

test('xBRZ defaults on; saved choices persist without replacing the cache', async () => {
    assert.equal(configuration.scalingAlgorithm, 'xbrz4x');
    let saved;
    const storage = {
        getItem: () =>
            JSON.stringify({ version: 1, preferences: { scalingAlgorithm: 'original' } }),
        setItem: (key, value) => {
            saved = JSON.parse(value);
        },
    };
    const app = Object.create(TemimApp.prototype);
    app.options = configuration;
    app.save = new SaveStore(storage);
    app.sprites = { rasters: recordingCache().cache };
    const cache = app.sprites.rasters;
    let drawn = 0;
    app.draw = () => {
        drawn++;
    };
    assert.equal(app.scalingAlgorithm, 'original');
    await app.setScalingAlgorithm('xbrz4x');
    assert.equal(saved.preferences.scalingAlgorithm, 'xbrz4x');
    assert.equal(app.scalingAlgorithm, 'xbrz4x');
    assert.equal(cache.algorithm, 'xbrz4x');
    assert.equal(app.sprites.rasters, cache);
    assert.equal(drawn, 1);
    assert.equal(resolveScalingAlgorithm('unknown', 'original'), 'original');
});

test('prewarming fills all animation frames and composite images in yielding batches', async () => {
    const { cache, created } = recordingCache();
    const shape = {
        bitmap: image(2, 1, [
            [10, 20, 30, 255],
            [40, 50, 60, 255],
        ]),
        frames: [
            { x: 0, y: 0, width: 1, height: 1 },
            { x: 1, y: 0, width: 1, height: 1 },
        ],
    };
    const composite = image(1, 1, [[70, 80, 90, 255]]);
    let batches = 0;
    assert.equal(
        await cache.prewarm([shape], {
            sources: [composite],
            budget: 0,
            yieldControl: async () => {
                batches++;
            },
        }),
        true,
    );
    assert.equal(batches, 3);
    assert.equal(created.length, 3);
    for (const index of shape.frames.keys()) cache.frame(shape, index);
    cache.get(composite);
    assert.equal(created.length, 3, 'First visible animation must reuse the prepared surfaces');
    await cache.prewarm([shape], { sources: [composite] });
    assert.equal(created.length, 3, 'Preparing the same variant must keep the existing cache');
});

test('changing algorithms or disposing cancels prewarming before the next image', async () => {
    const shape = {
        bitmap: image(2, 1, [
            [10, 20, 30, 255],
            [40, 50, 60, 255],
        ]),
        frames: [
            { x: 0, y: 0, width: 1, height: 1 },
            { x: 1, y: 0, width: 1, height: 1 },
        ],
    };
    const { cache, created } = recordingCache();
    assert.equal(
        await cache.prewarm([shape], {
            budget: 0,
            yieldControl: async () => cache.setAlgorithm('original'),
        }),
        false,
    );
    assert.equal(created.length, 1);
    assert.equal(created[0].width, 4);
    await cache.prewarm([shape]);
    assert.equal(created.length, 3);
    assert.equal(created[1].width, 1);
    assert.equal(created[2].width, 1);
    cache.setAlgorithm('xbrz4x');
    await cache.prewarm([shape]);
    assert.equal(created.length, 4, 'Switching back must preserve frames already prepared');
    const controller = new AbortController();
    const other = recordingCache();
    assert.equal(
        await other.cache.prewarm([shape], {
            signal: controller.signal,
            budget: 0,
            yieldControl: async () => controller.abort(),
        }),
        false,
    );
    assert.equal(other.created.length, 1);
});

test('the latest preparation alone releases the simulation clock', async () => {
    const pending = [];
    const app = Object.assign(Object.create(TemimApp.prototype), {
        resources: { shapes: new Map([[1, {}]]) },
        ui: { preparedImages: () => [] },
        sprites: { rasters: { prewarm: () => new Promise((resolve) => pending.push(resolve)) } },
        abort: new AbortController(),
        graphicsGeneration: 0,
        graphicsLoading: false,
        lastFrame: 123,
    });
    const first = app.prepareGraphics();
    const second = app.prepareGraphics();
    assert.equal(app.graphicsLoading, true);
    pending[0](false);
    await first;
    assert.equal(app.graphicsLoading, true, 'An obsolete preparation must not resume physics');
    pending[1](true);
    await second;
    assert.equal(app.graphicsLoading, false);
    assert.equal(app.lastFrame, null, 'Preparation time must not accumulate as simulation steps');
    app.graphicsLoading = true;
    app.lastFrame = 123;
    const request = globalThis.requestAnimationFrame;
    let scheduled = 0;
    globalThis.requestAnimationFrame = () => ++scheduled;
    try {
        app.frame(9999);
        assert.equal(scheduled, 1);
        assert.equal(app.lastFrame, null);
    } finally {
        if (request) globalThis.requestAnimationFrame = request;
        else delete globalThis.requestAnimationFrame;
    }
});
