import assert from 'node:assert/strict';
import test from 'node:test';
import { TemimApp, Screen } from '../src/app.mjs';

function harness(action, screen = Screen.PUZZLES) {
    const commands = [];
    const captured = [];
    const app = Object.assign(Object.create(TemimApp.prototype), {
        screen,
        dialog: null,
        options: { updatesPerSecond: 1000 / 55 },
        pointer: { x: 10, y: 10, inside: true },
        ui: { hit: (x) => (x >= 0 ? { action } : null) },
        canvas: { setPointerCapture: (id) => captured.push(id) },
        command: (value) => commands.push(value),
    });
    return { app, commands, captured };
}

test('original selector, inventory and volume holds repeat after four, three and eight updates', () => {
    for (const [action, interval] of [
        ['previous', 220],
        ['next', 220],
        ['inventory-up', 165],
        ['inventory-down', 165],
        ['volume-up', 440],
        ['volume-down', 440],
    ]) {
        const { app, commands, captured } = harness(action);
        app.pressButton(action, { pointerId: 7 });
        assert.deepEqual(captured, [7]);
        assert.deepEqual(commands, [action]);
        app.updateButtonRepeat(interval - 1);
        assert.equal(commands.length, 1, action);
        app.updateButtonRepeat(1);
        assert.deepEqual(commands, [action, action]);
        app.updateButtonRepeat(interval * 2);
        assert.deepEqual(commands, [action, action, action, action]);
    }
});

test('leaving a held button stops repetition and resets its delay', () => {
    const { app, commands } = harness('next');
    app.pressButton('next', { pointerId: 1 });
    app.updateButtonRepeat(219);
    app.pointer.x = -1;
    assert.equal(app.buttonIsActive(), false);
    app.updateButtonRepeat(1000);
    assert.deepEqual(commands, ['next']);
    app.pointer.x = 10;
    app.updateButtonRepeat(219);
    assert.deepEqual(commands, ['next']);
    app.updateButtonRepeat(1);
    assert.deepEqual(commands, ['next', 'next']);
});

test('a held button cannot repeat through a different screen or modal dialog', () => {
    for (const change of [
        (app) => (app.screen = Screen.CONTROL_PANEL),
        (app) => (app.dialog = { title: 'Modal' }),
        (app) => (app.pointer.inside = false),
    ]) {
        const { app, commands } = harness('next');
        app.pressButton('next', { pointerId: 1 });
        change(app);
        assert.equal(app.buttonIsActive(), false);
        app.updateButtonRepeat(1000);
        assert.deepEqual(commands, ['next']);
    }
});

test('ordinary controls and modal buttons wait for release rather than repeating', () => {
    for (const action of ['choose-puzzle', 'catalog-next', 'confirm-clear-bin', 'close']) {
        const { app, commands } = harness(action);
        app.pressButton(action, { pointerId: 1 });
        assert.equal(app.pressedAction, action);
        app.updateButtonRepeat(2000);
        assert.deepEqual(commands, []);
    }
    const { app, commands } = harness('next');
    app.dialog = { title: 'Modal with an action named next' };
    app.pressButton('next', { pointerId: 1 });
    app.updateButtonRepeat(2000);
    assert.deepEqual(commands, []);
});
