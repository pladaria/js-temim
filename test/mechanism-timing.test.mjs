import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import { Resources } from '../src/resources.mjs';
import { World } from '../src/game/world.mjs';
import { RenderedSimulation } from './helpers/rendered-simulation.mjs';
import { Appearance, PartType as T, createPart } from '../src/game/parts.mjs';
import { decodeMachineDelta } from '../src/io/machine-delta.mjs';
import puzzle27Design from './fixtures/puzzle-27-design.json' with { type: 'json' };

const resources = await new Resources(new URL('../win31/', import.meta.url), async (url) => ({
    ok: true,
    arrayBuffer: async () => new Uint8Array(await readFile(url)).buffer,
})).load();
const frameSize = (type, state) => {
    const frame = resources.shape(type).frames[state];
    return frame ? [frame.width, frame.height] : null;
};
function puzzle27(mode) {
    const world = new World(resources.puzzle(27));
    world.restore(decodeMachineDelta(puzzle27Design, world.parts));
    return new RenderedSimulation(world, { renderMode: mode, frameSize });
}

test('moon balloons have the same free-flight positions and speeds at common times', () => {
    const original = puzzle27('original'),
        interpolated = puzzle27('smooth');
    // Both rendering modes consume the same ten original updates (550 ms).
    for (let step = 0; step < 10; step++) original.update();
    for (let step = 0; step < 10; step++) interpolated.update();
    for (const id of [19, 20, 21]) {
        assert.equal(original.body(id).part.type, T.BALLOON);
        for (const field of ['positionX', 'positionY', 'velocityX', 'velocityY']) {
            assert.ok(
                Math.abs(original.body(id)[field] - interpolated.body(id)[field]) < 1e-7,
                `Balloon ${id}, ${field}`,
            );
        }
    }
});

test('the supplied puzzle-27 layout misses the left balloon on the original shot cycle', () => {
    for (const mode of ['original', 'smooth']) {
        const simulation = puzzle27(mode);
        const fired = new Map();
        let tipped = null;
        let balloonAtShot = null;
        for (let step = 0; step < simulation.updatesPerSecond * 5; step++) {
            simulation.update({ continueAfterCompletion: true });
            if (tipped === null && simulation.body(11).part.state === 1)
                tipped = simulation.world.ticks;
            for (const id of [28, 29]) {
                if (fired.has(id) || simulation.body(id).part.state !== 3) continue;
                fired.set(id, simulation.world.ticks);
                if (id === 29) balloonAtShot = simulation.body(19).y;
            }
        }
        assert.equal(tipped, 18, `The teeter must wait for the following native cycle in ${mode}`);
        assert.deepEqual([...fired.values()], [20, 20], mode);
        assert.equal(balloonAtShot, 159, mode);
        assert.equal(simulation.body(19).part.appearance & Appearance.HIDDEN, 0, mode);
        assert.ok(simulation.body(19).y > 360, mode);
        for (const id of [20, 21])
            assert.ok(simulation.body(id).part.appearance & Appearance.HIDDEN, mode);
        assert.equal(
            simulation.completed,
            false,
            'The original-invalid design must not win because of an early reaction',
        );
    }
});

test('new bullets and cannonballs retain native flight after their birth update', () => {
    for (const type of [T.GUN, T.CANNON])
        for (const flip of [false, true]) {
            const results = [];
            for (const mode of ['original', 'smooth']) {
                const launcher = createPart(type, 0, 200, 150);
                launcher.group = 'fixed';
                launcher.secondaryState = 1;
                if (flip) launcher.appearance |= Appearance.FLIP_X;
                const world = new World({
                    freeform: true,
                    parts: [launcher],
                    gravity: 272,
                    airPressure: 67,
                });
                const simulation = new RenderedSimulation(world, { renderMode: mode, frameSize });
                // Thirty native updates cover 1.65 seconds with either rendering choice.
                for (let step = 0; step < 30; step++) simulation.update();
                const projectileType = type === T.GUN ? T.BULLET : T.CANNONBALL;
                const projectiles = simulation.bodies.filter((b) => b.part.type === projectileType);
                assert.equal(projectiles.length, 1, `${type}, ${mode}, flip ${flip}`);
                results.push(projectiles[0]);
            }
            for (const field of ['positionX', 'positionY', 'velocityX', 'velocityY'])
                assert.ok(
                    Math.abs(results[0][field] - results[1][field]) < 1e-7,
                    `Launcher ${type}, flip ${flip}, ${field}`,
                );
        }
});

test('externally spawned projectiles first move on the next original update', () => {
    const simulation = puzzle27('smooth');
    const bullet = simulation.spawn(T.BULLET, 20, 20, 'moving');
    bullet.velocityX = 12288;
    assert.equal(bullet.x, 20);
    simulation.update({ continueAfterCompletion: true });
    assert.equal(bullet.x, 44);
});
