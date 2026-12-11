import assert from 'node:assert/strict';
import test from 'node:test';
import { PuzzleList, PUZZLE_LIST } from '../src/input/puzzle-list.mjs';

test('continuous scrolling keeps the first and last levels reachable without empty final rows', () => {
    const list = new PuzzleList(160);
    assert.deepEqual(
        list.visibleRows.map((row) => row.id),
        Array.from({ length: 21 }, (_, i) => i + 1),
    );
    list.scrollBy(100000);
    assert.equal(list.visibleRows[0].id, 140);
    assert.equal(list.visibleRows.at(-1).id, 160);
    assert.equal(list.idAt(100, 285), 160);
    list.scrollBy(-100000);
    assert.equal(list.offset, 0);
    assert.equal(list.idAt(100, 76), 1);
});

test('partially visible rows keep hit testing aligned with their scrolled text', () => {
    const list = new PuzzleList(160);
    list.scrollTo(5);
    assert.equal(list.visibleRows.length, 22);
    assert.deepEqual(list.visibleRows[0], { id: 1, y: 71 });
    assert.equal(list.idAt(100, 76), 1);
    assert.equal(list.idAt(100, 80), 1);
    assert.equal(list.idAt(100, 81), 2);
    assert.equal(list.idAt(100, 285), 22);
    for (const [x, y] of [
        [47, 80],
        [448, 80],
        [100, 75],
        [100, 286],
    ])
        assert.equal(list.idAt(x, y), null);
});

test('wheel pixel, line and page units respect the displayed canvas scale', () => {
    const list = new PuzzleList(160);
    list.wheel(120, 0, 3);
    assert.equal(list.offset, 40);
    list.wheel(-120, 0, 3);
    assert.equal(list.offset, 0);
    list.wheel(3, 1, 3);
    assert.equal(list.offset, 3 * PUZZLE_LIST.rowHeight);
    list.wheel(1, 2, 3);
    assert.equal(list.offset, 30 + list.pageHeight);
});

test('selector arrows retain 21-row steps and opening a selection brings it into view', () => {
    const list = new PuzzleList(160);
    list.scrollPage(1);
    assert.equal(list.visibleRows[0].id, 22);
    list.scrollPage(-1);
    assert.equal(list.visibleRows[0].id, 1);
    list.show(30);
    assert.ok(list.visibleRows.some((row) => row.id === 30));
    list.show(160);
    assert.equal(list.visibleRows.at(-1).id, 160);
    list.show(1);
    assert.equal(list.offset, 0);
    const short = new PuzzleList(3);
    short.scrollPage(1);
    assert.equal(short.offset, 0);
    assert.equal(short.idAt(100, 110), null);
});
