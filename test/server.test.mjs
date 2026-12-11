import assert from 'node:assert/strict';
import test from 'node:test';
import { once } from 'node:events';
import { createDevelopmentServer } from '../scripts/serve.mjs';

test('development server serves ES modules and original assets without caching', async () => {
    const server = createDevelopmentServer();
    server.listen(0, '127.0.0.1');
    await once(server, 'listening');
    const base = `http://127.0.0.1:${server.address().port}`;
    try {
        const home = await fetch(base);
        assert.ok(home.ok);
        assert.match(await home.text(), /<canvas/);
        assert.equal(home.headers.get('cache-control'), 'no-store');
        const module = await fetch(`${base}/src/main.mjs`);
        assert.match(module.headers.get('content-type'), /javascript/);
        const asset = await fetch(`${base}/win31/TIMWIN.PRS`);
        assert.equal((await asset.arrayBuffer()).byteLength, 651598);
        assert.equal((await fetch(`${base}/package.json`)).status, 404);
        assert.equal((await fetch(`${base}/src/.hidden`)).status, 404);
        assert.equal((await fetch(`${base}/src/missing.mjs`)).status, 404);
    } finally {
        server.closeAllConnections();
        await new Promise((resolve) => server.close(resolve));
    }
});
