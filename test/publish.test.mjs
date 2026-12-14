import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import { access, mkdir, mkdtemp, readFile, readdir, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { promisify } from 'node:util';
import test from 'node:test';
import { prepareSite, publishSite } from '../scripts/publish.mjs';
import { MUSIC_FILES } from '../src/data/audio.mjs';

const exec = promisify(execFile);
const git = async (directory, ...args) =>
    (await exec('git', args, { cwd: directory })).stdout.trim();
const identity = ['-c', 'user.name=Pages test', '-c', 'user.email=pages@example.invalid'];

test('publishing includes runtime assets under project paths and replaces an older deployment', async () => {
    const directory = await mkdtemp(join(tmpdir(), 'temim-publish-test-'));
    try {
        const site = join(directory, 'site');
        await prepareSite(site);
        const html = await readFile(join(site, 'index.html'), 'utf8');
        assert.ok(html.includes('href="./src/style.css"'));
        assert.ok(html.includes('src="./src/main.mjs"'));
        assert.equal(await readFile(join(site, '.nojekyll'), 'utf8'), '');
        for (const name of ['TIMWIN.PRS', 'TIM256.PRS', ...Object.values(MUSIC_FILES)]) {
            assert.deepEqual(
                await readFile(join(site, 'win31', name)),
                await readFile(new URL(`../win31/${name}`, import.meta.url)),
            );
        }
        await access(join(site, 'src/audio/music-worklet.mjs'));
        await access(join(site, 'src/audio/music-worker.mjs'));
        await access(join(site, 'src/assets/audio/GeneralUser-GS-optimized.sf2'));
        await access(join(site, 'src/assets/audio/GeneralUser-GS-LICENSE.txt'));
        await assert.rejects(access(join(site, 'src/assets/audio/GeneralUser-GS.sf2')));
        assert.ok((await readdir(join(site, 'win31'))).every((name) => !name.endsWith('.EXE')));
        await assert.rejects(access(join(site, '.git')));

        const remote = join(directory, 'remote.git');
        const seed = join(directory, 'seed');
        await mkdir(seed);
        await git(directory, 'init', '--bare', '--initial-branch=gh-pages', remote);
        await git(seed, 'init', '--initial-branch=gh-pages');
        await writeFile(join(seed, '.gitignore'), 'win31/\n*.sf2\n');
        await writeFile(join(seed, 'outdated.txt'), 'old deployment');
        await git(seed, 'add', '.');
        await git(seed, ...identity, 'commit', '-m', 'Previous deployment');
        await git(seed, 'push', remote, 'gh-pages');
        await publishSite(site, {
            repo: remote,
            silent: true,
            user: { name: 'Pages test', email: 'pages@example.invalid' },
        });
        const files = (await git(remote, 'ls-tree', '-r', '--name-only', 'gh-pages')).split('\n');
        for (const name of [
            'index.html',
            '.nojekyll',
            'LICENSE',
            'src/main.mjs',
            'src/locales/es-ES.json',
            'win31/TIMWIN.PRS',
            'win31/TIM256.PRS',
            'win31/TIM.MID',
            'src/assets/audio/GeneralUser-GS-optimized.sf2',
            'src/assets/audio/basketball-bounce.opus',
            'src/assets/audio/basketball-bounce-NOTICE.txt',
            'src/assets/audio/baseball-impact.opus',
            'src/assets/audio/baseball-impact-NOTICE.txt',
            'src/assets/audio/bowling-ball-impact.opus',
            'src/assets/audio/bowling-ball-impact-NOTICE.txt',
            'src/assets/audio/tennis-ball-bounce.opus',
            'src/assets/audio/tennis-ball-bounce-NOTICE.txt',
            'src/assets/audio/bucket-impact.opus',
            'src/assets/audio/bucket-impact-NOTICE.txt',
            'src/assets/audio/conveyor.opus',
            'src/assets/audio/conveyor-NOTICE.txt',
            'src/assets/audio/jack-in-the-box-crank.opus',
            'src/assets/audio/jack-in-the-box-crank-NOTICE.txt',
            'src/assets/audio/jack-in-the-box-pop.opus',
            'src/assets/audio/jack-in-the-box-pop-NOTICE.txt',
            'src/assets/audio/balloon-pop.opus',
            'src/assets/audio/balloon-pop-NOTICE.txt',
            'src/assets/audio/metal-ball-impact.opus',
            'src/assets/audio/metal-ball-impact-NOTICE.txt',
            'src/assets/audio/trampoline-spring.opus',
            'src/assets/audio/trampoline-spring-NOTICE.txt',
            'src/assets/audio/boxing-glove-punch.opus',
            'src/assets/audio/boxing-glove-punch-NOTICE.txt',
        ])
            assert.ok(files.includes(name), `Deployment is missing ${name}`);
        assert.ok(!files.includes('.gitignore'));
        assert.ok(!files.includes('outdated.txt'));
    } finally {
        await rm(directory, { recursive: true, force: true });
    }
});
