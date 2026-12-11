// Executed inside Chrome by check-browser.mjs; no browser test code ships with the game.
export async function checkGraphics(app) {
    const { InterfaceRenderer } = await import('/src/graphics/interface.mjs');
    const { SpriteRenderer } = await import('/src/graphics/sprites.mjs');
    const { ORIGINAL_CURSORS } = await import('/src/data/cursors.mjs');
    const { World } = await import('/src/game/world.mjs');
    const { PartType, createPart } = await import('/src/game/parts.mjs');
    const check = (condition, message) => {
        if (!condition) throw new Error(message);
    };
    const surface = (scale, width = 640, height = 440) => {
        const canvas = document.createElement('canvas');
        canvas.width = width * scale;
        canvas.height = height * scale;
        const context = canvas.getContext('2d');
        const sprites = new SpriteRenderer(context, app.resources);
        const ui = new InterfaceRenderer(context, sprites, { renderScale: scale });
        ui.begin();
        return { canvas, context, ui };
    };
    const pixelData = ({ canvas, context }) =>
        context.getImageData(0, 0, canvas.width, canvas.height).data;
    const one = surface(1);
    const two = surface(2);
    check(one.ui.lineHeight === two.ui.lineHeight, 'Backing scale must not change line spacing');
    for (const target of [one, two]) target.ui.image(1, 10, 10);
    const source = pixelData(one);
    const doubled = pixelData(two);
    for (let y = 0; y < two.canvas.height; y++) {
        for (let x = 0; x < two.canvas.width; x++) {
            for (let channel = 0; channel < 4; channel++) {
                check(
                    doubled[(y * two.canvas.width + x) * 4 + channel] ===
                        source[
                            (Math.floor(y / 2) * one.canvas.width + Math.floor(x / 2)) * 4 + channel
                        ],
                    'Original sprite pixels must expand into exact 2×2 blocks',
                );
            }
        }
    }
    // Compare opaque control pixels with the shipped atlas at the original 1058 coordinates.
    const panel = app.resources.shape(74);
    const atlas = one.ui.sprites.surface(panel).getContext('2d');
    const verifyControl = (target, pixels, frame, x, y) => {
        const bounds = panel.frames[frame];
        const expected = atlas.getImageData(bounds.x, bounds.y, bounds.width, bounds.height).data;
        for (let py = 0; py < bounds.height; py++) {
            for (let px = 0; px < bounds.width; px++) {
                const sourcePixel = (py * bounds.width + px) * 4;
                if (expected[sourcePixel + 3] !== 255) continue;
                const actualPixel = ((y + py) * target.canvas.width + x + px) * 4;
                for (let channel = 0; channel < 4; channel++) {
                    check(
                        pixels[actualPixel + channel] === expected[sourcePixel + channel],
                        `Original control sprite ${frame} must align at ${x},${y}`,
                    );
                }
            }
        }
    };
    for (const [volume, pressedAction, resetPressed] of [
        [0, null, null],
        [4, 'volume-up', null],
        [6, 'volume-down', true],
    ]) {
        const target = surface(1);
        target.ui.controlPanel({
            ...app,
            pressedAction,
            save: { data: { preferences: { volume } } },
        });
        const pixels = pixelData(target);
        verifyControl(target, pixels, pressedAction === 'volume-up' ? 38 : 37, 88, 93);
        verifyControl(target, pixels, pressedAction === 'volume-down' ? 40 : 39, 88, 111);
        const bomb = surface(1);
        bomb.ui.controlPanel({ ...app, pressedAction: resetPressed ? 'confirm-reset' : null });
        verifyControl(bomb, pixelData(bomb), resetPressed ? 32 : 31, 188, 92);
        // The outermost sound wave is unobscured by the inner waves.
        if (volume) {
            const rightWave =
                volume === 4 ? { frame: 24, x: 148, y: 99 } : { frame: 26, x: 163, y: 95 };
            verifyControl(target, pixels, rightWave.frame, rightWave.x, rightWave.y);
        }
    }
    const text = surface(2, 100, 50);
    text.ui.text('HAMBURGER', 10, 20, { color: '#ffffff' });
    const ink = pixelData(text);
    let top = Infinity;
    let bottom = 0;
    let smoothPixels = 0;
    let fineBlocks = 0;
    for (let y = 0; y < text.canvas.height; y++) {
        for (let x = 0; x < text.canvas.width; x++) {
            const alpha = ink[(y * text.canvas.width + x) * 4 + 3];
            if (alpha) {
                top = Math.min(top, y);
                bottom = Math.max(bottom, y);
                if (alpha < 255) smoothPixels++;
            }
            if (x % 2 === 0 && y % 2 === 0) {
                const block = [0, 1, text.canvas.width, text.canvas.width + 1].map(
                    (offset) => ink[(y * text.canvas.width + x + offset) * 4 + 3],
                );
                if (new Set(block).size > 1) fineBlocks++;
            }
        }
    }
    check(top >= 39 && top <= 41 && bottom < 60, 'Text must use the requested character top');
    check(smoothPixels > 0 && fineBlocks > 0, 'Text must be rasterized at the backing resolution');
    const labels = [];
    const fillText = two.context.fillText.bind(two.context);
    two.context.fillText = (value, x, y) => {
        labels.push({ value, x, y, font: two.context.font });
        fillText(value, x, y);
    };
    const puzzle = app.world.puzzle;
    two.ui.plaque(`PUZZLE ${puzzle.id}: ${puzzle.title}`, 60, 39, 444);
    check(labels[0].y === 45.5 && labels[1].y === 44.5, 'Preserve half-pixel plaque alignment');
    check(labels[1].x === labels[0].x + 1, 'Preserve the original one-pixel highlight');
    labels.length = 0;
    two.ui.paragraph(puzzle.objective, 276, 260, 248, 68);
    check(labels.length > 0, 'Objective text must be drawn');
    check(
        labels.every((label) => label.x === labels[0].x),
        'Center the block, not each line',
    );
    check(labels[0].x > 276 && labels[0].y > 280, 'Center the tutorial objective inside the paper');
    check(labels.at(-1).y + two.ui.lineHeight < 328, 'Objective must fit inside the paper');
    labels.length = 0;
    const interfaceFont = two.context.font;
    for (const [frame, label, x, y] of [
        [3, 'Control Panel', 83, 66],
        [5, 'Gravity', 100, 178],
        [4, 'Air Pressure', 91, 254],
    ]) {
        two.ui.panelLabel(frame, label, x, y);
        const plate = two.ui.panelLabels.get(frame);
        two.ui.panelLabel(frame, label, x, y);
        check(two.ui.panelLabels.get(frame) === plate, 'Clean plaques must be cached');
        const original = app.resources.shape(74);
        const bounds = original.frames[frame];
        const originalPixels = two.ui.sprites
            .surface(original)
            .getContext('2d')
            .getImageData(bounds.x, bounds.y, bounds.width, bounds.height).data;
        const cleaned = plate.getContext('2d').getImageData(0, 0, plate.width, plate.height).data;
        for (let py = 0; py < plate.height; py++) {
            for (let px = 0; px < plate.width; px++) {
                if (px >= 14 && px < plate.width - 14 && py >= 7 && py < 16) continue;
                const pixel = (py * plate.width + px) * 4;
                for (let channel = 0; channel < 4; channel++) {
                    check(
                        cleaned[pixel + channel] === originalPixels[pixel + channel],
                        'Original plaque outlines and rivets must remain unchanged',
                    );
                }
            }
        }
    }
    check(
        labels.length === 6 && labels.every((label) => label.font === 'bold 11px serif'),
        'All three control-panel labels must use Canvas serif text',
    );
    check(
        labels[0].y - 66 === labels[2].y - 178 && labels[2].y - 178 === labels[4].y - 254,
        'Panel label baselines must align regardless of descenders',
    );
    check(two.context.font === interfaceFont, 'Panel labels must restore the interface font');
    let cursorCases = 0;
    for (const scale of [1, 2]) {
        const target = surface(scale, 40, 40);
        for (const cursor of ORIGINAL_CURSORS) {
            for (const [x, y] of [
                [0, 0],
                [20, 20],
                [39, 39],
            ]) {
                const before = target.context.createImageData(40 * scale, 40 * scale);
                // Different subpixels also check inversion over antialiased glyph edges.
                for (let index = 0; index < before.data.length; index += 4) {
                    before.data.set([index % 251, (index + 57) % 251, 127, 255], index);
                }
                target.context.putImageData(before, 0, 0);
                target.ui.regions = [];
                target.ui.region(0, 0, 39, 39, 'test-cursor', cursor.id);
                check(target.ui.cursor({ x, y, inside: true }), 'Cursor must be drawn');
                const after = pixelData(target);
                for (let py = 0; py < 40 * scale; py++) {
                    for (let px = 0; px < 40 * scale; px++) {
                        const maskX = Math.floor(px / scale) - x + cursor.hotspot[0];
                        const maskY = Math.floor(py / scale) - y + cursor.hotspot[1];
                        const kind = Number(cursor.rows[maskY]?.[maskX] ?? 2);
                        const pixel = (py * 40 * scale + px) * 4;
                        for (let channel = 0; channel < 4; channel++) {
                            const original = before.data[pixel + channel];
                            const expected =
                                channel === 3 || kind === 2
                                    ? original
                                    : kind === 3
                                      ? 255 - original
                                      : kind === 1
                                        ? 255
                                        : 0;
                            check(
                                after[pixel + channel] === expected,
                                'Original cursor mask differs',
                            );
                        }
                    }
                }
                cursorCases++;
            }
        }
    }
    const grayscaleText = (target, scale) => {
        target.ui.begin();
        target.context.fillStyle = '#ffffff';
        target.context.fillRect(0, 0, 100, 30);
        target.ui.text('Clear text', 4, 4, { color: '#000000' });
        const pixels = target.context.getImageData(0, 0, 100 * scale, 30 * scale).data;
        let edges = 0;
        for (let pixel = 0; pixel < pixels.length; pixel += 4) {
            const [red, green, blue, alpha] = pixels.subarray(pixel, pixel + 4);
            check(red === green && green === blue, 'Text edges must not contain RGB fringes');
            check(alpha === 255, 'Text must still composite over an opaque background');
            if (red > 0 && red < 255) edges++;
        }
        check(edges > 0, 'Grayscale text must retain antialiasing');
        return edges;
    };
    const grayscaleEdges = [1, 2, 3].map((scale) => grayscaleText(surface(scale), scale));
    // Check the real display context too: opaque and transparent contexts may rasterize differently.
    let displayGrayscaleEdges;
    try {
        displayGrayscaleEdges = grayscaleText(app, app.options.renderScale);
    } finally {
        app.draw();
    }
    const first = createPart(PartType.GEAR, 0, 20, 30);
    const last = createPart(PartType.GEAR, 1, 180, 130);
    const belt = createPart(PartType.BELT, 2, 0, 0);
    belt.belt = [0, 1];
    const beltWorld = new World({ parts: [first, last, belt] });
    const draws = [
        ...[0, 4, 50].map((sag) => (sprites) => sprites.connectionLine(20, 30, 200, 140, sag)),
        (sprites) => sprites.belt(beltWorld, beltWorld.part(2)),
        (sprites) =>
            sprites.belt(beltWorld, beltWorld.part(2), {
                projection: { x: 10, y: 10, scale: 512 },
            }),
    ];
    const connectionSmoothPixels = [];
    for (const draw of draws) {
        const counts = [];
        for (const smooth of [false, true]) {
            const target = surface(4, 240, 200);
            target.ui.sprites.ropeAntialiasing = smooth;
            target.context.fillStyle = '#f3b300';
            draw(target.ui.sprites);
            const pixels = pixelData(target);
            let ink = 0;
            let edges = 0;
            for (let offset = 3; offset < pixels.length; offset += 4) {
                if (pixels[offset]) ink++;
                if (pixels[offset] > 0 && pixels[offset] < 255) edges++;
            }
            check(ink > 0, 'Ropes and belts must remain visible in both modes');
            check(
                smooth ? edges > 0 : edges === 0,
                'Only the antialiased mode should produce partially covered connection pixels',
            );
            counts.push(edges);
        }
        connectionSmoothPixels.push(counts);
    }
    return {
        textTop: top,
        smoothPixels,
        fineBlocks,
        cursorCases,
        grayscaleEdges,
        displayGrayscaleEdges,
        connectionSmoothPixels,
    };
}
