import { build } from 'esbuild';
import { copyFile, writeFile } from 'node:fs/promises';

// Only PCM SF2 is used. Exclude SpessaSynth's optional Vorbis/WASM decoder.
await build({
    stdin: {
        contents:
            "export { SpessaSynthProcessor, SoundBankLoader, SpessaLog } from 'spessasynth_core';",
        resolveDir: process.cwd(),
        sourcefile: 'soundfont-entry.mjs',
    },
    outfile: 'src/vendor/spessasynth.mjs',
    bundle: true,
    format: 'esm',
    target: 'es2022',
    minify: true,
    legalComments: 'external',
    banner: { js: '// SpessaSynth core 4.4.16, SF2-only bundle. See spessasynth-NOTICE.txt.' },
    plugins: [
        {
            name: 'pcm-soundfonts',
            setup(builder) {
                builder.onResolve({ filter: /^stb-vorbis$/ }, () => ({
                    path: 'sf2-only',
                    namespace: 'soundfont',
                }));
                builder.onLoad({ filter: /.*/, namespace: 'soundfont' }, () => ({
                    contents: `export const StbVorbis = {
                        ready: Promise.resolve(),
                        decode() { throw new Error('Use an uncompressed PCM SF2 SoundFont'); }
                    };`,
                }));
            },
        },
    ],
});
await copyFile('node_modules/spessasynth_core/LICENSE', 'src/vendor/spessasynth-LICENSE.txt');
await copyFile('node_modules/fflate/LICENSE', 'src/vendor/fflate-LICENSE.txt');
await writeFile(
    'src/vendor/spessasynth-NOTICE.txt',
    `SpessaSynth core 4.4.16 by Spessasus (Apache-2.0).
https://github.com/spessasus/spessasynth_core

Bundled with esbuild by scripts/vendor-audio.mjs. Optional Vorbis decoding is
excluded: this port uses PCM SF2 banks and synthesizes entirely in JavaScript.
The bundled fflate 0.8.3 is by Arjun Barrett (MIT).
See spessasynth-LICENSE.txt, fflate-LICENSE.txt and spessasynth.mjs.LEGAL.txt.
`,
);
