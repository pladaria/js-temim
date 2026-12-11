import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import { Resources } from '../src/resources.mjs';
import { collisionBorder } from '../src/game/collisions.mjs';
import { Editor } from '../src/game/editor.mjs';
import { EnhancedSimulation } from '../src/game/enhanced-simulation.mjs';
import { PhysicsMode } from '../src/game/physics-mode.mjs';
import { PartType as T, createPart } from '../src/game/parts.mjs';
import { bordersIntersect } from '../src/game/placement.mjs';
import { World } from '../src/game/world.mjs';

const resources = await new Resources(new URL('../win31/', import.meta.url), async (url) => ({
    ok: true,
    arrayBuffer: async () => new Uint8Array(await readFile(url)).buffer,
})).load();
const frameSize = (type, state) => {
    const frame = resources.shape(type).frames[state];
    return frame ? [frame.width, frame.height] : null;
};

function machine(parts, mode, sounds = []) {
    return new EnhancedSimulation(
        new World({ freeform: true, parts, gravity: 272, airPressure: 67 }),
        { physicsMode: mode, frameSize, audio: { playEffect: (id) => sounds.push(id) } },
    );
}

function advance(simulation, seconds) {
    for (let step = 0; step < simulation.updatesPerSecond * seconds; step++)
        simulation.update({ continueAfterCompletion: true });
}

function switchPart(state = 0) {
    const part = createPart(T.LIGHT_SWITCH, 0, 100, 160);
    part.group = 'fixed';
    part.state = state;
    return part;
}

test('the switch keeps one open edge and its original second endpoint and normal', () => {
    for (const [state, start, end] of [
        [0, [8, 8, 0], [15, 8, 0xc000]],
        [4, [15, 24, 0x8000], [8, 24, 0x4000]],
    ]) {
        const border = collisionBorder(switchPart(state));
        assert.equal(border.length, 1);
        assert.deepEqual([border[0].x, border[0].y, border[0].angle], start);
        assert.deepEqual([border[0].end.x, border[0].end.y, border[0].end.angle], end);
    }
    const lever = { part: switchPart(), x: 100, y: 160 };
    const crossing = { part: createPart(T.BASEBALL, 1, 110, 160), x: 110, y: 160 };
    assert.equal(bordersIntersect(lever, crossing), true);
    assert.equal(bordersIntersect(crossing, lever), true);
    // The plate itself is not a solid rectangle: only the small lever can be struck.
    const beside = { part: createPart(T.BASEBALL, 1, 125, 160), x: 125, y: 160 };
    assert.equal(bordersIntersect(lever, beside), false);
});

test('balls operate the lever in its facing direction and keep moving through the plate', () => {
    for (const mode of Object.values(PhysicsMode)) {
        for (const type of [T.BASEBALL, T.CANNONBALL, T.BOWLING_BALL, T.TENNIS_BALL]) {
            for (const state of [0, 4]) {
                for (const upward of [false, true]) {
                    const ball = createPart(type, 1, 0, upward ? 220 : 100);
                    ball.x = Math.floor(112 - ball.width / 2);
                    ball.group = 'moving';
                    const sounds = [];
                    const simulation = machine([switchPart(state), ball], mode, sounds);
                    if (upward) simulation.body(1).velocityY = -8000;
                    advance(simulation, 1.2);
                    const toggles = upward === (state === 4);
                    const message = `${mode}, type ${type}, state ${state}, upward ${upward}`;
                    assert.equal(
                        simulation.body(0).part.state,
                        toggles ? state ^ 4 : state,
                        message,
                    );
                    assert.equal(sounds.filter((id) => id === 17).length, Number(toggles), message);
                    assert.ok(
                        upward ? simulation.body(1).y < 130 : simulation.body(1).y > 200,
                        message,
                    );
                    assert.ok(
                        upward
                            ? simulation.body(1).velocityY < 0
                            : simulation.body(1).velocityY > 0,
                        message,
                    );
                }
            }
        }
    }
});

test('both switch sockets power appliances and returning the lever cuts power again', () => {
    for (const mode of Object.values(PhysicsMode)) {
        const lever = switchPart();
        lever.plugs = [1, 2];
        const fans = [createPart(T.FAN, 1, 0, 300), createPart(T.FAN, 2, 300, 300)];
        for (const fan of fans) {
            fan.group = 'fixed';
            fan.plugs = [0, 0xffff];
        }
        const ball = createPart(T.BASEBALL, 3, 104, 100);
        ball.group = 'moving';
        const simulation = machine([lever, ...fans, ball], mode);
        assert.equal(simulation.body(0).initialState, 3);
        advance(simulation, 1);
        assert.equal(simulation.body(0).part.state, 7);
        assert.deepEqual(
            [0, 1, 2].map((id) => simulation.body(id).part.secondaryState),
            [1, 1, 1],
        );
        const returning = simulation.spawn(T.BASEBALL, 104, 220);
        returning.velocityY = -8000;
        advance(simulation, 0.6);
        assert.equal(simulation.body(0).part.state, 3);
        assert.deepEqual(
            [0, 1, 2].map((id) => simulation.body(id).part.secondaryState),
            [0, 0, 0],
        );
    }
});

test('level 11 switches all three fans on after the baseball rebounds from the trampoline', () => {
    for (const mode of Object.values(PhysicsMode)) {
        const world = new World(resources.puzzle(11));
        const editor = new Editor(world, { frameSize });
        assert.ok(editor.place(9, 424, 152));
        assert.ok(editor.place(10, 403, 93));
        assert.ok(editor.place(11, 39, 228));
        const design = world.snapshot();
        const sounds = [];
        const simulation = new EnhancedSimulation(world, {
            physicsMode: mode,
            frameSize,
            audio: { playEffect: (id) => sounds.push(id) },
        });
        let passedDownward = false;
        let struckUpward = false;
        for (let step = 0; step < simulation.updatesPerSecond * 3; step++) {
            simulation.update({ continueAfterCompletion: true });
            const baseball = simulation.body(7);
            const lever = simulation.body(5);
            if (baseball.y > lever.y + 24 && baseball.velocityY > 0 && lever.part.state >= 4)
                passedDownward = true;
            if (lever.part.state < 4 && baseball.velocityY < 0) struckUpward = true;
        }
        assert.ok(passedDownward, mode);
        assert.ok(struckUpward, mode);
        assert.deepEqual(
            [3, 4, 5].map((id) => simulation.body(id).part.secondaryState),
            [1, 1, 1],
        );
        assert.deepEqual(
            [2, 10, 11].map((id) => simulation.body(id).part.secondaryState),
            [1, 1, 1],
        );
        assert.equal(sounds.filter((id) => id === 17).length, 3, mode);
        assert.equal(simulation.completed, true, mode);
        simulation.stop();
        assert.deepEqual(world.parts, design, mode);
    }
});
