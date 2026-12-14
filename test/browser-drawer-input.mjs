import assert from 'node:assert/strict';

export async function checkDrawerInput({ evaluate, send, screenshot }) {
    const initial = await evaluate(`({ id: temim.world.puzzle.id,
        save: structuredClone(temim.save.data), suspended: temim.suspended })`);
    const point = (x, y) =>
        evaluate(`(() => {
        const b = temim.canvas.getBoundingClientRect();
        return { x: b.left + ${x} * b.width / 640, y: b.top + ${y} * b.height / 440 };
    })()`);
    const settle = () => evaluate('new Promise(resolve => requestAnimationFrame(resolve))');
    const mouse = async (type, x, y) => {
        await send('Input.dispatchMouseEvent', {
            type,
            ...(await point(x, y)),
            button: type === 'mouseMoved' ? 'none' : 'left',
            buttons: type === 'mouseReleased' ? 0 : 1,
            clickCount: 1,
        });
        await settle();
    };
    const touch = async (type, x, y) => {
        await send('Input.dispatchTouchEvent', {
            type,
            touchPoints:
                type === 'touchEnd' || type === 'touchCancel'
                    ? []
                    : [{ ...(await point(x, y)), id: 1, radiusX: 2, radiusY: 2, force: 1 }],
        });
        await settle();
    };
    const prepare = async (puzzle = 1, id = 20) =>
        evaluate(`(() => {
        delete temim.save.data.machines['puzzle:${puzzle}'];
        temim.openPuzzle(${puzzle}); temim.command('edit');
        const inventory = temim.inventory(), index = inventory.findIndex(p => p.id === ${id});
        if (index < 0) throw new Error('Missing drawer item');
        temim.inventoryPage = Math.floor(index / 5); temim.draw();
        const region = temim.ui.regions.find(r => r.action === 'part:${id}');
        return { x: region.x + region.width / 2, y: region.y + region.height / 2 };
    })()`);
    const destination = async (valid = true) =>
        evaluate(`(() => {
        const source = temim.world.part(20);
        for (let y=56;y<300;y+=16) for (let x=96;x<500;x+=16) {
            const p = temim.editor.previewPlacement(source,
                x+temim.camera.x-source.width/2, y+temim.camera.y-source.height/2);
            if (p.valid === ${valid}) return { x, y };
        }
        throw new Error('Missing ${valid ? 'valid' : 'blocked'} destination');
    })()`);
    try {
        await evaluate('temim.suspended = false');
        let source = await prepare(),
            end = await destination();
        await mouse('mousePressed', source.x, source.y);
        await mouse('mouseMoved', end.x, end.y);
        assert.equal(await evaluate('temim.world.part(20).group'), 'inventory');
        assert.equal(await evaluate('temim.pendingPlacement().valid'), true);
        let preview = await evaluate(
            '[temim.pendingPlacement().part.x, temim.pendingPlacement().part.y]',
        );
        await mouse('mouseReleased', end.x, end.y);
        assert.deepEqual(
            await evaluate('[temim.world.part(20).x, temim.world.part(20).y]'),
            preview,
        );
        assert.equal(await evaluate('temim.world.part(20).group'), 'placed');
        assert.equal(await evaluate('temim.placementDrag'), null);
        await evaluate('temim.editor.undo(); temim.draw()');
        assert.equal(await evaluate('temim.world.part(20).group'), 'inventory');

        source = await prepare();
        end = await destination(false);
        await mouse('mousePressed', source.x, source.y);
        await mouse('mouseMoved', end.x, end.y);
        assert.equal(await evaluate('temim.pendingPlacement().valid'), false);
        await mouse('mouseReleased', end.x, end.y);
        assert.equal(await evaluate('temim.world.part(20).group'), 'inventory');
        assert.equal(await evaluate('temim.pendingPart'), null);
        assert.equal(await evaluate('temim.editor.history.length'), 0);

        source = await prepare();
        await mouse('mousePressed', source.x, source.y);
        await mouse('mouseReleased', source.x, source.y);
        assert.equal(await evaluate('temim.pendingPart.id'), 20, 'A click still carries the part');
        await mouse('mousePressed', 320, 224);
        await mouse('mouseReleased', 320, 224);
        assert.deepEqual(
            await evaluate('[temim.world.part(20).x, temim.world.part(20).y]'),
            [312, 216],
        );

        await prepare(1, 14);
        const shaft = await evaluate(`(() => {
            const editor = temim.editor;
            editor.beginConnection(14);
            const points = [8, 9, 2].map(id => {
                const target = temim.connectionTargets().find(t => t.part.id === id);
                return { x: target.x-temim.camera.x, y: target.y-temim.camera.y };
            });
            for (const id of [8, 9]) editor.connection.attach(temim.world.part(id));
            temim.draw();
            return points;
        })()`);
        await mouse('mousePressed', shaft[0].x, shaft[0].y);
        await mouse('mouseMoved', shaft[2].x, shaft[2].y);
        assert.equal(await evaluate('temim.connectionTarget().part.id'), 2);
        await mouse('mouseReleased', shaft[2].x, shaft[2].y);
        assert.deepEqual(await evaluate('temim.world.part(14).belt'), [2, 9]);
        assert.deepEqual(
            await evaluate("temim.save.loadMachine('puzzle:1').find(p => p.id === 14).belt"),
            [2, 9],
        );
        await evaluate('temim.editor.undo(); temim.draw()');
        assert.deepEqual(await evaluate('temim.world.part(14).belt'), [8, 9]);

        await send('Emulation.setDeviceMetricsOverride', {
            width: 390,
            height: 844,
            deviceScaleFactor: 2,
            mobile: true,
        });
        await send('Emulation.setTouchEmulationEnabled', { enabled: true, maxTouchPoints: 2 });
        source = await prepare();
        end = await destination();
        await touch('touchStart', source.x, source.y);
        await touch('touchMove', end.x, end.y);
        assert.ok(await evaluate('temim.placementDrag?.moved'));
        preview = await evaluate(
            '[temim.pendingPlacement().part.x, temim.pendingPlacement().part.y]',
        );
        await touch('touchEnd');
        assert.equal(await evaluate('temim.world.part(20).group'), 'placed');
        assert.deepEqual(
            await evaluate('[temim.world.part(20).x, temim.world.part(20).y]'),
            preview,
        );

        source = await prepare();
        end = await destination();
        await touch('touchStart', source.x, source.y);
        await touch('touchMove', end.x, end.y);
        await touch('touchCancel');
        assert.equal(await evaluate('temim.world.part(20).group'), 'inventory');
        assert.equal(await evaluate('temim.pendingPart'), null);
        assert.equal(await evaluate('temim.editor.history.length'), 0);

        source = await prepare(25, 15);
        await touch('touchStart', source.x, source.y);
        const anchor = await evaluate(`(() => {
            const target = temim.connectionTargets().find(t => t.part.id === 9);
            return { x: target.x-temim.camera.x, y: target.y-temim.camera.y };
        })()`);
        await touch('touchMove', anchor.x, anchor.y);
        assert.equal(await evaluate('temim.connectionTarget().part.id'), 9);
        if (screenshot) await screenshot('rope-first-connection');
        await touch('touchEnd');
        assert.equal(await evaluate('temim.editor.connection.first.id'), 9);
        assert.equal(await evaluate('temim.placementDrag'), null);
        const second = await evaluate(`(() => {
            const target = temim.connectionTargets().find(t => t.part.id === 11);
            return { x: target.x-temim.camera.x, y: target.y-temim.camera.y };
        })()`);
        await touch('touchStart', second.x, second.y);
        await touch('touchEnd');
        assert.equal(await evaluate('temim.editor.connection'), null);
        assert.deepEqual(await evaluate('temim.world.part(15).ropes[0].connection.parts'), [9, 11]);
        const saved = await evaluate(`temim.save.loadMachine('puzzle:25').find(p => p.id === 15)
            .ropes[0].connection.parts`);
        assert.deepEqual(saved, [9, 11]);
        await touch('touchStart', anchor.x, anchor.y);
        const third = await evaluate(`(() => {
            const target = temim.connectionTargets().find(t => t.part.id === 10);
            return { x: target.x-temim.camera.x, y: target.y-temim.camera.y };
        })()`);
        await touch('touchMove', third.x, third.y);
        await touch('touchEnd');
        assert.deepEqual(
            await evaluate('temim.world.part(15).ropes[0].connection.parts'),
            [10, 11],
        );
        assert.deepEqual(
            await evaluate(`temim.save.loadMachine('puzzle:25').find(p => p.id === 15)
            .ropes[0].connection.parts`),
            [10, 11],
        );
        await evaluate('temim.editor.undo(); temim.draw()');
        assert.deepEqual(await evaluate('temim.world.part(15).ropes[0].connection.parts'), [9, 11]);
        await evaluate('temim.editor.undo(); temim.draw()');
        assert.equal(await evaluate('temim.world.part(15).group'), 'inventory');
        return {
            mouseDrag: true,
            touchDrag: true,
            invalidDrop: true,
            touchCancel: true,
            clickPlacement: true,
            ropeFirstAnchor: true,
            ropeCompletion: true,
            mouseBeltReconnection: true,
            touchRopeReconnection: true,
            undo: true,
        };
    } finally {
        await send('Emulation.setTouchEmulationEnabled', { enabled: false });
        await send('Emulation.clearDeviceMetricsOverride');
        await evaluate(`temim.cancelPlacementDrag(); temim.editor?.cancelConnection();
            temim.dialog = null; temim.save.data = ${JSON.stringify(initial.save)};
            temim.openPuzzle(${initial.id}); temim.save.write();
            temim.suspended = ${initial.suspended}; temim.draw()`);
    }
}
