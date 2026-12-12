import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import english from '../src/locales/en.json' with { type: 'json' };
import { ORIGINAL_INTERFACE } from '../src/data/interface.mjs';
import { MENU_COMMAND_KEYS } from '../src/data/menu-keys.mjs';
import { Resources } from '../src/resources.mjs';
import {
    formatText,
    menus,
    puzzleHeading,
    puzzleText,
    resolveCatalog,
} from '../src/localization.mjs';

const resources = new Resources(new URL('../win31/', import.meta.url), async (url) => ({
    ok: true,
    arrayBuffer: async () => new Uint8Array(await readFile(url)).buffer,
}));
await resources.load();

// Catalogs may clean up the original double spacing while retaining every word and line break.
const wording = (text) => text.replace(/ {2,}/g, ' ');

test('English templates retain original wording with editable spacing and reordered parameters', () => {
    for (const [key, value] of Object.entries(ORIGINAL_INTERFACE.texts)) {
        if (['puzzlePrefix', 'completedSuffix', 'totalBonus'].includes(key)) continue;
        assert.equal(wording(english.interface[key]), wording(value), key);
    }
    assert.equal(puzzleHeading(resources.puzzle(1)), `PUZZLE 1: ${english.puzzles[1].title}`);
    assert.equal(
        formatText(english.interface.puzzleCompleted, { number: 12 }),
        'PUZZLE 12 COMPLETED!',
    );
    assert.equal(
        formatText(english.interface.totalBonus, { points: 700 }),
        'Total bonus points: 700',
    );
    assert.equal(
        formatText('{title} — {number} ({number})', { title: 'Traduit', number: 12 }),
        'Traduit — 12 (12)',
    );
    assert.throws(() => formatText('{unknown}', {}), /Missing text parameter/);
});

test('every original puzzle retains its ID and wording while allowing edited spacing', () => {
    assert.equal(Object.keys(english.puzzles).length, 160);
    for (const puzzle of resources.puzzles) {
        for (const field of ['title', 'objective'])
            assert.equal(
                wording(english.puzzles[puzzle.id][field]),
                wording(puzzle[field]),
                `Puzzle ${puzzle.id}: ${field}`,
            );
        assert.deepEqual(puzzleText(puzzle), english.puzzles[puzzle.id]);
    }
    const custom = { id: 1, freeform: true, title: 'My machine', objective: 'My own description' };
    assert.equal(puzzleText(custom), custom);
});

test('missing translation strings fall back independently without changing the source catalog', () => {
    const translation = resolveCatalog({
        interface: { continue: 'CONTINUAR' },
        puzzles: { 1: { title: 'Primera máquina' } },
    });
    assert.equal(translation.interface.continue, 'CONTINUAR');
    assert.equal(translation.interface.quitQuestion, english.interface.quitQuestion);
    assert.equal(translation.puzzles[1].title, 'Primera máquina');
    assert.equal(translation.puzzles[1].objective, english.puzzles[1].objective);
    assert.equal(translation.puzzles[160].title, english.puzzles[160].title);
    assert.equal(english.interface.continue, 'CONTINUE');
});

test('localized menus retain command IDs without keyboard hints', () => {
    for (const [index, original] of ORIGINAL_INTERFACE.menus.entries()) {
        assert.equal(menus[index].label, original.label);
        const supported = original.items.filter(
            (item) => !item.id || Object.hasOwn(MENU_COMMAND_KEYS, item.id),
        );
        assert.equal(menus[index].items.length, supported.length);
        for (const [itemIndex, item] of supported.entries()) {
            const localized = menus[index].items[itemIndex];
            assert.equal(localized.id, item.id);
            assert.equal(localized.label, item.label.split(/[\t\b]/)[0]);
            assert.equal(Object.hasOwn(localized, 'shortcut'), false);
        }
    }
});

test('all supported catalogs have every English key and preserve template parameters', async () => {
    const { LANGUAGES } = await import('../src/localization.mjs');
    const flatten = (value, prefix = '') =>
        typeof value === 'string'
            ? [[prefix, value]]
            : Object.entries(value).flatMap(([key, child]) => flatten(child, `${prefix}.${key}`));
    const source = flatten(english);
    for (const locale of LANGUAGES) {
        const translated = JSON.parse(
            await readFile(new URL(`../src/locales/${locale.code}.json`, import.meta.url), 'utf8'),
        );
        const actual = flatten(translated);
        assert.deepEqual(
            actual.map(([key]) => key),
            source.map(([key]) => key),
            locale.code,
        );
        for (const [index, [key, value]] of actual.entries()) {
            assert.ok(value.trim() || !source[index][1].trim(), `${locale.code}${key}`);
            assert.deepEqual(
                value.match(/\{\w+\}/g)?.sort() ?? [],
                source[index][1].match(/\{\w+\}/g)?.sort() ?? [],
                `${locale.code}${key}`,
            );
        }
    }
});

test('browser language matching respects preference order, regions and Chinese scripts', async () => {
    const { matchLanguage, initialLanguage, resolveLanguage } =
        await import('../src/localization.mjs');
    for (const [tags, expected] of [
        [['es-MX'], 'es-ES'],
        [['de-AT'], 'de'],
        [['fr-CA'], 'fr'],
        [['pt-BR'], 'pt-BR'],
        [['pt-PT'], 'pt-PT'],
        [['pt-AO'], 'pt-PT'],
        [['zh-CN'], 'zh-Hans'],
        [['zh-SG'], 'zh-Hans'],
        [['zh-TW'], 'zh-Hant'],
        [['zh-HK'], 'zh-Hant'],
        [['zh-MO'], 'zh-Hant'],
        [['zh-Hans-HK'], 'zh-Hans'],
        [['zh-Hant-CN'], 'zh-Hant'],
        [['xx-ZZ', 'nl-BE', 'en'], 'nl'],
        [['en-GB', 'es-ES'], 'en'],
        [['ja-JP'], 'ja'],
        [['xx-ZZ'], 'en'],
        [[], 'en'],
    ])
        assert.equal(matchLanguage(tags), expected, tags.join(','));
    assert.equal(initialLanguage('ru', ['ja-JP'], 'auto'), 'ru');
    assert.equal(initialLanguage('not-a-language', ['ja-JP'], 'auto'), 'ja');
    assert.equal(initialLanguage(null, ['ja-JP'], 'fr'), 'fr');
    assert.equal(resolveLanguage('../../arbitrary-file'), null);
});

test('switching languages updates retained catalog references and discards stale changes', async () => {
    const localization = await import('../src/localization.mjs');
    const retainedTexts = localization.texts;
    const retainedPuzzle = localization.catalog.puzzles[1];
    const events = [];
    const unsubscribe = localization.onLanguageChange((event) => events.push(event.language));
    try {
        await localization.setLanguage('es-ES');
        assert.equal(retainedTexts.continue, 'CONTINUAR');
        assert.equal(retainedPuzzle.title, 'TUTORIAL: ENCESTA LA PELOTA');
        assert.equal(retainedPuzzle, localization.catalog.puzzles[1]);
        assert.equal(localization.language, 'es-ES');
        assert.equal(localization.menus[0].label, 'Sonido');
        await Promise.all([localization.setLanguage('de'), localization.setLanguage('ja')]);
        assert.equal(localization.language, 'ja');
        assert.equal(retainedTexts.continue, '続ける');
        assert.deepEqual(events, ['es-ES', 'ja']);
        await assert.rejects(() => localization.setLanguage('unknown'), /Unknown language/);
    } finally {
        unsubscribe();
        await localization.setLanguage('en');
    }
});
