import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import { Resources } from '../src/resources.mjs';
import { World } from '../src/game/world.mjs';
import { EnhancedSimulation } from '../src/game/enhanced-simulation.mjs';
import { PhysicsMode } from '../src/game/physics-mode.mjs';
import { Appearance, PartType, createPart } from '../src/game/parts.mjs';
import { ORIGINAL_INTERFACE } from '../src/data/interface.mjs';
import { SpriteRenderer } from '../src/graphics/sprites.mjs';
import { rasterLine, ropeCurve } from '../src/graphics/raster.mjs';
import {
    beltSegments,
    ropeDistance,
    ropeSegments,
    RopeLengths,
} from '../src/graphics/connections.mjs';

const resources = new Resources(new URL('../win31/', import.meta.url), async (url) => ({
    ok: true,
    arrayBuffer: async () => new Uint8Array(await readFile(url)).buffer,
}));
await resources.load();
const linePixels = (...ends) => {
    const pixels = [];
    rasterLine(...ends, (x, y) => pixels.push([x, y]));
    return pixels;
};

function recordingRenderer() {
    const pixels = [];
    const images = [];
    const context = {
        fillStyle: '',
        fillRect(x, y, width, height) {
            assert.equal(width, 1);
            assert.equal(height, 1);
            assert.ok(Number.isInteger(x) && Number.isInteger(y));
            pixels.push([x, y, this.fillStyle]);
        },
        stroke() {
            assert.fail('Connection drawing must never call Canvas stroke()');
        },
    };
    const renderer = new SpriteRenderer(context, resources);
    renderer.frame = (...arguments_) => images.push(arguments_);
    return { renderer, pixels, images };
}

test('GDI lines include the start, exclude the end and draw no degenerate point', () => {
    assert.deepEqual(linePixels(1, 2, 4, 2), [
        [1, 2],
        [2, 2],
        [3, 2],
    ]);
    assert.deepEqual(linePixels(4, 2, 1, 2), [
        [4, 2],
        [3, 2],
        [2, 2],
    ]);
    assert.deepEqual(linePixels(1, 2, 1, 2), []);
    assert.deepEqual(linePixels(0, 0, 4, 2), [
        [0, 0],
        [1, 0],
        [2, 1],
        [3, 1],
    ]);
    assert.deepEqual(linePixels(0, 0, 2, 4), [
        [0, 0],
        [0, 1],
        [1, 2],
        [1, 3],
    ]);
});

test('line stepping agrees with nearest-center/top-left ties in every octant', () => {
    // Independent rational equation, rather than a second incremental stepper.
    for (let dx = -17; dx <= 17; dx++)
        for (let dy = -17; dy <= 17; dy++) {
            const major = Math.max(Math.abs(dx), Math.abs(dy));
            const expected = [];
            for (let index = 0; index < major; index++) {
                const nearest = (start, delta) =>
                    Math.ceil((2 * (start * major + index * delta) - major) / (2 * major)) || 0;
                expected.push([nearest(-7, dx), nearest(3, dy)]);
            }
            assert.deepEqual(linePixels(-7, 3, -7 + dx, 3 + dy), expected, `${dx},${dy}`);
        }
});

test('clipping the emitted pixels preserves the unclipped line phase', () => {
    const pixels = linePixels(-5, -2, 9, 5);
    const clipped = pixels.filter(([x, y]) => x >= 0 && x < 5 && y >= 0 && y < 5);
    assert.deepEqual(clipped, [
        [0, 0],
        [1, 1],
        [2, 1],
        [3, 2],
        [4, 2],
    ]);
});

test('16-step rope curves match the original fixed-point quadratic equation', () => {
    for (const [x1, y1, x2, y2, sag] of [
        [0, 0, 64, 0, 20],
        [3, -17, -12, 45, 37],
        [-11, -7, 4, -2, 8],
        [0, 0, 0, 0, 16],
        [1, 2, 1, 4, 5],
        [300, 240, 40, 100, 120],
    ]) {
        const controlX = Math.floor((x1 + x2) / 2);
        const controlY = Math.floor((y1 + y2) / 2) + sag;
        const expected = [[x1, y1]];
        for (let index = 1; index <= 16; index++) {
            const value = (first, control, last) =>
                Math.floor(
                    ((16 - index) ** 2 * first +
                        2 * index * (16 - index) * control +
                        index ** 2 * last) /
                        256,
                );
            const point = [value(x1, controlX, x2), value(y1, controlY, y2)];
            if (point.some((v, axis) => v !== expected.at(-1)[axis])) expected.push(point);
        }
        const actual = [[x1, y1]];
        ropeCurve(x1, y1, x2, y2, sag, (a, b, x, y) => {
            assert.deepEqual([a, b], actual.at(-1));
            actual.push([x, y]);
        });
        assert.deepEqual(actual, expected);
    }
});

test('belt endpoints follow box edges, including unequal sizes and dominant-axis ties', () => {
    const first = createPart(PartType.GEAR, 0, 10, 20);
    const second = createPart(PartType.GEAR, 1, 110, 30);
    first.beltPosition = [0, 0];
    second.beltPosition = [0, 0];
    first.beltWidth = 9;
    second.beltWidth = 16;
    const belt = createPart(PartType.BELT, 2, -1, -1);
    belt.belt = [0, 1];
    const world = new World({ parts: [first, second, belt] });
    assert.deepEqual(beltSegments(world, belt), [
        [
            { x: 14, y: 20 },
            { x: 118, y: 30 },
        ],
        [
            { x: 14, y: 29 },
            { x: 118, y: 46 },
        ],
    ]);
    world.part(1).x = 30;
    world.part(1).y = 120;
    assert.deepEqual(beltSegments(world, belt), [
        [
            { x: 10, y: 24 },
            { x: 30, y: 128 },
        ],
        [
            { x: 19, y: 24 },
            { x: 46, y: 128 },
        ],
    ]);
    world.part(1).y = 40;
    assert.equal(beltSegments(world, belt)[0][0].x, 14);
});

test('original puzzle 22 follows both pulley routes and omits knots on pulley connections', () => {
    const world = new World(resources.puzzle(22));
    assert.deepEqual(ropeSegments(world, world.part(12)), [
        { start: { x: 198, y: 346 }, end: { x: 216, y: 270 }, sag: 0, knots: [true, false] },
        { start: { x: 231, y: 270 }, end: { x: 312, y: 338 }, sag: 0, knots: [false, false] },
        { start: { x: 327, y: 338 }, end: { x: 327, y: 301 }, sag: 0, knots: [false, true] },
    ]);
    const { renderer, pixels, images } = recordingRenderer();
    renderer.rope(world, world.part(12));
    assert.ok(pixels.every((p) => p[2] === ORIGINAL_INTERFACE.palette[6]));
    assert.deepEqual(images, [
        [PartType.ROPE, 0, 193, 344],
        [PartType.ROPE, 0, 322, 299],
    ]);
});

test('animated connection origins use original offsets and flipped frame dimensions', () => {
    const { renderer } = recordingRenderer();
    const part = createPart(PartType.JACK_IN_THE_BOX, 0, 100, 200);
    part.state = 10;
    assert.deepEqual(renderer.attachmentOrigin(part), { x: 94, y: 140 });
    part.appearance = Appearance.FLIP_X | Appearance.FLIP_Y;
    assert.deepEqual(renderer.attachmentOrigin(part), {
        x: 100 + part.width + 6 - 39,
        y: 200 + part.height + 60 - 91,
    });
});

test('credits belts remain on the crank throughout the jack animation in both physics modes', () => {
    for (const physicsMode of Object.values(PhysicsMode)) {
        const world = new World(resources.scene(201));
        const simulation = new EnhancedSimulation(world, {
            physicsMode,
            frameSize(type, state) {
                const frame = resources.shape(type).frames[state];
                return frame ? [frame.width, frame.height] : null;
            },
        });
        const jack = world.part(20);
        assert.equal(jack.type, PartType.JACK_IN_THE_BOX);
        const belt = world.visibleParts.find(
            (part) => part.type === PartType.BELT && part.belt.includes(jack.id),
        );
        const { renderer, pixels } = recordingRenderer();
        const view = { projection: { x: 272, y: 72, scale: 474 } };
        renderer.belt(world, belt);
        const originalPixels = structuredClone(pixels);
        pixels.length = 0;
        renderer.belt(world, belt, view);
        const originalPreview = structuredClone(pixels);
        const segments = beltSegments(world, belt);
        const states = new Set();
        for (let step = 0; step < simulation.updatesPerSecond * 14; step++) {
            simulation.update();
            if (states.has(jack.state)) continue;
            states.add(jack.state);
            assert.deepEqual(beltSegments(world, belt), segments);
            pixels.length = 0;
            renderer.belt(world, belt);
            assert.deepEqual(pixels, originalPixels, `${physicsMode}, jack frame ${jack.state}`);
            pixels.length = 0;
            renderer.belt(world, belt, view);
            assert.deepEqual(pixels, originalPreview);
        }
        for (let state = 8; state <= 18; state++) assert.ok(states.has(state));
        assert.notEqual(renderer.attachmentOrigin(jack).y, jack.y);
        simulation.stop();
        assert.equal(world.beltAnchors, null);
        const restoredJack = world.part(jack.id);
        const restoredBelt = world.part(belt.id);
        restoredJack.x += 16;
        assert.notDeepEqual(beltSegments(world, restoredBelt), segments);
    }
});

test('preview projects endpoints before stepping and omits the original knot bitmaps', () => {
    const world = new World(resources.puzzle(13));
    const { renderer, pixels, images } = recordingRenderer();
    renderer.rope(world, world.part(5), {
        offsetX: -8,
        offsetY: -8,
        projection: { x: 272, y: 72, scale: 474 },
    });
    assert.deepEqual(
        pixels.map(([x, y]) => [x, y]),
        linePixels(302, 130, 304, 206),
    );
    assert.deepEqual(images, []);
    assert.deepEqual(
        renderer.connectionPoint(
            { x: -9, y: -9 },
            {
                offsetX: -8,
                offsetY: -8,
                projection: { x: 272, y: 72, scale: 474 },
            },
        ),
        { x: 271, y: 71 },
    );
});

test('slack lengths refresh while editing and remain fixed during a run', () => {
    const world = new World(resources.puzzle(13));
    const rope = world.part(5);
    const cache = new RopeLengths();
    const lengths = cache.get(world, rope).slice();
    const last = world.part(rope.ropes[0].connection.parts[1]);
    last.y -= 24;
    assert.notDeepEqual(cache.get(world, rope), lengths);
    const designLengths = cache.get(world, rope).slice();
    world.ticks = 1;
    last.y -= 24;
    assert.deepEqual(cache.get(world, rope), designLengths);
    const segments = ropeSegments(world, rope, designLengths);
    assert.equal(segments[0].sag, 24);
    const { renderer, pixels } = recordingRenderer();
    renderer.ropeLengths = cache;
    renderer.rope(world, rope, { projection: { x: 0, y: 0, scale: 1024 } });
    const expected = [];
    const { start, end, sag } = segments[0];
    ropeCurve(start.x, start.y, end.x, end.y, sag, (...ends) =>
        expected.push(...linePixels(...ends)),
    );
    assert.deepEqual(
        pixels.map(([x, y]) => [x, y]),
        expected,
    );
    assert.equal(ropeDistance(start, end) + sag, designLengths[0]);
});

test('small slack remains curved rather than using the former straight-line shortcut', () => {
    const first = createPart(PartType.EYE_HOOK, 0, 0, 20);
    const last = createPart(PartType.EYE_HOOK, 1, 64, 20);
    const rope = createPart(PartType.ROPE, 2, 0, 0);
    first.ropes[0].position = last.ropes[0].position = [0, 0];
    first.links[0] = 1;
    last.links[0] = 0;
    rope.ropes[0].connection = { parts: [0, 1], slots: [0, 0] };
    const world = new World({ parts: [first, last, rope] });
    for (const slack of [0, 2, 3, 4]) {
        world.part(2).ropeLengths = [64 + slack, 0];
        const { renderer, pixels } = recordingRenderer();
        renderer.rope(world, world.part(2));
        const lowest = Math.max(...pixels.map(([, y]) => y));
        if (slack) assert.ok(lowest > 20, `Slack ${slack} must remain visibly curved`);
        else assert.equal(lowest, 20, 'A taut horizontal rope remains straight');
    }
});

test('every connected rope and belt produces integer pixels with the colors', () => {
    const counts = { ropes: 0, belts: 0, routed: 0 };
    const { renderer, pixels } = recordingRenderer();
    for (const puzzle of resources.puzzles) {
        const world = new World(puzzle);
        for (const part of world.visibleParts) {
            if (part.type === PartType.ROPE) {
                const segments = ropeSegments(world, part);
                assert.ok(segments.length, `Puzzle ${puzzle.id}, rope ${part.id}`);
                if (segments.length > 1) counts.routed++;
                renderer.rope(world, part);
                counts.ropes++;
            } else if (part.type === PartType.BELT) {
                assert.equal(beltSegments(world, part).length, 2);
                renderer.belt(world, part);
                counts.belts++;
            }
        }
    }
    assert.deepEqual(counts, { ropes: 77, belts: 50, routed: 43 });
    assert.ok(
        pixels.every((p) => [0, 6].some((index) => p[2] === ORIGINAL_INTERFACE.palette[index])),
    );
});
