// Exercise the presentation boundary without touching original resources or saved designs.
export async function checkLocalization(app) {
    const { catalog, texts } = await import('/src/localization.mjs');
    const check = (condition, message) => {
        if (!condition) throw new Error(message);
    };
    const originalTexts = { ...texts };
    const originalPuzzle = { ...catalog.puzzles[1] };
    const sourcePuzzle = app.resources.puzzle(1);
    const contents = catalog.help.topics[16];
    const originalHelpTitle = contents.title;
    const originalHelpLink = contents.paragraphs[3][1];
    const calls = [];
    const fillText = app.context.fillText;
    try {
        Object.assign(texts, {
            puzzleTitle: '{title} — {number}',
            controlPanel: 'Panel traducido',
            gravity: 'Gravedad',
            airPressure: 'Presión del aire',
            continue: 'CONTINUAR',
        });
        Object.assign(catalog.puzzles[1], {
            title: 'Nivel traducido',
            objective: 'Objetivo traducido.',
        });
        contents.title = 'Contenido';
        contents.paragraphs[3][1] = 'Panel de control';
        app.context.fillText = function (value, ...args) {
            calls.push(value);
            return fillText.call(this, value, ...args);
        };
        app.openPuzzle(1);
        app.draw();
        for (const value of [
            'Nivel traducido — 1',
            'Panel traducido',
            'Gravedad',
            'Presión del aire',
            'Objetivo traducido.',
        ]) {
            check(calls.includes(value), `Canvas did not use the catalog: ${value}`);
        }
        check(app.world.puzzle.title === sourcePuzzle.title, 'Keep original puzzle data intact');
        check(
            app.world.puzzle.objective === sourcePuzzle.objective,
            'Keep original objectives intact',
        );
        app.showDialog('Test', 'Test');
        app.draw();
        check(calls.includes('CONTINUAR'), 'Dialog buttons must use the catalog');
        app.dialog = null;
        app.command('help');
        const deadline = performance.now() + 5000;
        while (!document.querySelector('.help-viewer')?.open) {
            if (performance.now() > deadline) throw new Error('Localized help did not open');
            await new Promise((resolve) => setTimeout(resolve, 20));
        }
        const viewer = document.querySelector('.help-viewer');
        check(
            viewer.querySelector('option[value="16"]').textContent === 'Contenido',
            'Help topic titles must use the catalog',
        );
        check(
            viewer.querySelector('a').textContent === 'Panel de control',
            'Help links must use the catalog without losing their targets',
        );
        check(
            viewer.querySelector('a').getAttribute('href') === '#help-17',
            'Keep original help targets',
        );
        return { puzzleTitles: true, objectives: true, plaques: true, dialogs: true, help: true };
    } finally {
        Object.assign(texts, originalTexts);
        Object.assign(catalog.puzzles[1], originalPuzzle);
        contents.title = originalHelpTitle;
        contents.paragraphs[3][1] = originalHelpLink;
        app.context.fillText = fillText;
        app.dialog = null;
        const viewer = document.querySelector('.help-viewer');
        const option = viewer?.querySelector('option[value="16"]');
        if (option) option.textContent = originalHelpTitle;
        viewer?.close();
        app.draw();
    }
}
