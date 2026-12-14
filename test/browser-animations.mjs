// Exercise the real menu and renderer while keeping the host's wall clock out of the test.
export async function checkAnimations(app) {
    const { catalog } = await import('/src/localization.mjs');
    const { PartType } = await import('/src/game/parts.mjs');
    const check = (condition, message) => {
        if (!condition) throw new Error(message);
    };
    const settings = document.querySelector('#settings');
    const originalSave = structuredClone(app.save.data);
    const originalId = app.world.puzzle.id;
    const drawWorld = app.sprites.world;
    try {
        check(app.smoothAnimations, 'Smooth animations must be enabled by default');
        app.command('edit');
        app.command('run');
        app.suspended = true;
        const simulation = app.simulation;
        check(simulation.updatesPerSecond === 1000 / 55, 'Only the native physics clock exists');
        settings.open = true;
        const deadline = performance.now() + 5000;
        while (!document.querySelector('#smooth-animations')) {
            if (performance.now() > deadline) throw new Error('Animation menu did not open');
            await new Promise((resolve) => setTimeout(resolve, 10));
        }
        const checkbox = document.querySelector('#smooth-animations');
        check(checkbox.type === 'checkbox' && checkbox.checked, 'Offer one enabled checkbox');
        check(
            checkbox.parentElement.textContent === catalog.browser.smoothAnimations,
            'Use the translated Smooth animations label',
        );
        check(
            !document.querySelector('input[name="physics-mode"]'),
            'Remove physics mode controls',
        );
        const ball = simulation.spawn(PartType.BASKETBALL, 300, 10, 'moving');
        ball.velocityX = 1024;
        const previousX = ball.x;
        app.advanceSimulation();
        app.accumulator = app.playbackIntervalMs / 2;
        const state = JSON.stringify(app.world.parts);
        let rendered;
        app.sprites.world = function (world, options) {
            rendered = world;
            return drawWorld.call(this, world, options);
        };
        app.draw();
        const expected = previousX + (ball.x - previousX) / 2;
        check(
            rendered !== app.world && rendered.part(ball.part.id).x === expected,
            'Gameplay must draw the intermediate position',
        );
        const ticks = app.world.ticks;
        for (let frame = 0; frame < 60; frame++) app.draw();
        check(
            app.world.ticks === ticks && JSON.stringify(app.world.parts) === state,
            'Rendering must not advance or modify physics',
        );
        checkbox.click();
        app.draw();
        check(!app.smoothAnimations && rendered === app.world, 'Unchecked draws native state');
        check(
            app.simulation === simulation && JSON.stringify(app.world.parts) === state,
            'Toggling must not restart or change the machine',
        );
        checkbox.click();
        app.draw();
        check(
            app.smoothAnimations && rendered.part(ball.part.id).x === expected,
            'Re-enabling interpolation retains the original clock phase',
        );
        app.playback = 'paused';
        app.draw();
        check(
            rendered.part(ball.part.id).x === expected,
            'Pausing must freeze the render fraction',
        );
        const saved = JSON.parse(localStorage.getItem('js-temim:save:v1')).preferences;
        check(
            saved.smoothAnimations === true && !Object.hasOwn(saved, 'physicsMode'),
            'Persist the rendering preference without retaining the retired engine choice',
        );
        return {
            smoothDefault: true,
            interpolatedGameplay: true,
            nativePhysics: true,
            drawingDoesNotSimulate: true,
            liveSwitch: true,
            savedPreference: true,
        };
    } finally {
        app.sprites.world = drawWorld;
        settings.open = false;
        app.stop();
        app.save.data = originalSave;
        app.openPuzzle(originalId);
        app.save.write();
        await new Promise((resolve) => setTimeout(resolve, 20));
        app.suspended = false;
        app.draw();
    }
}
