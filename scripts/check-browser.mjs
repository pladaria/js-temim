import assert from 'node:assert/strict';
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
            else if (Date.now() > deadline) { clearInterval(timer); reject('App startup timed out'); }
        }, 20);
    })`);
    assert.equal(await evaluate('temim.screen'), 'title');
    const screenshot = async (name) => {
        const url = await evaluate('document.querySelector("canvas").toDataURL("image/png")');
        const path = join(tmpdir(), `temim-${name}.png`);
        await writeFile(path, Buffer.from(url.split(',')[1], 'base64'));
        return path;
    };
    const titleImage = await screenshot('title');
    await evaluate('temim.command("puzzle:1"); temim.command("edit"); temim.draw()');
    assert.equal(await evaluate('temim.screen'), 'machine');
    const levelImage = await screenshot('puzzle-1');
    const click = async (x, y) => {
        const bounds = await evaluate(`(() => {
            const b = document.querySelector('canvas').getBoundingClientRect();
            return { x: b.left, y: b.top, width: b.width, height: b.height };
        })()`);
        const point = {
            x: bounds.x + (x * bounds.width) / 640,
            y: bounds.y + (y * bounds.height) / 400,
        };
        await send('Input.dispatchMouseEvent', { type: 'mouseMoved', ...point });
        await send('Input.dispatchMouseEvent', {
            type: 'mousePressed',
            ...point,
            button: 'left',
            clickCount: 1,
        });
        await send('Input.dispatchMouseEvent', {
            type: 'mouseReleased',
            ...point,
            button: 'left',
            clickCount: 1,
        });
    };
    await evaluate('temim.command("part:20")');
    await click(320, 224);
    assert.equal(await evaluate('temim.world.part(20).group'), 'placed');
    assert.deepEqual(
        await evaluate('[temim.world.part(20).x, temim.world.part(20).y]'),
        [320, 224],
    );
    await evaluate('temim.command("undo")');
    assert.equal(await evaluate('temim.world.part(20).group'), 'inventory');
    const rendered = await evaluate(`(() => {
        let count = 0;
        for (let id = 1; id <= 160; id++) {
            temim.openPuzzle(id); temim.command('edit'); temim.draw(); count++;
        }
        temim.command('credits'); temim.draw();
        return count;
    })()`);
    assert.equal(rendered, 160);
    await evaluate('temim.command("freeform"); temim.command("create:0")');
    await click(80, 80);
    await evaluate('temim.command("step"); temim.command("step"); temim.draw()');
    assert.equal(await evaluate('temim.world.ticks'), 2);
    assert.equal(await evaluate('temim.world.parts[0].y'), 81);
    await evaluate('temim.command("stop"); temim.persistMachine()');
    assert.equal(await evaluate('temim.world.parts[0].y'), 80);
    assert.deepEqual(await evaluate('temim.save.data.completed'), []);
    assert.equal(exceptions.length, 0, JSON.stringify(exceptions));
    console.log(
        JSON.stringify(
            {
                canvas: [640, 400],
                puzzlesRendered: rendered,
                input: 'place and undo',
                simulation: 'fixed-point free flight and reset',
                runtimeExceptions: exceptions.length,
                screenshots: [titleImage, levelImage],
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
