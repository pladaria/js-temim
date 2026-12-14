import { createServer } from 'node:http';
import { readFile, realpath } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { resolve, extname, sep } from 'node:path';

const root = resolve(fileURLToPath(new URL('../', import.meta.url)));
const types = new Map([
    ['.html', 'text/html; charset=utf-8'],
    ['.mjs', 'text/javascript; charset=utf-8'],
    ['.js', 'text/javascript; charset=utf-8'],
    ['.css', 'text/css; charset=utf-8'],
    ['.json', 'application/json; charset=utf-8'],
    ['.svg', 'image/svg+xml'],
    ['.png', 'image/png'],
    ['.opus', 'audio/ogg'],
]);

export function createDevelopmentServer() {
    return createServer(async (request, response) => {
        try {
            const url = new URL(request.url, 'http://localhost');
            if (request.method !== 'GET' && request.method !== 'HEAD') {
                response.writeHead(405, { Allow: 'GET, HEAD' });
                response.end();
                return;
            }
            if (url.pathname === '/') {
                response.writeHead(302, { Location: './src/' });
                response.end();
                return;
            }
            const pathname = decodeURIComponent(url.pathname);
            const parts = pathname.split('/');
            if (
                parts.some((part) => part.startsWith('.')) ||
                !['src', 'win31'].includes(parts[1])
            ) {
                response.writeHead(404);
                response.end();
                return;
            }
            const candidate = resolve(
                root,
                `.${pathname}${pathname.endsWith('/') ? 'index.html' : ''}`,
            );
            const path = await realpath(candidate);
            if (!path.startsWith(root + sep)) throw new Error('Invalid asset path');
            const bytes = await readFile(path);
            response.writeHead(200, {
                'Content-Type': types.get(extname(path)) ?? 'application/octet-stream',
                'Cache-Control': 'no-store',
            });
            response.end(request.method === 'HEAD' ? undefined : bytes);
        } catch (error) {
            response.writeHead(error.code === 'ENOENT' ? 404 : 400);
            response.end();
        }
    });
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
    const port = Number(process.env.PORT ?? 8000);
    const host = process.env.HOST ?? '0.0.0.0';
    const server = createDevelopmentServer();
    server.on('error', (error) => {
        console.error(error.message);
        process.exitCode = 1;
    });
    server.listen(port, host, () => console.log(`TEMIM: http://localhost:${port}/`));
}
