import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import { Resources } from '../src/resources.mjs';
import { Demonstration } from '../src/game/scenes.mjs';
import { Simulation } from '../src/game/simulation.mjs';
import { RenderedSimulation } from './helpers/rendered-simulation.mjs';
import { atmosphere } from '../src/game/atmosphere.mjs';
import { rollOnSurface } from '../src/game/response.mjs';
import { Appearance, PartType as T, createPart } from '../src/game/parts.mjs';
import { World } from '../src/game/world.mjs';
import { Editor } from '../src/game/editor.mjs';
import { resetDesignPart } from '../src/game/design.mjs';
import { decodeMachineDelta } from '../src/io/machine-delta.mjs';
import puzzle23Design from './fixtures/puzzle-23-design.json' with { type: 'json' };
import puzzle25Design from './fixtures/puzzle-25-design.json' with { type: 'json' };

const resources = await new Resources(new URL('../win31/', import.meta.url), async (url) => ({
    ok: true,
    arrayBuffer: async () => new Uint8Array(await readFile(url)).buffer,
})).load();
const frameSize = (type, state) => {
    const frame = resources.shape(type).frames[state];
    return frame ? [frame.width, frame.height] : null;
};

test('the title ball rebounds from the same corner and closes scissors on its first impact', () => {
    const results = [];
    for (const mode of ['original', 'smooth']) {
        const demo = new Demonstration(resources, { renderMode: mode, frameSize });
        const ball = demo.simulation.bodies.find((body) => body.part.type === T.BASEBALL);
        const scissors = demo.simulation.targets.find((body) => body.part.type === T.SCISSORS);
        let impact = null;
        let cornerTick = null;
        for (let step = 0; demo.index === 0 && step < 1000; step++) {
            demo.update();
            demo.render(mode === 'smooth' ? 0.5 : 1);
            if (
                cornerTick === null &&
                ball.contact?.target.part.type === T.INCLINE &&
                ball.contact.borderIndex === 2
            ) {
                assert.ok(ball.velocityY > 0, 'The underside corner must deflect the ball down');
                cornerTick = demo.world.ticks;
            }
            if (!impact && ball.contact?.target === scissors)
                impact = {
                    edge: ball.contact.borderIndex,
                    x: ball.x,
                    y: ball.y,
                    tick: demo.world.ticks,
                };
            if (scissors.part.state) {
                assert.ok(impact, mode);
                assert.equal(impact.edge, 0, mode);
                assert.ok(demo.world.ticks - impact.tick <= 1, mode);
                assert.notEqual(cornerTick, null, mode);
                results.push({ ...impact, flightTicks: demo.world.ticks - cornerTick });
                break;
            }
        }
    }
    assert.equal(results.length, 2);
    assert.ok(Math.abs(results[0].x - results[1].x) <= 2);
    assert.ok(Math.abs(results[0].y - results[1].y) <= 2);
    // Compare the local flight, since earlier actors control when the cannon/glove fires.
    assert.ok(Math.abs(results[0].flightTicks - results[1].flightTicks) <= 2);
});

test('the credits ball reaches the shelf and mouse motor after the first trampoline bounce', () => {
    const results = [];
    for (const mode of ['original', 'smooth']) {
        const demo = new Demonstration(resources, { renderMode: mode, frameSize }, 1);
        const simulation = demo.simulation;
        const ball = simulation.body(56);
        const trampoline = simulation.body(29);
        const shelf = simulation.body(33);
        const motor = simulation.body(28);
        let releases = 0;
        let landing = null;
        for (let step = 0; demo.index === 1 && step < 1120; step++) {
            const previousState = trampoline.part.state;
            demo.update();
            demo.render(mode === 'smooth' ? 0.5 : 1);
            if (trampoline.part.state === 3 && previousState !== 3) releases++;
            if (!landing && ball.contact?.target === shelf)
                landing = { x: ball.x, y: ball.y, edge: ball.contact.borderIndex };
            if (motor.part.secondaryState) break;
        }
        assert.equal(releases, 1, mode);
        assert.equal(motor.part.secondaryState !== 0, true, mode);
        assert.ok(landing, mode);
        assert.equal(landing.edge, 0, mode);
        results.push({ ...landing, tick: simulation.world.ticks });
    }
    assert.ok(Math.abs(results[0].x - results[1].x) <= 2);
    assert.equal(results[0].y, results[1].y);
    assert.ok(Math.abs(results[0].tick - results[1].tick) <= 3);
});

test('the same level-20 pulley bridge carries the basketball to the goal in both rendering modes', () => {
    for (const mode of ['original', 'smooth']) {
        const world = new World(resources.puzzle(20));
        const editor = new Editor(world, { frameSize });
        // Bridge the first gap and pull the next teeter's left end through both pulleys.
        const teeter = world.part(18);
        teeter.state = 0;
        resetDesignPart(teeter, frameSize);
        assert.ok(editor.place(18, 152, 152));
        const incline = world.part(20);
        incline.width = incline.designWidth = 32;
        incline.state = 1;
        resetDesignPart(incline, frameSize);
        assert.ok(editor.place(20, 264, 184));
        editor.beginConnection(19);
        for (const [id, x] of [
            [18, 158],
            [1, 240],
            [16, 352],
            [6, 366],
        ])
            assert.ok(editor.connection.attach(world.part(id), x));
        assert.equal(editor.connection, null);
        const simulation = new RenderedSimulation(world, { renderMode: mode, frameSize });
        const ball = simulation.body(17);
        let firstBridge = false;
        let lastBridge = false;
        for (let step = 0; step < simulation.updatesPerSecond * 15; step++) {
            simulation.update();
            firstBridge ||= simulation.body(18).part.state === 2;
            lastBridge ||= simulation.body(6).part.state === 0;
            if (simulation.completed) break;
        }
        assert.ok(firstBridge && lastBridge, `Both rope-connected bridges must tip in ${mode}`);
        assert.equal(simulation.completed, true, mode);
        assert.ok(ball.x > 480, mode);
        assert.equal(ball.y, 200, mode);
    }
});

test('the level-21 bowling ball climbs the conveyor hills on its first attempt in both rendering modes', () => {
    for (const mode of ['original', 'smooth']) {
        const world = new World(resources.puzzle(21));
        const editor = new Editor(world, { frameSize });
        for (const id of [19, 20, 18, 17]) {
            const part = world.part(id);
            assert.ok(editor.place(id, part.x, part.y));
        }
        for (const [id, ends] of [
            [15, [19, 18]],
            [16, [20, 17]],
        ]) {
            editor.beginConnection(id);
            for (const end of ends)
                assert.ok(editor.connection.attach(world.part(end), world.part(end).x));
        }
        const simulation = new RenderedSimulation(world, { renderMode: mode, frameSize });
        const ball = simulation.body(14);
        const cat = simulation.body(13);
        let reachedCat = false;
        const motors = new Set();
        for (let step = 0; step < simulation.updatesPerSecond * 12; step++) {
            simulation.update();
            reachedCat ||= ball.contact?.target === cat || cat.contact?.target === ball;
            if (!reachedCat)
                assert.ok(ball.velocityX >= 0, `The first climb must not reverse in ${mode}`);
            for (const id of [0, 19, 20])
                if (simulation.body(id).part.secondaryState) motors.add(id);
            if (simulation.completed) break;
        }
        assert.equal(reachedCat, true, mode);
        assert.equal(motors.size, 3, mode);
        assert.equal(simulation.completed, true, mode);
        assert.ok(cat.y > 300, mode);
    }
});

test('a real airborne gap expires surface history before the next platform impact', () => {
    const first = createPart(T.WOOD_WALL, 0, 0, 100);
    first.group = 'fixed';
    first.width = first.designWidth = 64;
    const second = createPart(T.WOOD_WALL, 1, 96, 200);
    second.group = 'fixed';
    second.width = second.designWidth = 160;
    const ball = createPart(T.BOWLING_BALL, 2, 24, 68);
    ball.group = 'moving';
    const simulation = new RenderedSimulation(
        new World({ parts: [first, second, ball], freeform: true, gravity: 272, airPressure: 67 }),
        { renderMode: 'smooth' },
    );
    const body = simulation.body(2);
    body.velocityX = 1000;
    let lastSupport = null;
    let landed = false;
    for (let step = 0; step < 180; step++) {
        simulation.update();
        if (body.contact?.target === simulation.body(0))
            lastSupport = simulation.elapsedPhysicsSeconds;
        if (body.contact?.target !== simulation.body(1)) continue;
        assert.notEqual(lastSupport, null);
        assert.ok(simulation.elapsedPhysicsSeconds - lastSupport > 1 / simulation.updatesPerSecond);
        assert.equal(body.rolling, false, 'A distant landing must not inherit rolling contact');
        assert.ok(body.velocityY < 0, 'The ball must bounce off the second platform');
        landed = true;
        break;
    }
    assert.equal(landed, true);
});

test('the exported puzzle-23 gun layout sorts all balls correctly in both rendering modes', () => {
    for (const mode of ['original', 'smooth']) {
        const world = new World(resources.puzzle(23));
        // Recover the authored placements from an export taken after victory. Runtime ball
        // positions, fired gun states and spawned bullets do not belong to the initial design.
        world.restore(decodeMachineDelta(puzzle23Design, world.parts));
        const simulation = new RenderedSimulation(world, { renderMode: mode, frameSize });
        for (let step = 0; step < simulation.updatesPerSecond * 12; step++) {
            simulation.update({ continueAfterCompletion: true });
        }
        assert.equal(simulation.completed, true, mode);
        const baseballs = simulation.bodies.filter((body) => body.part.type === T.BASEBALL);
        const tennisBalls = simulation.bodies.filter((body) => body.part.type === T.TENNIS_BALL);
        assert.equal(baseballs.length, 3);
        assert.equal(tennisBalls.length, 4);
        for (const ball of baseballs) {
            assert.ok(ball.x >= 488 && ball.x <= 528, `${mode}, baseball ${ball.part.id}`);
            assert.ok(ball.y >= 272, mode);
        }
        for (const ball of tennisBalls) {
            assert.ok(ball.x <= 487, `${mode}, tennis ball ${ball.part.id}`);
            assert.ok(ball.y >= 272, mode);
        }
    }
});

function puzzle25(mode) {
    const world = new World(resources.puzzle(25));
    world.restore(decodeMachineDelta(puzzle25Design, world.parts));
    return new RenderedSimulation(world, { renderMode: mode, frameSize });
}

test('a taut pulley rope retains the native one-pixel impulse at either rendering mode', () => {
    for (const mode of ['original', 'smooth']) {
        const simulation = puzzle25(mode);
        const balloon = simulation.body(13);
        // Move upward from the authored position, stretching this diagonal rope span.
        simulation.setPosition(balloon, 248, 55);
        balloon.velocityY = -196;
        assert.equal(simulation.ropes.constrain(balloon), true, mode);
        assert.deepEqual(
            [balloon.x, balloon.y, balloon.velocityX, balloon.velocityY],
            [247, 56, -512, -196],
            mode,
        );
    }
});

test('the exported puzzle-25 pulley layout pops both right balloons in either rendering mode', () => {
    for (const mode of ['original', 'smooth']) {
        const simulation = puzzle25(mode);
        const right = simulation.body(9);
        const middle = simulation.body(11);
        const left = simulation.body(10);
        const wall = simulation.body(6);
        let passedUnderWall = false;
        let motorStarted = false;
        const hidden = (body) => Boolean(body.part.appearance & Appearance.HIDDEN);
        for (let step = 0; step < simulation.updatesPerSecond * 8; step++) {
            simulation.update({ continueAfterCompletion: true });
            passedUnderWall ||= right.x < wall.x && right.y >= wall.y + wall.part.height;
            motorStarted ||= simulation.body(4).part.secondaryState !== 0;
        }
        assert.ok(
            passedUnderWall,
            `The rope must pull the right balloon under the wall in ${mode}`,
        );
        assert.ok(motorStarted, `The bowling ball must start the mouse motor in ${mode}`);
        assert.ok(hidden(right) && hidden(middle), `Both target balloons must pop in ${mode}`);
        assert.equal(
            hidden(left),
            false,
            `The original left balloon must remain intact in ${mode}`,
        );
        assert.equal(simulation.completed, true, mode);
    }
});
