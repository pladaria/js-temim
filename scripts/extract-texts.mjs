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
const catalog = {
    interface: {
        ...texts,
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
        upscaling: 'Upscaling',
        upscalingOriginal: 'Original pixels',
        upscalingXBRZ4x: 'xBRZ 4×',
        about: 'About',
        viewProject: 'View project on GitHub',
        gameMenu: 'Game menu',
        gameCanvas: 'The Even More Incredible Machine game',
        canvasUnsupported: 'This game requires a browser with Canvas 2D support.',
        physicsMode: 'Physics mode',
        physicsOriginal: 'Original (18.18 Hz)',
        physicsEnhanced: 'Enhanced (60 Hz, experimental)',
    },
    puzzles: Object.fromEntries(
        resources.puzzles.map((puzzle) => [
            puzzle.id,
            { title: puzzle.title, objective: puzzle.objective },
        ]),
    ),
};
const destination = new URL('../src/locales/en.json', import.meta.url);
if (process.argv.includes('--check')) {
    assert.deepEqual(
        JSON.parse(await readFile(destination, 'utf8')),
        catalog,
        'English catalog differs from the original resources and port labels',
    );
    console.log('English catalog matches the original resources and port labels.');
} else {
    await writeFile(destination, JSON.stringify(catalog, null, 4) + '\n');
    console.log('Extracted src/locales/en.json.');
}
