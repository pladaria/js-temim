import assert from 'node:assert/strict';
import test from 'node:test';
import { layoutParagraph } from '../src/graphics/text.mjs';

// Fixed integer advances isolate the original layout rules from OS font substitution.
const measure = (text) => text.length * 5;

test('original paragraphs center the whole block and keep a shared left edge', () => {
    assert.deepEqual(layoutParagraph('ONE TWO THREE', 50, 68, 10, measure), {
        lines: ['ONE TWO', 'THREE'],
        x: 7,
        y: 24,
    });
    assert.deepEqual(layoutParagraph('ONE TWO\r\nTHREE', 50, 68, 10, measure), {
        lines: ['ONE TWO', 'THREE'],
        x: 7,
        y: 24,
    });
});

test('original wrapping starts a new line when a word exactly reaches the right limit', () => {
    assert.deepEqual(layoutParagraph('ONE TWO', 35, 40, 10, measure), {
        lines: ['ONE', 'TWO'],
        x: 9,
        y: 10,
    });
});

test('original paragraph capacity reserves a line and stops at the seven-line height limit', () => {
    assert.deepEqual(
        layoutParagraph('ONE\nTWO\nTHREE\nFOUR\nFIVE\nSIX\nSEVEN', 50, 100, 10, measure),
        { lines: ['ONE', 'TWO', 'THREE', 'FOUR', 'FIVE', 'SIX'], x: 12, y: 20 },
    );
    assert.deepEqual(layoutParagraph('ONE\nTWO\nTHREE', 50, 25, 10, measure), {
        lines: ['ONE', 'TWO'],
        x: 17,
        y: 3,
    });
});

test('Chinese and Japanese descriptions wrap at word boundaries without spaces', () => {
    for (const [locale, text] of [
        ['zh-Hans', '让篮球穿过篮筐。'],
        ['zh-Hant', '讓籃球穿過籃框。'],
        ['ja', 'バスケットボールをゴールに通してください。'],
    ]) {
        const layout = layoutParagraph(text, 60, 100, 10, (value) => [...value].length * 5, locale);
        assert.ok(layout.lines.length > 1 || text.length < 12);
        assert.equal(layout.lines.join(''), text);
        assert.ok(layout.lines.every((line) => !/^[、。，．！？）」』】]/.test(line)));
    }
});
