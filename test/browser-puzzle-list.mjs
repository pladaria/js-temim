import assert from 'node:assert/strict';

export async function checkPuzzleList({ evaluate, send }) {
    const initial = await evaluate(`({ id: temim.world.puzzle.id,
        save: structuredClone(temim.save.data), suspended: temim.suspended })`);
    const point = async (x, y) =>
        evaluate(`(() => {
        const b = temim.canvas.getBoundingClientRect();
        return { x: b.left + ${x} * b.width / 640, y: b.top + ${y} * b.height / 440 };
    })()`);
    const settle = () => evaluate('new Promise(resolve => requestAnimationFrame(resolve))');
    const wheel = async (x, y, deltaY) => {
        await send('Input.dispatchMouseEvent', {
            type: 'mouseWheel',
            ...(await point(x, y)),
            deltaX: 0,
            deltaY,
        });
        await settle();
    };
    const click = async (x, y, clickCount = 1) => {
        const position = await point(x, y);
        await send('Input.dispatchMouseEvent', { type: 'mouseMoved', ...position });
        for (const type of ['mousePressed', 'mouseReleased']) {
            await send('Input.dispatchMouseEvent', {
                type,
                ...position,
                button: 'left',
                buttons: type === 'mousePressed' ? 1 : 0,
                clickCount,
            });
        }
        await settle();
    };
    const touch = async (type, x, y) => {
        const touchPoints =
            type === 'touchEnd' || type === 'touchCancel'
                ? []
                : [{ ...(await point(x, y)), id: 1, radiusX: 2, radiusY: 2, force: 1 }];
        await send('Input.dispatchTouchEvent', { type, touchPoints });
        await settle();
    };
    const selector = async () => evaluate(`temim.command('puzzles'); temim.draw()`);
    try {
        await evaluate('temim.suspended = false; temim.save.data.highestUnlocked = 3');
        await selector();
        await wheel(100, 150, 120);
        assert.ok(await evaluate('temim.puzzleList.offset > 0'));
        const offset = await evaluate('temim.puzzleList.offset');
        await wheel(300, 40, 120);
        assert.equal(await evaluate('temim.puzzleList.offset'), offset, 'Wheel stays within list');
        await wheel(100, 150, 100000);
        assert.equal(await evaluate('temim.puzzleList.visibleRows.at(-1).id'), 160);
        assert.equal(
            await evaluate('temim.puzzleList.offset === temim.puzzleList.maximumOffset'),
            true,
        );
        await wheel(100, 150, -100000);
        assert.equal(await evaluate('temim.puzzleList.offset'), 0);

        await click(100, 91);
        assert.equal(await evaluate('temim.selectionId'), 2);
        assert.equal(await evaluate('temim.screen'), 'puzzles', 'Single click only selects');
        await click(100, 91, 2);
        assert.equal(await evaluate('temim.screen'), 'control-panel');
        assert.equal(await evaluate('temim.world.puzzle.id'), 2);
        await selector();
        await click(100, 111);
        await click(100, 111, 2);
        assert.equal(await evaluate('temim.world.puzzle.id'), 2, 'Locked double click cannot open');
        assert.equal(await evaluate('temim.screen'), 'puzzles');
        assert.ok(await evaluate('temim.dialog'));
        await evaluate("temim.command('close'); temim.draw()");

        await send('Emulation.setTouchEmulationEnabled', { enabled: true, maxTouchPoints: 2 });
        await selector();
        await touch('touchStart', 100, 271);
        assert.equal(await evaluate('temim.dialog'), null, 'Touch down must not select a red row');
        await touch('touchMove', 100, 201);
        assert.ok(await evaluate('Math.abs(temim.puzzleList.offset - 70) < 1'));
        await touch('touchEnd');
        assert.equal(await evaluate('temim.dialog'), null, 'Dragging must not trigger password');
        assert.equal(await evaluate('temim.selectionId'), 2, 'Dragging must not change selection');
        assert.equal(await evaluate('temim.puzzleListTouch'), null);
        await evaluate('temim.puzzleList.scrollTo(0); temim.draw()');
        await touch('touchStart', 100, 81);
        await touch('touchEnd');
        assert.equal(await evaluate('temim.selectionId'), 1, 'A tap still selects its row');
        assert.equal(await evaluate('temim.screen'), 'puzzles');
        await touch('touchStart', 100, 111);
        await touch('touchCancel');
        assert.equal(await evaluate('temim.dialog'), null, 'Cancelled touch must not select');
        assert.equal(await evaluate('temim.puzzleListTouch'), null);
        await touch('touchStart', 100, 111);
        await touch('touchEnd');
        assert.ok(await evaluate('temim.dialog'), 'Tapping a locked row still asks for password');
        return {
            wheel: true,
            doubleClick: true,
            touchDrag: true,
            touchTap: true,
            lockedLevels: true,
        };
    } finally {
        await send('Emulation.setTouchEmulationEnabled', { enabled: false });
        await evaluate(`temim.puzzleListTouch = null; temim.heldButton = null;
            temim.dialog = null; temim.save.data = ${JSON.stringify(initial.save)};
            temim.openPuzzle(${initial.id}); temim.save.write();
            temim.suspended = ${initial.suspended}; temim.draw()`);
    }
}
