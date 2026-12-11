// Exercise the presentation boundary without touching original resources or saved designs.
export async function checkLocalization(app) {
    const { catalog, texts } = await import('/src/localization.mjs');
    const check = (condition, message) => {
        if (!condition) throw new Error(message);
    };
    const originalTexts = { ...texts };
    const originalPuzzle = { ...catalog.puzzles[1] };
    const sourcePuzzle = app.resources.puzzle(1);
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
        return { puzzleTitles: true, objectives: true, plaques: true, dialogs: true };
    } finally {
        Object.assign(texts, originalTexts);
        Object.assign(catalog.puzzles[1], originalPuzzle);
        app.context.fillText = fillText;
        app.dialog = null;
        app.draw();
    }
}
