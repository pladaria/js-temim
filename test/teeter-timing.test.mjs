import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import { Resources } from '../src/resources.mjs';
import { World } from '../src/game/world.mjs';
import { EnhancedSimulation } from '../src/game/enhanced-simulation.mjs';
import { PartType as T } from '../src/game/parts.mjs';
import { decodeMachineDelta } from '../src/io/machine-delta.mjs';
import puzzle28Design from './fixtures/puzzle-28-design.json' with { type: 'json' };

const resources = await new Resources(new URL('../win31/', import.meta.url), async (url) => ({
    ok: true,
    arrayBuffer: async () => new Uint8Array(await readFile(url)).buffer,
})).load();
const frameSize = (type, state) => {
    const frame = resources.shape(type).frames[state];
    return frame ? [frame.width, frame.height] : null;
};
function puzzle28(mode) {
    const world = new World(resources.puzzle(28));
    world.restore(decodeMachineDelta(puzzle28Design, world.parts));
    return new EnhancedSimulation(world, { physicsMode: mode, frameSize });
}

test('the same puzzle-28 teeters fill all six pots without catapulting the bowling ball', () => {
    const results = [];
    for (const mode of ['original', 'enhanced']) {
        const simulation = puzzle28(mode);
        const bowling = simulation.body(24);
        let highest = bowling.y,
            upwardVelocity = 0;
        for (let step = 0; step < simulation.updatesPerSecond * 12; step++) {
            simulation.update({ continueAfterCompletion: true });
            highest = Math.min(highest, bowling.y);
            upwardVelocity = Math.min(upwardVelocity, bowling.velocityY);
        }
        assert.equal(simulation.completed, true, mode);
        const baseballs = simulation.bodies.filter((b) => b.part.type === T.BASEBALL);
        assert.equal(baseballs.length, 6);
        assert.deepEqual(
            baseballs.map((b) => b.y).sort((a, b) => a - b),
            [57, 105, 153, 201, 249, 297],
            mode,
        );
        results.push({ highest, upwardVelocity, gravity: bowling.environment.acceleration });
    }
    assert.ok(
        results[1].highest >= results[0].highest - 2,
        'A light baseball must not send the bowling ball above its native trajectory',
    );
    assert.ok(
        Math.abs(results[1].upwardVelocity - results[0].upwardVelocity) < results[0].gravity,
        'The strongest upward impulse must stay within one native gravity increment',
    );
});

test('later fine contacts cannot overwrite or postpone an eligible teeter reaction', () => {
    const simulation = puzzle28('enhanced');
    const teeter = simulation.body(25),
        bowling = simulation.body(24);
    const baseball = simulation.body(21);
    simulation.world.ticks = 7;
    bowling.force = 1000;
    assert.equal(simulation.requestUpdate(bowling, teeter, 1), true);
    bowling.force = 1200;
    assert.equal(simulation.requestUpdate(bowling, teeter, 1), true);
    assert.equal(simulation.pendingUpdates.length, 1);
    assert.equal(teeter.part.secondaryState, 0, 'The requested direction is not active yet');
    baseball.force = 200;
    assert.equal(
        simulation.requestUpdate(baseball, teeter, -1),
        false,
        'A weaker different mover must not replace the queued direction',
    );
    simulation.world.ticks = 8;
    baseball.force = 1500;
    assert.equal(simulation.requestUpdate(baseball, teeter, 1), true);
    assert.equal(simulation.pendingUpdates.length, 2);
    simulation.beginLogicStep();
    assert.equal(teeter.part.state, 1, 'The older reaction runs despite a later pending push');
    assert.equal(simulation.pendingUpdates.length, 1);
    simulation.world.ticks = 9;
    simulation.beginLogicStep();
    assert.equal(teeter.part.state, 2);
    // A buffered contact can become obsolete while another reaction reaches the end stop.
    simulation.world.ticks = 10;
    bowling.force = 2000;
    simulation.requestUpdate(bowling, teeter, 1);
    simulation.world.ticks = 11;
    simulation.beginLogicStep();
    assert.equal(
        teeter.part.state,
        2,
        'Obsolete pushes must not create an invalid animation state',
    );
});

test('repeat contacts with a yielding teeter release support and coalesce the same push', () => {
    const simulation = puzzle28('enhanced');
    const bowling = simulation.body(24),
        teeter = simulation.body(25);
    simulation.logicStep = false;
    for (const force of [1000, 1100, 1200]) {
        bowling.force = force;
        bowling.contact = { target: teeter, borderIndex: 0, angle: 3728 };
        simulation.respond(bowling);
        assert.equal(bowling.contact, null, 'A released support must not return from the cache');
    }
    assert.equal(simulation.pendingUpdates.length, 1);
    assert.equal(simulation.pendingUpdates[0].force, 1200);
    assert.equal(teeter.part.secondaryState, 0);
});
