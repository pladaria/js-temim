// Real selector changes, all translated layouts, and unchanged machine/progression data.
export async function checkLanguages(app) {
    const { LANGUAGES, catalog, language: initial } = await import('/src/localization.mjs');
    const { InterfaceRenderer } = await import('/src/graphics/interface.mjs');
    const check = (condition, message) => {
        if (!condition) throw new Error(message);
    };
    const waitFor = async (test) => {
        const deadline = performance.now() + 10000;
        while (!test()) {
            if (performance.now() > deadline) throw new Error('Language switch timed out');
            await new Promise((resolve) => setTimeout(resolve, 10));
        }
    };
    const settings = document.querySelector('#settings');
    settings.open = true;
    await waitFor(() => document.querySelector('#language'));
    check(
        document.querySelector('#language').options.length === 12,
        'Expected twelve language options',
    );
    const world = app.world;
    const parts = JSON.stringify(world.parts);
    const completed = JSON.stringify(app.save.data.completed);
    const canvas = document.createElement('canvas');
    canvas.width = 512;
    canvas.height = 160;
    const context = canvas.getContext('2d');
    const ui = new InterfaceRenderer(context, null, { renderScale: 2 });
    const overflows = [];
    for (const locale of LANGUAGES) {
        const select = document.querySelector('#language');
        select.value = locale.code;
        select.dispatchEvent(new Event('change', { bubbles: true }));
        await waitFor(
            () =>
                document.documentElement.lang === locale.code &&
                app.save.data.preferences.language === locale.code,
        );
        check(
            document.querySelector('#language').value === locale.code,
            'Selector must retain its value',
        );
        const saved = JSON.parse(localStorage.getItem('js-temim:save:v1'));
        check(
            saved.preferences.language === locale.code,
            'Language must persist in the existing save',
        );
        check(
            document.querySelector('[data-command="music"] span').textContent ===
                catalog.menus.commands.musicOn,
            'Gear menu must update immediately',
        );
        check(
            document.querySelector('.about-setting .menu-heading').textContent ===
                catalog.browser.about,
            'About must use the selected language',
        );
        check(
            document.querySelector('.project-link').textContent === catalog.browser.viewProject,
            'Project link must use the selected language',
        );
        ui.begin();
        for (const [id, puzzle] of Object.entries(catalog.puzzles)) {
            ui.paragraph(puzzle.objective, 0, 0, 240, 68, { lineSpacing: 2 });
            const key = JSON.stringify([locale.code, puzzle.objective, 240, 68, 2]);
            const { layout } = ui.paragraphLayouts.get(key);
            if (layout.lines.join('').replace(/\s/g, '') !== puzzle.objective.replace(/\s/g, ''))
                overflows.push(`${locale.code}:${id}`);
        }
        check(ui.paragraphLayouts.size <= 128, 'Translated layout cache must remain bounded');
        check(
            app.world === world && JSON.stringify(world.parts) === parts,
            'Language changes must preserve the live machine',
        );
        check(
            JSON.stringify(app.save.data.completed) === completed,
            'Language changes must preserve progression',
        );
    }
    // English deliberately keeps the original wrapping/capacity rules.
    const translatedOverflows = overflows.filter((item) => !item.startsWith('en:'));
    check(
        translatedOverflows.length === 0,
        `Translated descriptions truncated: ${translatedOverflows}`,
    );
    return {
        languages: LANGUAGES.length,
        descriptions: LANGUAGES.length * 160,
        initial,
        savedLanguage: app.save.data.preferences.language,
        overflows,
    };
}
