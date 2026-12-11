// Verify the complete wave group is assembled, scaled once and only then reflected.
export async function checkSpeakerWaves(app) {
    const { SpriteRenderer } = await import('/src/graphics/sprites.mjs');
    const { InterfaceRenderer } = await import('/src/graphics/interface.mjs');
    const check = (condition, message) => {
        if (!condition) throw new Error(message);
    };
    const pixels = (canvas) =>
        canvas.getContext('2d').getImageData(0, 0, canvas.width, canvas.height).data;
    const shape = app.resources.shape(74);
    const atlas = app.sprites.surface(shape);
    const reference = document.createElement('canvas');
    reference.width = 48;
    reference.height = 28;
    const referenceContext = reference.getContext('2d');
    const nativeCanvas = document.createElement('canvas');
    const nativeRenderer = new SpriteRenderer(nativeCanvas.getContext('2d'), app.resources);
    const nativeUi = new InterfaceRenderer(nativeRenderer.context, nativeRenderer);
    nativeRenderer.mirrorUpperHalf = () => {
        throw new Error('Native mode must not mirror waves');
    };
    const positions = [133, 136, 142, 148, 155, 163];
    const originalFrame = app.sprites.frame;
    const volume = app.save.data.preferences.volume;
    let changed = 0;
    let separatelyFilteredWaves = 0;
    try {
        app.sprites.frame = function (type, frame, ...args) {
            if (type === 74 && frame >= 21 && frame <= 26) separatelyFilteredWaves++;
            return originalFrame.call(this, type, frame, ...args);
        };
        for (let level = 1; level <= 6; level++) {
            app.save.data.preferences.volume = level;
            app.draw();
            const source = app.ui.waveImages.get(level);
            check(source, 'Cache one native group per volume level');
            referenceContext.clearRect(0, 0, 48, 28);
            for (let index = 1; index <= level; index++) {
                const frame = shape.frames[20 + index];
                referenceContext.drawImage(
                    atlas,
                    frame.x,
                    frame.y,
                    frame.width,
                    frame.height,
                    positions[index - 1] - 132,
                    10 - (index - 1) * 2,
                    frame.width,
                    frame.height,
                );
            }
            const native = pixels(reference);
            check(
                pixels(source).every((value, i) => value === native[i]),
                'Assemble the original sprites before scaling',
            );
            const scaled = app.sprites.rasters.get(source);
            const before = pixels(scaled);
            const image = app.sprites.mirroredImages.get(scaled);
            check(image, 'Reflect the scaled group, not individual frames');
            const after = pixels(image);
            const stride = scaled.width * 4;
            for (let y = 0; y < scaled.height / 2; y++) {
                for (let column = 0; column < stride; column++) {
                    const top = y * stride + column;
                    const bottom = (scaled.height - 1 - y) * stride + column;
                    check(after[top] === before[top], 'Preserve the scaled upper half');
                    check(after[bottom] === before[top], 'Mirror around the common group center');
                    if (after[bottom] !== before[bottom]) changed++;
                }
            }
            check(
                pixels(scaled).every((value, i) => value === before[i]),
                'Keep scaled source intact',
            );
            check(app.sprites.mirrorUpperHalf(scaled) === image, 'Reuse the derived group');
            app.ui.speakerWaves(level);
            check(app.ui.waveImages.get(level) === source, 'Reuse the native group');

            nativeCanvas.width = 48;
            nativeCanvas.height = 28;
            nativeRenderer.context.translate(-132, -95);
            nativeUi.speakerWaves(level);
            check(
                pixels(nativeCanvas).every((value, i) => value === native[i]),
                'Original-pixel mode retains the unmirrored native group',
            );
        }
        check(changed > 0, 'Replace the lower half of the filtered output');
        check(separatelyFilteredWaves === 0, 'Individual waves must not be scaled separately');
    } finally {
        app.sprites.frame = originalFrame;
        if (volume === undefined) delete app.save.data.preferences.volume;
        else app.save.data.preferences.volume = volume;
        app.draw();
    }
    return {
        volumeLevels: 6,
        groupedBeforeScaling: true,
        cached: true,
        nativePixelsPreserved: true,
    };
}
