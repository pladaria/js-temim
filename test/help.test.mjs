import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import { HelpArchive } from '../src/io/help.mjs';

const bytes = new Uint8Array(await readFile(new URL('../win31/TIMHELP.HLP', import.meta.url)));

test('original WinHelp topics retain formatting, inline pictures and working topic links', () => {
    const help = new HelpArchive(bytes);
    assert.equal(help.title, 'TIM Windows');
    assert.equal(help.topics.size, 10);
    assert.equal(help.topics.get(16).title, 'Contents');
    assert.equal(help.topics.get(25).title, 'Sample Solution');
    const contents = help.topics.get(16).blocks.flatMap((block) => block.runs);
    assert.deepEqual(
        contents
            .filter((run) => run.link !== null && run.link !== undefined)
            .map((run) => run.link),
        [17, 18, 19, 20, 21, 22, 23, 24, 25],
    );
    const text = [...help.topics.values()]
        .flatMap((t) => t.blocks.flatMap((b) => b.runs))
        .map((run) => run.text ?? '')
        .join('');
    assert.match(text, /Preset parts cannot be moved/);
    assert.match(text, /click the right mouse button/);
    for (const topic of help.topics.values())
        for (const block of topic.blocks)
            for (const run of block.runs)
                if (run.link !== null && run.link !== undefined)
                    assert.ok(help.topics.has(run.link));
});

test('all 19 original help pictures decode their RLE pixels and palette', () => {
    const help = new HelpArchive(bytes);
    for (let id = 0; id < 19; id++) {
        const bitmap = help.bitmap(id);
        assert.ok(bitmap.width && bitmap.height);
        assert.equal(bitmap.rgba.length, bitmap.width * bitmap.height * 4);
        assert.ok(bitmap.indices.every((value) => value < 16));
    }
    const screenshot = help.bitmap(6);
    assert.deepEqual([screenshot.width, screenshot.height], [480, 360]);
    assert.throws(() => new HelpArchive(bytes.slice(0, -100)), /truncated/);
});
