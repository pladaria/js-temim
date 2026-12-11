import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import { scaleXBRZ4x } from '../src/vendor/xbrz4x.mjs';
import { RasterCache } from '../src/graphics/scaling/cache.mjs';
import { scalingAlgorithm } from '../src/graphics/scaling/algorithms.mjs';
import { TemimApp } from '../src/app.mjs';
import { SaveStore } from '../src/storage.mjs';
import { configuration } from '../src/configuration.mjs';

const reference = JSON.parse(
    await readFile(new URL('./fixtures/xbrz-reference.json', import.meta.url)),
);

test('xBRZ 4x matches the original C++ 1.9 output for all opaque and alpha fixtures', () => {
    for (const fixture of reference.cases) {
        const rgba = Uint8ClampedArray.from(
            [...fixture.indices].flatMap((index) => {
                const color = reference.palette[Number(index)];
                return [(color >>> 16) & 255, (color >>> 8) & 255, color & 255, color >>> 24];
            }),
        );
        const before = rgba.slice();
        const output = scaleXBRZ4x({ ...fixture, rgba });
        assert.deepEqual([output.width, output.height], [fixture.width * 4, fixture.height * 4]);
        assert.equal(
            createHash('sha256').update(output.rgba).digest('hex'),
            fixture.sha256,
            fixture.name,
        );
        assert.deepEqual(rgba, before, 'Immutable source pixels');
    }
});

test('xBRZ 4x smooths transparent diagonals without tinting them with hidden palette RGB', () => {
    const green = [37, 203, 61, 255];
    const transparent = [255, 0, 255, 0];
    const rgba = new Uint8ClampedArray(
        [green, transparent, transparent, green, green, transparent, green, green, green].flat(),
    );
    const output = scaleXBRZ4x({ width: 3, height: 3, rgba });
    let antialiased = 0;
    for (let index = 0; index < output.rgba.length; index += 4) {
        const alpha = output.rgba[index + 3];
        if (alpha) assert.deepEqual([...output.rgba.subarray(index, index + 3)], green.slice(0, 3));
        if (alpha > 0 && alpha < 255) antialiased++;
    }
    assert.ok(antialiased > 0);
    const black = rgba.slice();
    for (let index = 0; index < black.length; index += 4) {
        if (!black[index + 3]) black.fill(0, index, index + 3);
    }
    assert.deepEqual(output.rgba, scaleXBRZ4x({ width: 3, height: 3, rgba: black }).rgba);
});

test('switching between both algorithms preserves each isolated frame surface', () => {
    let allocations = 0;
    const cache = new RasterCache('xbrz4x', (pixels) => {
        allocations++;
        return pixels;
    });
    const shape = {
        bitmap: {
            width: 2,
            height: 1,
            rgba: new Uint8ClampedArray([255, 0, 0, 255, 0, 0, 255, 255]),
        },
        frames: [
            { x: 0, y: 0, width: 1, height: 1 },
            { x: 1, y: 0, width: 1, height: 1 },
        ],
    };
    const variants = new Map();
    for (const id of ['original', 'xbrz4x']) {
        cache.setAlgorithm(id);
        const red = cache.frame(shape, 0);
        const blue = cache.frame(shape, 1);
        for (let pixel = 0; pixel < red.width * red.height; pixel++) {
            assert.deepEqual([...red.rgba.subarray(pixel * 4, pixel * 4 + 4)], [255, 0, 0, 255]);
            assert.deepEqual([...blue.rgba.subarray(pixel * 4, pixel * 4 + 4)], [0, 0, 255, 255]);
        }
        variants.set(id, [red, blue]);
    }
    for (let iteration = 0; iteration < 10; iteration++) {
        for (const [id, frames] of variants) {
            cache.setAlgorithm(id);
            assert.equal(cache.frame(shape, 0), frames[0]);
            assert.equal(cache.frame(shape, 1), frames[1]);
        }
    }
    assert.equal(allocations, 4);
    assert.equal(scalingAlgorithm('xbrz4x').scale, scaleXBRZ4x);
});

test('saved xBRZ choice survives reload and is the fresh-save default', () => {
    let serialized = null;
    const storage = {
        getItem: () => serialized,
        setItem: (key, value) => {
            serialized = value;
        },
    };
    const app = Object.create(TemimApp.prototype);
    app.options = configuration;
    app.save = new SaveStore(storage);
    app.sprites = { rasters: new RasterCache() };
    app.draw = () => {};
    assert.equal(app.scalingAlgorithm, 'xbrz4x');
    app.setScalingAlgorithm('xbrz4x');
    assert.equal(app.sprites.rasters.algorithm, 'xbrz4x');
    app.save = new SaveStore(storage);
    assert.equal(app.scalingAlgorithm, 'xbrz4x');
});

test('retired filter choices fall back to xBRZ; original pixels remain selectable', () => {
    const app = Object.create(TemimApp.prototype);
    app.options = configuration;
    for (const [saved, expected] of [
        ['retired-filter', 'xbrz4x'],
        ['original', 'original'],
    ]) {
        app.save = new SaveStore({
            getItem: () => JSON.stringify({ version: 1, preferences: { scalingAlgorithm: saved } }),
        });
        assert.equal(app.scalingAlgorithm, expected);
    }
});
