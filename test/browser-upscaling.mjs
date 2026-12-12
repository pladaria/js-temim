// Real Canvas surfaces, atlas frames, prepared UI assets and persisted menu selection.
export async function checkUpscaling(app) {
    const { catalog } = await import('/src/localization.mjs');
    const check = (condition, message) => {
        if (!condition) throw new Error(message);
    };
    check(app.scalingAlgorithm === 'xbrz4x', 'Fresh saves must use xBRZ');
    const settings = document.querySelector('#settings');
    const cache = app.sprites.rasters;
    const createSurface = cache.createSurface;
    const originalSave = structuredClone(app.save.data);
    let allocations = 0;
    cache.createSurface = (pixels) => {
        allocations++;
        return createSurface(pixels);
    };
    try {
        let frames = 0;
        const started = performance.now();
        for (const shape of app.resources.shapes.values()) {
            for (const [index, frame] of shape.frames.entries()) {
                const filtered = cache.frame(shape, index);
                check(filtered.width === frame.width * 4, 'xBRZ width');
                check(filtered.height === frame.height * 4, 'xBRZ height');
                check(cache.frame(shape, index) === filtered, 'Repeated draws must reuse surfaces');
                frames++;
            }
        }
        const buildMilliseconds = Math.round(performance.now() - started);
        const afterFirstPass = allocations;
        check(afterFirstPass === 0, 'Startup must prepare every original animation frame');
        for (const shape of app.resources.shapes.values()) {
            for (const index of shape.frames.keys()) cache.frame(shape, index);
        }
        check(allocations === afterFirstPass, 'A second frame pass must not allocate or scale');
        app.openPuzzle(9);
        app.draw();
        const cachedDraw = allocations;
        for (let i = 0; i < 10; i++) app.draw();
        check(allocations === cachedDraw, 'UI plaques and preview sprites must stay cached');

        settings.open = true;
        await new Promise((resolve) => setTimeout(resolve, 30));
        const input = document.querySelector('#upscaling');
        check(input?.type === 'checkbox' && input.checked, 'Graphics must show xBRZ enabled');
        const section = input.closest('section');
        check(
            JSON.stringify([...section.querySelectorAll('input')].map((item) => item.id)) ===
                JSON.stringify(['fullscreen', 'upscaling', 'rope-antialiasing']) &&
                [...section.querySelectorAll('input')].every((item) => item.type === 'checkbox'),
            'Graphics must contain the three checkboxes in the requested order',
        );
        check(
            section.querySelector('.menu-heading').textContent === catalog.browser.graphics,
            'Upscaling belongs in the translated Graphics section',
        );
        const choose = async (value) => {
            input.checked = value === 'xbrz4x';
            input.dispatchEvent(new Event('change', { bubbles: true }));
            await app.graphicsReady;
            check(app.scalingAlgorithm === value, 'Algorithm must change immediately');
            check(
                JSON.parse(localStorage.getItem('js-temim:save:v1')).preferences
                    .scalingAlgorithm === value,
                'Algorithm choice must persist',
            );
        };
        await choose('original');
        const originalPixels = app.context.getImageData(0, 0, app.canvas.width, app.canvas.height);
        await choose('xbrz4x');
        const filteredPixels = app.context.getImageData(0, 0, app.canvas.width, app.canvas.height);
        check(
            originalPixels.data.some((value, i) => value !== filteredPixels.data[i]),
            'xBRZ must produce a visible change',
        );
        for (let id = 1; id <= 160; id++) {
            app.openPuzzle(id);
            app.draw();
            app.command('edit');
            app.draw();
        }
        app.openPuzzle(9);
        app.draw();
        // Warm prepared UI surfaces for this screen in every mode before counting allocations.
        await choose('original');
        await choose('xbrz4x');
        const afterToggle = allocations;
        for (let i = 0; i < 5; i++) {
            await choose('original');
            await choose('xbrz4x');
        }
        check(allocations === afterToggle, 'Menu toggles must reuse both cached variants');
        return {
            frames,
            buildMilliseconds,
            xbrzPuzzlesRendered: 160,
            repeatedDrawsCached: true,
            savedPreference: true,
        };
    } finally {
        settings.open = false;
        cache.createSurface = createSurface;
        app.save.data = originalSave;
        cache.setAlgorithm(app.scalingAlgorithm);
        app.save.write();
        app.openPuzzle(originalSave.currentPuzzle);
        await new Promise((resolve) => setTimeout(resolve, 20));
        app.draw();
    }
}
