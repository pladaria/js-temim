import { access, copyFile, cp, mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { basename, join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import ghpages from 'gh-pages';
import { MUSIC_FILES } from '../src/data/audio.mjs';

const root = fileURLToPath(new URL('../', import.meta.url));
const originalAssets = ['TIMWIN.PRS', 'TIM256.PRS', ...new Set(Object.values(MUSIC_FILES))];

export async function prepareSite(directory) {
    await Promise.all(originalAssets.map((name) => access(join(root, 'win31', name))));
    await access(join(root, 'src/assets/audio/GeneralUser-GS-optimized.sf2'));
    await mkdir(join(directory, 'win31'), { recursive: true });
    await cp(join(root, 'src'), join(directory, 'src'), {
        recursive: true,
        // Keep the full instrument bank in the source checkout; deploy the runtime subset.
        filter: (source) => basename(source) !== 'GeneralUser-GS.sf2',
    });
    await Promise.all(
        originalAssets.map((name) =>
            copyFile(join(root, 'win31', name), join(directory, 'win31', name)),
        ),
    );
    const html = await readFile(join(root, 'src/index.html'), 'utf8');
    // Keep modules in src/ so their import.meta.url asset paths also work under /js-temim/.
    await writeFile(
        join(directory, 'index.html'),
        html
            .replace('href="./style.css"', 'href="./src/style.css"')
            .replace('src="./main.mjs"', 'src="./src/main.mjs"'),
    );
    await copyFile(join(root, 'LICENSE'), join(directory, 'LICENSE'));
    await writeFile(join(directory, '.nojekyll'), '');
}

export function publishSite(directory, options = {}) {
    return new Promise((resolve, reject) => {
        ghpages.publish(
            directory,
            {
                ...options,
                branch: 'gh-pages',
                nojekyll: true,
                // An older deployment must not hide the copied original assets.
                beforeAdd: (git) => git.rm('.gitignore'),
            },
            (error) => {
                if (error) reject(error);
                else resolve();
            },
        );
    });
}

async function publish() {
    const directory = await mkdtemp(join(tmpdir(), 'js-temim-pages-'));
    try {
        await prepareSite(directory);
        await publishSite(directory);
        console.log('Published to the gh-pages branch on origin.');
    } finally {
        await rm(directory, { recursive: true, force: true });
    }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
    publish().catch((error) => {
        console.error('Unable to publish:', error.message);
        process.exitCode = 1;
    });
}
