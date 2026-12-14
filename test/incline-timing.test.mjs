import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import { Resources } from '../src/resources.mjs';
import { World } from '../src/game/world.mjs';
import { EnhancedSimulation } from '../src/game/enhanced-simulation.mjs';
import { PartType as T, createPart } from '../src/game/parts.mjs';
import { collisionBorder } from '../src/game/collisions.mjs';
import { inclineImpactAngle } from '../src/game/incline-contacts.mjs';
import { POSITION_SCALE } from '../src/game/atmosphere.mjs';
import { ORIGINAL_UPDATES_PER_SECOND } from '../src/game/physics-mode.mjs';
import { decodeMachineDelta } from '../src/io/machine-delta.mjs';
import design from './fixtures/puzzle-29-solved-design.json' with { type: 'json' };

const resources = await new Resources(new URL('../win31/', import.meta.url), async (url) => ({
    ok: true,
    arrayBuffer: async () => new Uint8Array(await readFile(url)).buffer,
})).load();
const frameSize = (type, state) => {
    const frame = resources.shape(type).frames[state];
    return frame ? [frame.width, frame.height] : null;
};
function puzzle29(mode) {
    const world = new World(resources.puzzle(29));
    world.restore(decodeMachineDelta(design, world.parts));
    return new EnhancedSimulation(world, { physicsMode: mode, frameSize });
}
function impact(simulation, body) {
    return {
        x: body.x,
        y: body.y,
        vx: body.velocityX,
        vy: body.velocityY,
        time: simulation.elapsedPhysicsSeconds,
    };
}

test('subpixel rolling retains the cannonball support through the first ramp', () => {
    for (const mode of ['original', 'enhanced']) {
        const simulation = puzzle29(mode),
            ball = simulation.body(34);
        const ramp = simulation.body(22);
        let rolling = false;
        for (let step = 0; step < Math.round(simulation.updatesPerSecond * 0.55); step++) {
            simulation.update();
            if (ball.contact?.target === ramp && ball.rolling) rolling = true;
            if (rolling) assert.equal(ball.contact?.target, ramp, mode);
        }
        assert.ok(rolling, mode);
        assert.ok(ball.velocityX > 0, mode);
    }
});

test('the first cannonball impacts and baseball rebound retain native entry speeds', () => {
    const results = [];
    for (const mode of ['original', 'enhanced']) {
        const simulation = puzzle29(mode),
            metal = simulation.body(34);
        const baseball = simulation.body(29),
            ramp = simulation.body(12);
        const hits = {};
        let airborne = false;
        for (let step = 0; step < simulation.updatesPerSecond * 3; step++) {
            simulation.update();
            for (const id of [22, 24])
                if (!hits[id] && metal.contact?.target === simulation.body(id))
                    hits[id] = impact(simulation, metal);
            if (!hits.baseball && baseball.contact?.target === ramp) {
                assert.equal(baseball.rolling, false, mode);
                hits.baseball = impact(simulation, baseball);
                continue;
            }
            if (!hits.baseball) continue;
            if (baseball.contact?.target !== ramp) airborne = true;
            else if (airborne && !hits.returned) hits.returned = simulation.elapsedPhysicsSeconds;
        }
        assert.ok(hits[22] && hits[24] && hits.baseball && hits.returned, mode);
        assert.ok(
            hits.returned - hits.baseball.time >= 0.15,
            'A rebound must leave the incline instead of becoming rolling on the next substep',
        );
        results.push(hits);
    }
    const [original, enhanced] = results;
    assert.deepEqual([original[24].vx, original[24].vy], [358, -389]);
    assert.deepEqual([original.baseball.vx, original.baseball.vy], [532, -845]);
    for (const key of [22, 24, 'baseball']) {
        assert.ok(
            Math.abs(original[key].time - enhanced[key].time) <= 1 / ORIGINAL_UPDATES_PER_SECOND,
        );
        assert.ok(Math.abs(original[key].x - enhanced[key].x) <= 1);
        assert.ok(Math.abs(original[key].y - enhanced[key].y) <= 1);
        for (const axis of ['vx', 'vy'])
            assert.ok(
                Math.abs(original[key][axis] - enhanced[key][axis]) <= 64,
                `Impact ${key}: ${axis}`,
            );
    }
});

test('the authored puzzle-29 solution traverses all ramps and completes in both modes', () => {
    for (const mode of ['original', 'enhanced']) {
        const simulation = puzzle29(mode),
            metal = simulation.body(34);
        const visited = [];
        for (let step = 0; step < simulation.updatesPerSecond * 16; step++) {
            simulation.update();
            const target = metal.contact?.target;
            if (target?.part.type === T.INCLINE && !visited.includes(target.part.id))
                visited.push(target.part.id);
            if (simulation.completed) break;
        }
        assert.deepEqual(visited.slice(0, 6), [22, 24, 23, 28, 13, 25], mode);
        assert.equal(simulation.completed, true, mode);
        assert.ok(simulation.body(29).y >= 368, mode);
    }
});

test('native-length face sampling corrects only a reachable, approaching ramp tip', () => {
    const ramp = createPart(T.INCLINE, 13, 296, 168);
    Object.assign(ramp, { state: 3, width: 64, height: 32, designWidth: 64 });
    const target = {
        part: ramp,
        x: ramp.x,
        y: ramp.y,
        border: collisionBorder(ramp),
        dynamic: false,
    };
    const part = createPart(T.CANNONBALL, 34, 353, 162);
    const body = {
        part,
        x: 353,
        y: 162,
        velocityX: -1305,
        velocityY: 2678,
        contact: { target, angle: 57968, borderIndex: 0 },
        border: collisionBorder(part),
        rolling: false,
    };
    const snapshot = structuredClone(body);
    assert.equal(inclineImpactAngle(body, 10 / 33), 62992);
    assert.deepEqual(body, snapshot, 'Sampling must not alter positions, speed or geometry');
    assert.equal(inclineImpactAngle(body, 1), 57968, 'Native response is unchanged');
    for (const change of [
        { velocityX: 1305 },
        { velocityX: -64 },
        { x: 356 },
        { velocityY: -2678 },
        { rolling: true },
        { contact: { ...body.contact, borderIndex: 2 } },
    ])
        assert.equal(inclineImpactAngle({ ...body, ...change }, 10 / 33), 57968);
});

test('leaving a ramp does not turn its support margin into additional falling motion', () => {
    for (const mode of ['original', 'enhanced']) {
        const simulation = puzzle29(mode);
        const move = simulation.move.bind(simulation);
        let departure = null;
        simulation.move = (body) => {
            const old =
                body.part.id === 34 && body.rolling && body.contact?.target === simulation.body(22)
                    ? { position: body.positionY, velocity: body.velocityY }
                    : null;
            move(body);
            if (old && !body.contact) departure = { ...old, actual: body.positionY };
        };
        for (let step = 0; step < simulation.updatesPerSecond && !departure; step++)
            simulation.update();
        assert.ok(departure, mode);
        const scale = simulation.motionTimeScale;
        const expected = departure.position + scale * (departure.velocity + 2 * POSITION_SCALE);
        assert.ok(
            Math.abs(departure.actual - expected) < 1e-7,
            'A failed support probe must retain only the native time-scaled displacement',
        );
    }
});

test('the later cannonball tip impact retains the native normal and rebound direction', () => {
    const hits = [];
    for (const mode of ['original', 'enhanced']) {
        const simulation = puzzle29(mode),
            ball = simulation.body(34),
            ramp = simulation.body(13);
        let hit = null;
        for (let step = 0; step < simulation.updatesPerSecond * 10; step++) {
            simulation.update();
            if (ball.contact?.target === ramp) {
                hit = { ...impact(simulation, ball), angle: ball.contact.angle };
                break;
            }
        }
        assert.ok(hit, mode);
        assert.equal(hit.angle, 62992, mode);
        assert.ok(hit.vx < 0 && hit.vy < 0, 'The first rebound must travel left and upward');
        hits.push(hit);
    }
    assert.deepEqual([hits[0].x, hits[0].y, hits[0].vx, hits[0].vy], [352, 161, -517, -451]);
    for (const axis of ['vx', 'vy']) assert.ok(Math.abs(hits[0][axis] - hits[1][axis]) <= 64, axis);
    assert.ok(Math.abs(hits[0].x - hits[1].x) <= 1);
    assert.ok(Math.abs(hits[0].y - hits[1].y) <= 1);
});
