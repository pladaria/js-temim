import { createHash } from 'node:crypto';
import { readFile, writeFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { Resources } from '../src/resources.mjs';
import { SaveStore } from '../src/storage.mjs';
import { World } from '../src/game/world.mjs';
import { Simulation } from '../src/game/simulation.mjs';
import { MotionInterpolation } from '../src/graphics/motion-interpolation.mjs';
import { PART_NAMES } from '../src/game/parts.mjs';

// Read the exported state without changing the file or browser storage. Each run
// reconstructs a fresh machine; completion flags in the save never determine a pass.
export async function checkSavedLevels(stateFile, options = {}) {
    const { first = 1, last = 35, seconds = 300, reportFile = null } = options;
    if (
        !Number.isInteger(first) ||
        !Number.isInteger(last) ||
        first < 1 ||
        last > 160 ||
        last < first
    )
        throw new Error('Expected an inclusive level range between 1 and 160');
    if (!Number.isFinite(seconds) || seconds <= 0)
        throw new Error('The simulation time limit must be positive');
    const input = await readFile(stateFile, 'utf8');
    const state = JSON.parse(input);
    if (![1, 2].includes(state.version) || !state.machines)
        throw new Error('Expected an exported TEMIM state with saved machines');
    const resources = await new Resources(new URL('../win31/', import.meta.url), async (url) => ({
        ok: true,
        arrayBuffer: async () => new Uint8Array(await readFile(url)).buffer,
    })).load();
    const save = new SaveStore({ getItem: () => input, setItem() {} });
    save.setOriginalPuzzles(resources.puzzles);
    const frameSize = (type, index) => {
        const frame = resources.shape(type).frames[index];
        return frame ? [frame.width, frame.height] : null;
    };
    const report = {
        source: stateFile,
        sha256: createHash('sha256').update(input).digest('hex'),
        first,
        last,
        limitSeconds: seconds,
        results: [],
    };
    for (let id = first; id <= last; id++) {
        const design = save.loadMachine(`puzzle:${id}`);
        if (!design) throw new Error(`Missing saved design for level ${id}`);
        for (const mode of ['original', 'smooth']) {
            const world = new World(resources.puzzle(id));
            // World.restore clones the design, so neither mode can alter the next run.
            world.restore(design);
            const simulation = new Simulation(world, { frameSize });
            const interpolation = new MotionInterpolation();
            const limit = Math.ceil(seconds * simulation.updatesPerSecond);
            for (let step = 0; step < limit && !simulation.completed; step++) {
                if (mode === 'smooth') interpolation.capture(world);
                simulation.update();
                if (mode === 'smooth')
                    for (const alpha of [0, 0.3, 0.6, 0.9]) interpolation.view(world, alpha);
            }
            const result = {
                id,
                mode,
                completed: simulation.completed,
                seconds: simulation.elapsedPhysicsSeconds,
                physicsSteps: world.ticks,
                logicTicks: world.ticks,
            };
            if (!result.completed)
                result.bodies = simulation.bodies.map((body) => ({
                    id: body.part.id,
                    type: PART_NAMES[body.part.type],
                    x: body.x,
                    y: body.y,
                    velocityX: body.velocityX,
                    velocityY: body.velocityY,
                    contact: body.contact?.target.part.id ?? null,
                }));
            report.results.push(result);
            console.log(
                `Level ${id}: ${mode} ${result.completed ? 'PASS' : 'FAIL'} ` +
                    `(${result.seconds.toFixed(3)} s)`,
            );
            if (reportFile) await writeFile(reportFile, JSON.stringify(report, null, 4) + '\n');
            if (!result.completed) return { exitCode: mode === 'original' ? 18 : 2, report };
        }
    }
    return { exitCode: 0, report };
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
    const [stateFile, first = '1', last = '35', seconds = '300', reportFile] =
        process.argv.slice(2);
    if (!stateFile) {
        console.error(
            'Usage: node scripts/check-saved-levels.mjs STATE.json [FIRST LAST SECONDS REPORT.json]',
        );
        process.exitCode = 1;
    } else {
        try {
            const result = await checkSavedLevels(stateFile, {
                first: Number(first),
                last: Number(last),
                seconds: Number(seconds),
                reportFile,
            });
            process.exitCode = result.exitCode;
        } catch (error) {
            console.error(error.message);
            process.exitCode = 1;
        }
    }
}
