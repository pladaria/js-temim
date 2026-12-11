// Exercise the real Speed menu without advancing the machine on the host's wall clock.
export async function checkPhysics(app) {
    const { catalog } = await import('/src/localization.mjs');
    const check = (condition, message) => {
        if (!condition) throw new Error(message);
    };
    const settings = document.querySelector('#settings');
    const originalSave = structuredClone(app.save.data);
    const originalId = app.world.puzzle.id;
    try {
        check(app.physicsMode === 'enhanced', 'Experimental physics must be the default');
        app.command('edit');
        app.command('run');
        check(app.simulation.updatesPerSecond === 60, 'Default experimental engine clock');
        settings.open = true;
        const deadline = performance.now() + 5000;
        while (!document.querySelector('input[name="physics-mode"]')) {
            if (performance.now() > deadline) throw new Error('Physics menu did not open');
            await new Promise((resolve) => setTimeout(resolve, 10));
        }
        app.suspended = true;
        const original = document.querySelector('input[name="physics-mode"][value="original"]');
        const enhanced = document.querySelector('input[name="physics-mode"][value="enhanced"]');
        check(!original.checked && enhanced.checked, 'Exactly one default radio option');
        check(
            enhanced.closest('section').querySelector('.menu-heading').textContent ===
                catalog.menus.groups.speed,
            'Physics modes belong in Speed',
        );
        check(
            enhanced.parentElement.textContent === catalog.browser.physicsEnhanced,
            'Experimental option must use its translated label',
        );
        check(
            enhanced.closest('section').querySelectorAll('input[type="checkbox"]').length === 0,
            'Speed must offer only the physics modes, without a rope-rendering shortcut',
        );
        const simulation = app.simulation;
        const before = JSON.stringify(app.world.parts);
        original.click();
        check(simulation.updatesPerSecond === 1000 / 55, 'Original remains selectable');
        check(JSON.stringify(app.world.parts) === before, 'Original selection must not restart');
        enhanced.click();
        check(
            app.physicsMode === 'enhanced' && !original.checked && enhanced.checked,
            'Enhanced mode selected',
        );
        check(app.simulation === simulation, 'Mode changes must retain the active simulation');
        check(JSON.stringify(app.world.parts) === before, 'Mode changes must retain positions');
        check(simulation.updatesPerSecond === 60, 'Enhanced mode must use 60 Hz');
        check(
            JSON.parse(localStorage.getItem('js-temim:save:v1')).preferences.physicsMode ===
                'enhanced',
            'Physics preference must persist in the existing save',
        );
        const steps = simulation.physicsSteps;
        const ticks = app.world.ticks;
        for (let frame = 0; frame < 60; frame++) simulation.update();
        check(simulation.physicsSteps - steps === 60, 'Sixty real physics updates');
        check(app.world.ticks - ticks === 18, 'Mechanism clock must remain at the original rate');
        const advanced = JSON.stringify(app.world.parts);
        original.click();
        check(simulation.updatesPerSecond === 1000 / 55, 'Original mode can be restored');
        check(JSON.stringify(app.world.parts) === advanced, 'Restoring Original must not restart');
        check(original.checked && !enhanced.checked, 'Radio state after restoring Original');
        return {
            enhancedDefault: true,
            experimental60Hz: true,
            savedPreference: true,
            liveSwitch: true,
            originalLogicClock: true,
        };
    } finally {
        settings.open = false;
        app.stop();
        app.save.data = originalSave;
        app.openPuzzle(originalId);
        app.save.write();
        // Let the details toggle listener release the menu suspension before later checks.
        await new Promise((resolve) => setTimeout(resolve, 20));
        app.suspended = false;
        app.draw();
    }
}
