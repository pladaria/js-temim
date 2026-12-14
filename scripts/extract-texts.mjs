import assert from 'node:assert/strict';
import { readFile, writeFile } from 'node:fs/promises';
import { ORIGINAL_INTERFACE } from '../src/data/interface.mjs';
import { MENU_GROUP_KEYS, MENU_COMMAND_KEYS } from '../src/data/menu-keys.mjs';
import { Resources } from '../src/resources.mjs';

// Read original resources as data; never execute the Windows program.
const resources = new Resources(new URL('../win31/', import.meta.url), async (url) => ({
    ok: true,
    arrayBuffer: async () => new Uint8Array(await readFile(url)).buffer,
}));
await resources.load();
const { puzzlePrefix, completedSuffix, totalBonus, ...texts } = ORIGINAL_INTERFACE.texts;
const spacing = (text) => text.replace(/ {2,}/g, ' ');
// Catalogs may edit spacing without changing the original words or template parameters.
const comparable = (value) =>
    typeof value === 'string'
        ? spacing(value)
        : Object.fromEntries(Object.entries(value).map(([key, child]) => [key, comparable(child)]));
const catalog = {
    interface: {
        ...Object.fromEntries(Object.entries(texts).map(([key, text]) => [key, spacing(text)])),
        puzzleTitle: `${puzzlePrefix}{number}: {title}`,
        puzzleCompleted: `${puzzlePrefix}{number}${completedSuffix}`,
        totalBonus: `${totalBonus}{points}`,
        controlPanel: 'Control Panel',
        gravity: 'Gravity',
        airPressure: 'Air Pressure',
    },
    menus: {
        groups: Object.fromEntries(
            ORIGINAL_INTERFACE.menus.map((group, index) => [MENU_GROUP_KEYS[index], group.label]),
        ),
        commands: Object.fromEntries(
            ORIGINAL_INTERFACE.menus
                .flatMap((group) => group.items)
                .filter((item) => item.id && Object.hasOwn(MENU_COMMAND_KEYS, item.id))
                .map((item) => [MENU_COMMAND_KEYS[item.id], item.label.split(/[\t\b]/)[0]]),
        ),
    },
    browser: {
        title: 'The Even More Incredible Machine',
        language: 'Language',
        graphics: 'Graphics',
        gameState: 'Game state',
        exportState: 'Export state',
        importState: 'Import state',
        fullscreen: 'Full screen',
        ropeAntialiasing: 'Antialias ropes and belts',
        upscaling: 'Upscaling',
        upscalingOriginal: 'Original pixels',
        upscalingXBRZ4x: 'xBRZ 4×',
        about: 'About',
        viewProject: 'View project on GitHub',
        gameMenu: 'Game menu',
        gameCanvas: 'The Even More Incredible Machine game',
        canvasUnsupported: 'This game requires a browser with Canvas 2D support.',
        smoothAnimations: 'Smooth animations',
    },
    puzzles: Object.fromEntries(
        resources.puzzles.map((puzzle) => [
            puzzle.id,
            { title: spacing(puzzle.title), objective: spacing(puzzle.objective) },
        ]),
    ),
};
const destination = new URL('../src/locales/en.json', import.meta.url);
if (process.argv.includes('--check')) {
    assert.deepEqual(
        comparable(JSON.parse(await readFile(destination, 'utf8'))),
        comparable(catalog),
        'English catalog differs from the original resources and port labels',
    );
    console.log('English catalog matches the original resources and port labels.');
} else {
    await writeFile(destination, JSON.stringify(catalog, null, 4) + '\n');
    console.log('Extracted src/locales/en.json.');
}
