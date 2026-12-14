import assert from 'node:assert/strict';
import { checkUpscaling } from '../test/browser-upscaling.mjs';
import { checkSpeakerWaves } from '../test/browser-speaker-waves.mjs';
import { checkGraphics } from '../test/browser-graphics.mjs';
import { checkMachinePreview } from '../test/browser-machine-preview.mjs';
import { checkAnimations } from '../test/browser-animations.mjs';
import { checkButtons } from '../test/browser-buttons.mjs';
import { checkPuzzleList } from '../test/browser-puzzle-list.mjs';
import { checkDrawerInput } from '../test/browser-drawer-input.mjs';
import { checkInclineOrientation } from '../test/browser-incline-orientation.mjs';
import { checkAudio } from '../test/browser-audio.mjs';
import { checkLocalization } from '../test/browser-localization.mjs';
import { checkLanguages } from '../test/browser-languages.mjs';
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createDevelopmentServer } from './serve.mjs';

const profile = await mkdtemp(join(tmpdir(), 'temim-browser-'));
const server = createDevelopmentServer();
server.listen(0, '127.0.0.1');
await once(server, 'listening');
const base = `http://127.0.0.1:${server.address().port}/`;
const chrome = spawn(
    process.env.CHROME_BIN ?? 'google-chrome',
    [
        '--headless=new',
        '--no-sandbox',
        '--disable-gpu',
        '--disable-dev-shm-usage',
        '--no-first-run',
        '--no-default-browser-check',
        '--remote-debugging-port=0',
        `--user-data-dir=${profile}`,
        '--window-size=1280,900',
        'about:blank',
    ],
    { stdio: ['ignore', 'ignore', 'pipe'] },
);
let socket;
try {
    const debuggingUrl = await new Promise((resolve, reject) => {
        let output = '';
        const timeout = setTimeout(() => reject(new Error('Chrome startup timed out')), 15000);
        chrome.once('error', (error) => {
            clearTimeout(timeout);
            reject(error);
        });
        chrome.stderr.on('data', (data) => {
            output += data.toString();
            const match = output.match(/DevTools listening on (ws:\/\/[^\s]+)/);
            if (match) {
                clearTimeout(timeout);
                resolve(match[1]);
            }
        });
    });
    const address = new URL(debuggingUrl);
    const targets = await (await fetch(`http://${address.host}/json/list`)).json();
    socket = new WebSocket(targets.find((target) => target.type === 'page').webSocketDebuggerUrl);
    await new Promise((resolve, reject) => {
        socket.addEventListener('open', resolve, { once: true });
        socket.addEventListener('error', reject, { once: true });
    });
    const pending = new Map();
    const exceptions = [];
    let nextId = 0;
    socket.addEventListener('message', ({ data }) => {
        const message = JSON.parse(data);
        if (message.id) {
            const task = pending.get(message.id);
            if (!task) return;
            pending.delete(message.id);
            if (message.error) task.reject(message.error);
            else task.resolve(message.result);
        } else if (message.method === 'Runtime.exceptionThrown') {
            exceptions.push(message.params.exceptionDetails);
        }
    });
    const send = (method, params = {}) =>
        new Promise((resolve, reject) => {
            const id = ++nextId;
            pending.set(id, { resolve, reject });
            socket.send(JSON.stringify({ id, method, params }));
        });
    const evaluate = async (expression) => {
        const result = await send('Runtime.evaluate', {
            expression,
            awaitPromise: true,
            returnByValue: true,
        });
        assert.ok(!result.exceptionDetails, JSON.stringify(result.exceptionDetails));
        return result.result.value;
    };
    await send('Runtime.enable');
    await send('Page.enable');
    await send('Page.navigate', { url: base });
    await evaluate(`new Promise((resolve, reject) => {
        const deadline = Date.now() + 15000;
        const timer = setInterval(() => {
            if (globalThis.temim) { clearInterval(timer); resolve(true); }
            else if (Date.now() > deadline) {
                clearInterval(timer); reject('App startup timed out');
            }
        }, 20);
    })`);
    assert.equal(await evaluate('temim.screen'), 'startup');
    const screenshot = async (name) => {
        const url = await evaluate('document.querySelector("canvas").toDataURL("image/png")');
        const path = join(tmpdir(), `temim-${name}.png`);
        await writeFile(path, Buffer.from(url.split(',')[1], 'base64'));
        return path;
    };
    const publisherImage = await screenshot('publisher');
    await evaluate('temim.openDemonstration(); temim.draw()');
    assert.equal(await evaluate('temim.screen'), 'title');
    const titleImage = await screenshot('title');
    const logicalCanvas = await evaluate('[temim.options.width, temim.options.height]');
    const renderScale = await evaluate('temim.options.renderScale');
    const backingCanvas = await evaluate('[temim.canvas.width, temim.canvas.height]');
    assert.deepEqual(
        backingCanvas,
        logicalCanvas.map((size) => size * renderScale),
    );
    assert.equal(await evaluate('document.querySelector(".window, .titlebar, nav")'), null);
    assert.equal(await evaluate('temim.ui.regions.length'), 0);
    const click = async (x, y, button = 'left') => {
        const bounds = await evaluate(`(() => {
            const b = document.querySelector('canvas').getBoundingClientRect();
            return { x: b.left, y: b.top, width: b.width, height: b.height };
        })()`);
        const point = {
            x: bounds.x + (x * bounds.width) / 640,
            y: bounds.y + (y * bounds.height) / 440,
        };
        await send('Input.dispatchMouseEvent', { type: 'mouseMoved', ...point });
        await evaluate('temim.draw()');
        for (const type of ['mousePressed', 'mouseReleased']) {
            await send('Input.dispatchMouseEvent', { type, ...point, button, clickCount: 1 });
        }
        await evaluate('temim.draw()');
    };
    await click(320, 220);
    assert.equal(await evaluate('temim.screen'), 'control-panel');
    const panelImage = await screenshot('control-panel');
    const upscaling = await evaluate(`(${checkUpscaling.toString()})(temim)`);
    const speakerWaves = await evaluate(`(${checkSpeakerWaves.toString()})(temim)`);
    const graphics = await evaluate(`(${checkGraphics.toString()})(temim)`);
    const machinePreview = await evaluate(`(${checkMachinePreview.toString()})(temim)`);
    // Pressed-control pixel assertions compare the unfiltered original resources.
    await evaluate("temim.setScalingAlgorithm('original')");
    const buttons = await checkButtons({ evaluate, send });
    await evaluate("temim.setScalingAlgorithm('xbrz4x')");
    const puzzleList = await checkPuzzleList({ evaluate, send });
    const drawerInput = await checkDrawerInput({ evaluate, send, screenshot });
    const inclines = await checkInclineOrientation({ evaluate, send, screenshot });
    const animations = await evaluate(`(${checkAnimations.toString()})(temim)`);
    // Fidelity regressions below draw the current original simulation directly.
    await evaluate('temim.setSmoothAnimations(false)');
    const localization = await evaluate(`(${checkLocalization.toString()})(temim)`);
    await click(400, 150);
    assert.equal(await evaluate('temim.screen'), 'machine');
    const levelImage = await screenshot('puzzle-1');
    await evaluate('temim.command("part:20")');
    await click(320, 224);
    assert.equal(await evaluate('temim.world.part(20).group'), 'placed');
    assert.deepEqual(
        await evaluate('[temim.world.part(20).x, temim.world.part(20).y]'),
        [312, 216],
    );
    await evaluate('temim.command("undo")');
    assert.equal(await evaluate('temim.world.part(20).group'), 'inventory');
    await click(320, 220, 'right');
    assert.equal(await evaluate('temim.screen'), 'control-panel');
    await click(120, 148);
    assert.equal(await evaluate('temim.screen'), 'puzzles');
    assert.equal(
        await evaluate(`temim.ui.regions.filter(r => r.action.startsWith('select:')).length`),
        21,
    );
    const selectorImage = await screenshot('puzzle-selection');
    await click(475, 280);
    await click(120, 160);
    assert.equal(await evaluate('temim.dialog.title'), 'NEED PASSWORD');
    await evaluate(`temim.command('close'); temim.passwordText = temim.resources.passwords[28];
        temim.command('accept-password'); temim.draw()`);
    assert.equal(await evaluate('temim.selectionId'), 30);
    await click(515, 315);
    assert.equal(await evaluate('temim.world.puzzle.id'), 30);
    assert.equal(await evaluate('temim.screen'), 'control-panel');
    // The gear exposes game settings and state transfer without a Windows frame.
    await evaluate(`document.querySelector('#settings').open = true;
        new Promise(resolve => setTimeout(resolve, 30))`);
    assert.deepEqual(
        await evaluate(`[...document.querySelectorAll('.menu-heading')].map(e => e.textContent)`),
        ['Graphics', 'Sound', 'Speed', 'Game state', 'About'],
    );
    assert.equal(
        await evaluate(`getComputedStyle(document.querySelector('.settings-menu'))
        .backgroundColor`),
        'rgb(25, 25, 25)',
    );
    assert.equal(await evaluate("document.querySelector('.about-setting').tagName"), 'SECTION');
    assert.equal(await evaluate("document.querySelector('.project-link').target"), '_blank');
    assert.equal(
        await evaluate("document.querySelector('.project-link').textContent"),
        'View project on GitHub',
    );
    assert.equal(
        await evaluate("document.querySelector('.project-link').href"),
        'https://github.com/pladaria/js-temim',
    );
    assert.equal(await evaluate('document.querySelector("[data-command=load]")'), null);
    assert.equal(await evaluate('document.querySelector("[data-command=save]")'), null);
    const menuCapture = await send('Page.captureScreenshot', { format: 'png' });
    const menuImage = join(tmpdir(), 'temim-gear-menu.png');
    await writeFile(menuImage, Buffer.from(menuCapture.data, 'base64'));
    await evaluate(`document.querySelector('[data-command="sound"]').click()`);
    assert.equal(await evaluate('temim.save.data.preferences.soundOn'), false);
    await evaluate(`document.querySelector('[data-command="sound"]').click()`);
    await evaluate(`document.querySelector('#settings').open = false;
        new Promise(resolve => setTimeout(resolve, 30))`);
    const rendered = await evaluate(`(() => {
        let count = 0;
        for (let id = 1; id <= 160; id++) {
            temim.openPuzzle(id); temim.draw();
            temim.command('edit'); temim.draw(); count++;
        }
        temim.command('credits'); temim.draw();
        return count;
    })()`);
    assert.equal(rendered, 160);
    const connectionImages = [];
    for (const id of [3, 22, 60]) {
        await evaluate(`temim.openPuzzle(${id}); temim.command('edit'); temim.draw()`);
        connectionImages.push(await screenshot(`connections-${id}`));
    }
    const rasterProbe = await evaluate(`(async () => {
        const { SpriteRenderer } = await import('/src/graphics/sprites.mjs');
        const { World } = await import('/src/game/world.mjs');
        const canvas = document.createElement('canvas');
        canvas.width = canvas.height = 24;
        const context = canvas.getContext('2d');
        context.fillStyle = '#00a3a3';
        context.fillRect(0, 0, 24, 24);
        const renderer = new SpriteRenderer(context, temim.resources);
        const world = new World(temim.resources.puzzle(3));
        renderer.belt(world, world.part(6), {
            offsetX: 290, offsetY: 50, projection: { x: 1, y: 1, scale: 512 },
        });
        const pixels = context.getImageData(0, 0, 24, 24).data;
        const colors = new Set();
        let black = 0;
        for (let i = 0; i < pixels.length; i += 4) {
            colors.add([...pixels.slice(i, i + 4)].join(','));
            if (pixels[i] === 0 && pixels[i + 1] === 0 && pixels[i + 2] === 0) black++;
        }
        return { colors: [...colors].sort(), black };
    })()`);
    assert.deepEqual(rasterProbe, { colors: ['0,0,0,255', '0,163,163,255'], black: 38 });
    await evaluate('temim.command("freeform"); temim.draw()');
    assert.equal(await evaluate('temim.screen'), 'control-panel');
    await click(600, 125);
    assert.equal(await evaluate('temim.screen'), 'catalog');
    const catalogImage = await screenshot('parts-catalog');
    await click(96, 89);
    assert.equal(await evaluate('temim.world.inventory.length'), 1);
    await click(410, 305);
    assert.equal(await evaluate('temim.screen'), 'machine');
    await click(602, 125);
    await click(88, 88);
    assert.deepEqual(await evaluate('[temim.world.parts[0].x, temim.world.parts[0].y]'), [80, 80]);
    // Hover handles must remain reachable after leaving the part's sprite.
    await click(104, 104);
    await evaluate('temim.draw()');
    const handle = await evaluate('temim.ui.regions.find(r => r.action === "remove")');
    assert.ok(handle);
    await click(handle.x + 3, handle.y + 3);
    assert.equal(await evaluate('temim.world.parts.length'), 0);
    await evaluate('temim.command("undo"); temim.command("step"); temim.command("step")');
    assert.equal(await evaluate('temim.world.ticks'), 2);
    assert.equal(await evaluate('temim.world.parts[0].y'), 81);
    await evaluate('temim.command("stop"); temim.persistMachine()');
    assert.equal(await evaluate('temim.world.parts[0].y'), 80);
    assert.deepEqual(await evaluate('temim.save.data.completed'), []);
    // Solve the original tutorial using three motors and their three belts. No goal flags
    // or runtime coordinates are patched: completion must emerge from the machine's physics.
    const completion = await evaluate(`(() => {
        temim.openPuzzle(1); temim.command('edit');
        for (const [id, x, y] of [[19, 8, 296], [18, 280, 184], [17, 168, 296]]) {
            if (!temim.editor.place(id, x, y)) throw new Error('Tutorial motor placement failed');
        }
        for (const [id, first, last] of [[14, 19, 8], [15, 17, 9], [16, 18, 2]]) {
            temim.editor.beginConnection(id);
            for (const end of [first, last]) {
                const part = temim.world.part(end);
                if (!temim.editor.connection.attach(part, part.x))
                    throw new Error('Tutorial belt failed');
            }
        }
        temim.command('run');
        let goalTick = null;
        const delayUpdates = Math.ceil(temim.options.completionDelaySeconds *
            temim.simulation.updatesPerSecond - 1e-9);
        for (let tick = 0; tick < 200 + delayUpdates && !temim.victory; tick++) {
            temim.advanceSimulation();
            if (temim.simulation.completed) goalTick ??= temim.world.ticks;
        }
        temim.draw();
        return { won: !!temim.victory?.summary, ticks: temim.world.ticks, goalTick, delayUpdates,
            completed: temim.save.data.completed, score: temim.save.data.score };
    })()`);
    assert.equal(completion.won, true);
    assert.equal(completion.goalTick, 69);
    assert.equal(completion.ticks, completion.goalTick + completion.delayUpdates);
    assert.deepEqual(completion.completed, [1]);
    assert.ok(completion.score > 0);
    const completionImage = await screenshot('completion');
    await click(300, 180, 'right');
    assert.equal(await evaluate('temim.victory.summary'), true);
    await click(300, 180);
    assert.equal(await evaluate('temim.dialog.buttons[0].action'), 'replay');
    await evaluate(`temim.command('replay');
        const replayUpdates = 200 + Math.ceil(temim.options.completionDelaySeconds *
            temim.simulation.updatesPerSecond);
        for (let tick = 0; tick < replayUpdates && !temim.dialog; tick++) temim.advanceSimulation();
        temim.draw()`);
    assert.equal(await evaluate('temim.save.data.score'), completion.score);
    assert.equal(await evaluate('temim.dialog.buttons[1].action'), 'advance');
    await evaluate('temim.command("advance"); temim.draw()');
    assert.equal(await evaluate('temim.world.puzzle.id'), 2);
    const saved = await evaluate('JSON.parse(localStorage.getItem("js-temim:save:v1"))');
    assert.deepEqual(saved.completed, [1]);
    assert.ok(saved.highestUnlocked >= 2);
    const audio = await evaluate(`(${checkAudio.toString()})(temim)`);
    assert.ok(audio.effectRms > 0.001, JSON.stringify(audio));
    assert.ok(audio.musicRms > 0.001, JSON.stringify(audio));
    assert.ok(audio.fallbackRms > 0.001, JSON.stringify(audio));
    const languages = await evaluate(`(${checkLanguages.toString()})(temim)`);
    const reload = async () => {
        const loaded = new Promise((resolve) => {
            const listener = ({ data }) => {
                if (JSON.parse(data).method === 'Page.loadEventFired') {
                    socket.removeEventListener('message', listener);
                    resolve();
                }
            };
            socket.addEventListener('message', listener);
        });
        await send('Page.reload');
        await loaded;
        await evaluate(`new Promise((resolve, reject) => {
            const deadline = Date.now() + 15000;
            const timer = setInterval(() => {
                if (globalThis.temim) { clearInterval(timer); resolve(true); }
                else if (Date.now() > deadline) {
                    clearInterval(timer); reject('Reload startup timed out');
                }
            }, 20);
        })`);
    };
    const browserLanguages = await send('Page.addScriptToEvaluateOnNewDocument', {
        source: `Object.defineProperty(navigator, 'languages', {
            configurable: true, get: () => ['zh-HK', 'fr-FR']
        });`,
    });
    await reload();
    assert.equal(await evaluate('document.documentElement.lang'), 'ja');
    assert.deepEqual(await evaluate('temim.save.data.completed'), [1]);
    await evaluate(`(() => {
        const save = JSON.parse(localStorage.getItem('js-temim:save:v1'));
        delete save.preferences.language;
        localStorage.setItem('js-temim:save:v1', JSON.stringify(save));
    })()`);
    await reload();
    assert.equal(await evaluate('document.documentElement.lang'), 'zh-Hant');
    await send('Page.removeScriptToEvaluateOnNewDocument', {
        identifier: browserLanguages.identifier,
    });
    const unsupportedLanguage = await send('Page.addScriptToEvaluateOnNewDocument', {
        source: `Object.defineProperty(navigator, 'languages', {
            configurable: true, get: () => ['xx-ZZ']
        });`,
    });
    await reload();
    assert.equal(await evaluate('document.documentElement.lang'), 'en');
    await send('Page.removeScriptToEvaluateOnNewDocument', {
        identifier: unsupportedLanguage.identifier,
    });
    languages.reloadChecks =
        'saved choice wins; zh-HK selects traditional; unsupported selects English';
    await evaluate("temim.setScalingAlgorithm('original')");
    await reload();
    assert.equal(await evaluate('temim.scalingAlgorithm'), 'original');
    await evaluate("temim.setScalingAlgorithm('xbrz4x')");
    await reload();
    assert.equal(await evaluate('temim.scalingAlgorithm'), 'xbrz4x');
    await evaluate("temim.openPuzzle(9); temim.command('edit'); temim.draw()");
    await screenshot('xbrz-puzzle-9');
    upscaling.reloadChecks = 'both graphics choices survive reload';
    await evaluate('temim.setSmoothAnimations(true)');
    await reload();
    assert.equal(await evaluate('temim.smoothAnimations'), true);
    await evaluate('temim.setSmoothAnimations(false)');
    await reload();
    assert.equal(await evaluate('temim.smoothAnimations'), false);
    animations.reloadChecks = 'both rendering choices survive reload';
    assert.equal(exceptions.length, 0, JSON.stringify(exceptions));
    console.log(
        JSON.stringify(
            {
                logicalCanvas,
                backingCanvas,
                graphics,
                machinePreview,
                speakerWaves,
                upscaling,
                buttons,
                puzzleList,
                drawerInput,
                inclines,
                animations,
                localization,
                languages,
                puzzlesRendered: rendered,
                input: 'original panels, selector, bin, hover handles and gear menu',
                simulation:
                    'tutorial goal at tick 69, delayed summary at tick 88; replay and saved progression',
                audio,
                rasterization: 'integer GDI line coverage; crisp sprites and grayscale text',
                runtimeExceptions: exceptions.length,
                screenshots: [
                    publisherImage,
                    titleImage,
                    panelImage,
                    levelImage,
                    selectorImage,
                    catalogImage,
                    menuImage,
                    ...connectionImages,
                    completionImage,
                ],
            },
            null,
            4,
        ),
    );
} finally {
    socket?.close();
    chrome.kill('SIGTERM');
    await Promise.race([once(chrome, 'exit'), new Promise((resolve) => setTimeout(resolve, 2000))]);
    server.closeAllConnections();
    await new Promise((resolve) => server.close(resolve));
    await rm(profile, { recursive: true, force: true, maxRetries: 3 });
}
