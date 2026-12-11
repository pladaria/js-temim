import assert from 'node:assert/strict';

// Native mouse events exercise capture, release and the actual canvas hit regions.
export async function checkButtons({ evaluate, send }) {
    const initial = await evaluate(`({ id: temim.world.puzzle.id,
        save: structuredClone(temim.save.data), suspended: temim.suspended })`);
    let mouseDown = false;
    const mouse = async (type, x, y) => {
        const bounds = await evaluate(`(() => {
            const b = temim.canvas.getBoundingClientRect();
            return { left: b.left, top: b.top, width: b.width, height: b.height };
        })()`);
        if (type !== 'mouseMoved') mouseDown = type === 'mousePressed';
        await send('Input.dispatchMouseEvent', {
            type,
            x: bounds.left + (x * bounds.width) / 640,
            y: bounds.top + (y * bounds.height) / 440,
            button: type === 'mouseMoved' ? 'none' : 'left',
            buttons: mouseDown ? 1 : 0,
            clickCount: 1,
        });
        await evaluate('temim.draw()');
    };
    const region = async (action) => {
        const bounds = await evaluate(`temim.ui.regions.find(r =>
            r.action === ${JSON.stringify(action)})`);
        assert.ok(bounds, `Missing button: ${action}`);
        return {
            ...bounds,
            centerX: bounds.x + bounds.width / 2,
            centerY: bounds.y + bounds.height / 2,
        };
    };
    const press = async (action) => {
        const bounds = await region(action);
        await mouse('mouseMoved', bounds.centerX, bounds.centerY);
        await mouse('mousePressed', bounds.centerX, bounds.centerY);
        assert.equal(await evaluate('temim.pressedAction'), action);
        return bounds;
    };
    const release = async (bounds) => mouse('mouseReleased', bounds.centerX, bounds.centerY);
    const click = async (action) => release(await press(action));
    const command = async (action) =>
        evaluate(`temim.command(${JSON.stringify(action)}); temim.draw()`);
    const sprite = async (frame, x, y, asset = 74, columns = null) => {
        const matches = await evaluate(`(() => {
            const cursor = temim.ui.cursor;
            try {
                temim.ui.cursor = () => false;
                temim.draw();
                const shape = temim.resources.shape(${asset});
                const bounds = shape.frames[${frame}];
                const source = temim.sprites.surface(shape).getContext('2d').getImageData(
                    bounds.x, bounds.y, bounds.width, bounds.height).data;
                const scale = temim.options.renderScale;
                const target = temim.context.getImageData(${x} * scale, ${y} * scale,
                    bounds.width * scale, bounds.height * scale).data;
                for (let py = 0; py < bounds.height; py++) {
                    for (let px = 0; px < (${columns} ?? bounds.width); px++) {
                        const expected = (py * bounds.width + px) * 4;
                        if (source[expected + 3] !== 255) continue;
                        const actual = ((py * scale) * bounds.width * scale + px * scale) * 4;
                        for (let c = 0; c < 4; c++)
                            if (source[expected + c] !== target[actual + c]) return false;
                    }
                }
                return true;
            } finally { temim.ui.cursor = cursor; }
        })()`);
        assert.equal(matches, true, `Original pressed sprite ${asset}:${frame}`);
    };
    try {
        // Advance the hold clock explicitly so tests do not depend on host rendering speed.
        await evaluate('temim.suspended = true');
        await command('puzzles');
        await evaluate('temim.puzzleList.scrollTo(210); temim.draw()');
        let button = await press('previous');
        await sprite(38, 468, 70);
        assert.equal(await evaluate('temim.puzzleList.offset'), 0);
        await release(button);
        assert.equal(await evaluate('temim.puzzleList.offset'), 0);
        button = await press('next');
        await sprite(40, 468, 272);
        await evaluate('temim.updateButtonRepeat(219)');
        assert.equal(await evaluate('temim.puzzleList.offset'), 210);
        await evaluate('temim.updateButtonRepeat(1)');
        assert.equal(await evaluate('temim.puzzleList.offset'), 420);
        await release(button);
        assert.equal(await evaluate('temim.puzzleList.offset'), 420, 'Release must not page twice');
        button = await press('choose-puzzle');
        await sprite(17, 512, 302);
        await mouse('mouseMoved', 450, 310);
        await sprite(16, 512, 302);
        await mouse('mouseReleased', 450, 310);
        assert.equal(await evaluate('temim.screen'), 'puzzles');
        await click('choose-puzzle');
        assert.equal(await evaluate('temim.screen'), 'control-panel');

        await evaluate('temim.save.data.preferences.volume = 4');
        button = await press('volume-down');
        await sprite(40, 88, 111);
        assert.equal(await evaluate('temim.save.data.preferences.volume'), 3);
        await evaluate('temim.updateButtonRepeat(440)');
        assert.equal(await evaluate('temim.save.data.preferences.volume'), 2);
        await release(button);
        assert.equal(await evaluate('temim.heldButton'), null);

        await click('confirm-reset');
        assert.ok(await evaluate('temim.dialog'));
        button = await press('reset');
        await sprite(45, button.x, button.y, 74, 8);
        await mouse('mouseMoved', 410, 250);
        await mouse('mouseReleased', 410, 250);
        assert.ok(await evaluate('temim.dialog'), 'Releasing outside must cancel a modal button');
        await click('close');
        assert.equal(await evaluate('temim.dialog'), null);
        await click('confirm-reset');
        button = await press('close');
        await evaluate("temim.showDialog('Replacement', 'Replacement'); temim.draw()");
        await release(button);
        assert.equal(await evaluate('temim.dialog.title'), 'Replacement');
        await command('close');

        await command('freeform');
        await command('catalog');
        button = await press('catalog-next');
        await sprite(40, 436, 304);
        assert.equal(await evaluate('temim.catalogPage'), 0);
        await release(button);
        assert.equal(await evaluate('temim.catalogPage'), 1);
        button = await press('confirm-clear-bin');
        await sprite(32, 476, 292);
        await release(button);
        assert.ok(await evaluate('temim.dialog'));
        await click('close');
        for (const type of [0, 1, 2, 3, 4, 5, 6]) await command(`catalog-part:${type}`);
        button = await press('edit');
        await sprite(17, 400, 292);
        await release(button);
        assert.equal(await evaluate('temim.screen'), 'machine');
        button = await press('inventory-down');
        await sprite(41, 605, 69, 100);
        assert.equal(await evaluate('temim.inventoryPage'), 1);
        await evaluate('temim.updateButtonRepeat(165)');
        assert.equal(await evaluate('temim.inventoryPage'), 0);
        await release(button);
        button = await press('inventory-up');
        await sprite(40, 584, 69, 100);
        await evaluate("window.dispatchEvent(new Event('blur')); temim.draw()");
        assert.equal(await evaluate('temim.heldButton'), null);
        await release(button);
        const keyboard = await evaluate(`(() => {
            temim.suspended = false;
            const key = value => temim.keyDown(new KeyboardEvent('keydown',
                { key: value, cancelable: true }));
            const preferences = JSON.stringify(temim.save.data.preferences);
            for (const modifier of ['ctrlKey', 'metaKey']) {
                for (const value of ['s', 'm', 'S', 'M']) {
                    const event = new KeyboardEvent('keydown',
                        { key: value, [modifier]: true, cancelable: true });
                    temim.keyDown(event);
                    if (event.defaultPrevented ||
                        JSON.stringify(temim.save.data.preferences) !== preferences) return false;
                }
            }
            for (const [label, shortcut] of [['Continue', 'c'], ['Replay', 'r'], ['Advance', 'a']]) {
                temim.showDialog('Shortcut', 'Shortcut');
                temim.dialog.buttons = [{ label, action: 'close' }];
                key(shortcut);
                if (temim.dialog) return false;
            }
            temim.showDialog('Shared initial', 'Shared initial');
            temim.dialog.buttons = [{ label: 'Replay', action: 'close' },
                { label: 'Restart', action: 'close' }];
            key('r');
            if (!temim.dialog) return false;
            key('Escape');
            temim.command('puzzles');
            const select = document.createElement('select');
            const event = new KeyboardEvent('keydown', { key: ' ', cancelable: true });
            Object.defineProperty(event, 'target', { value: select });
            temim.keyDown(event);
            if (temim.screen !== 'puzzles') return false;
            key(' ');
            temim.suspended = true;
            return temim.screen === 'control-panel';
        })()`);
        assert.equal(keyboard, true, 'Original shortcuts and language-selector isolation');
        return {
            selector: true,
            dialogs: true,
            catalog: true,
            inventory: true,
            holdRepeat: true,
            keyboard: true,
        };
    } finally {
        if (mouseDown) await mouse('mouseReleased', 410, 250);
        await evaluate(`temim.heldButton = null; temim.pressedAction = null;
            temim.dialog = null; temim.save.data = ${JSON.stringify(initial.save)};
            temim.openPuzzle(${initial.id});
            temim.audio.configure(temim.save.data.preferences); temim.save.write();
            temim.suspended = ${initial.suspended}; temim.draw()`);
    }
}
