import assert from 'node:assert/strict';
import { readFile, writeFile } from 'node:fs/promises';
import { ORIGINAL_INTERFACE } from '../src/data/interface.mjs';
import { MENU_GROUP_KEYS, MENU_COMMAND_KEYS } from '../src/data/menu-keys.mjs';
import { Resources } from '../src/resources.mjs';
import { HelpArchive } from '../src/io/help.mjs';

// Read original resources as data; never execute the Windows program.
const resources = new Resources(new URL('../win31/', import.meta.url), async (url) => ({
    ok: true,
    arrayBuffer: async () => new Uint8Array(await readFile(url)).buffer,
}));
await resources.load();
const help = new HelpArchive(await resources.bytes('TIMHELP.HLP'));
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
        gameMenu: 'Game menu',
        gameCanvas: 'The Even More Incredible Machine game',
        canvasUnsupported: 'This game requires a browser with Canvas 2D support.',
        helpTopic: 'Help topic',
        closeHelp: 'Close help',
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
    help: {
        title: help.title,
        topics: Object.fromEntries(
            [...help.topics.values()].map((topic) => [
                topic.id,
                {
                    title: topic.title,
                    paragraphs: Object.fromEntries(
                        topic.blocks.map((block, index) => [
                            index + 1,
                            Object.fromEntries(
                                block.runs.flatMap((run, runIndex) =>
                                    run.text === undefined ? [] : [[runIndex + 1, run.text]],
                                ),
                            ),
                        ]),
                    ),
                },
            ]),
        ),
    },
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
