// Real Canvas regression for seams between tiles, right-edge fitting and preview caching.
export async function checkMachinePreview(app) {
    const { MachinePreview } = await import('/src/graphics/machine-preview.mjs');
    const { SpriteRenderer } = await import('/src/graphics/sprites.mjs');
    const { World } = await import('/src/game/world.mjs');
    const { PartType, createPart } = await import('/src/game/parts.mjs');
    const check = (condition, message) => {
        if (!condition) throw new Error(message);
    };
    // Solid tiles make any gap introduced by resizing independently unambiguous.
    const shape = {
        bitmap: { width: 16, height: 16, rgba: new Uint8ClampedArray(16 * 16 * 4).fill(255) },
        frames: Array.from({ length: 8 }, () => ({ x: 0, y: 0, width: 16, height: 16 })),
    };
    const pipe = (id, x, y, width, height) => {
        const part = createPart(PartType.STRAIGHT_PIPE, id, x, y);
        Object.assign(part, { group: 'fixed', width, height });
        return part;
    };
    const results = [];
    for (const backingScale of [1, 4]) {
        const canvas = document.createElement('canvas');
        canvas.width = 300 * backingScale;
        canvas.height = 200 * backingScale;
        const context = canvas.getContext('2d');
        context.setTransform(backingScale, 0, 0, backingScale, 0, 0);
        context.fillStyle = '#000000';
        context.fillRect(0, 0, 300, 200);
        context.imageSmoothingEnabled = false;
        const sprites = new SpriteRenderer(context, { shape: () => shape });
        const preview = new MachinePreview(sprites, backingScale);
        const world = new World({
            parts: [pipe(0, 0, 160, 560, 16), pipe(1, 0, 0, 16, 352), pipe(2, 544, 0, 16, 352)],
        });
        const box = { x: 20, y: 20, width: 256, height: 160 };
        preview.draw(context, world, box);
        check(!context.imageSmoothingEnabled, 'Smoothing must not leak into interface rendering');
        const pixels = context.getImageData(0, 0, canvas.width, canvas.height).data;
        const row = Math.round(96 * backingScale);
        const white = [];
        let smoothPixels = 0;
        for (let y = 0; y < canvas.height; y++) {
            for (let x = 0; x < canvas.width; x++) {
                const pixel = (y * canvas.width + x) * 4;
                const [r, g, b, a] = pixels.subarray(pixel, pixel + 4);
                if (r > 0) {
                    check(
                        x >= 22 * backingScale &&
                            x < 274 * backingScale &&
                            y >= 22 * backingScale &&
                            y < 178 * backingScale,
                        'All pieces must fit inside the inset with a margin on every side',
                    );
                    if (r < 255) smoothPixels++;
                }
                if (y === row && r === 255 && g === 255 && b === 255 && a === 255) white.push(x);
            }
        }
        check(
            white.length > 240 * backingScale,
            'Both ends of the full-width pipe must be visible',
        );
        check(white.at(-1) - white[0] + 1 === white.length, 'Tiled pipes must not have gaps');
        check(smoothPixels > 0, 'Fractional resizing must antialias the scene edges');
        const image = preview.image(world);
        check(preview.renderer.rasters === sprites.rasters, 'Reuse prepared sprite rasters');
        let renders = 0;
        const drawWorld = preview.renderer.world.bind(preview.renderer);
        preview.renderer.world = (...args) => {
            renders++;
            drawWorld(...args);
        };
        preview.draw(context, world, box);
        check(
            renders === 0 && preview.image(world) === image,
            'An unchanged preview must be cached',
        );
        world.part(0).y += 16;
        preview.draw(context, world, box);
        check(renders === 1, 'Moving a piece must refresh the preview');
        sprites.ropeAntialiasing = true;
        preview.draw(context, world, box);
        check(renders === 2, 'Connection smoothing must refresh the preview');
        sprites.rasters.setAlgorithm('xbrz4x');
        preview.draw(context, world, box);
        check(renders === 3, 'Resource scaling changes must refresh the preview');
        results.push({ backingScale, pipePixels: white.length, smoothPixels });
    }
    const actual = new MachinePreview(app.sprites, app.options.renderScale);
    for (const puzzle of app.resources.puzzles) actual.image(new World(puzzle));
    return { fittedWithoutSeams: results, originalLevelsRendered: app.resources.puzzles.length };
}
