import assert from 'node:assert/strict';
import test from 'node:test';
import { Appearance, PartType as T, createPart } from '../src/game/parts.mjs';
import { World } from '../src/game/world.mjs';
import { Simulation } from '../src/game/simulation.mjs';
import { originalGoals } from '../src/game/goals/original.mjs';
import { extraGoals } from '../src/game/goals/extra.mjs';
import { encodePassword, decodePassword } from '../src/game/password.mjs';
import { Score } from '../src/game/score.mjs';

function goal(id, parts) {
    const world = new World({ id, parts, gravity: 272, airPressure: 67, freeform: false });
    return new Simulation(world).goal;
}

test('all 160 numbered puzzles have an individually ported original victory predicate', () => {
    assert.equal(originalGoals.size + extraGoals.size, 160);
    for (let id = 1; id <= 160; id++) assert.ok(originalGoals.has(id) || extraGoals.has(id));
});

test('the first basketball target preserves each strict edge', () => {
    const c = goal(1, [createPart(T.BASKETBALL, 0, 425, 137)]);
    const ball = c.runtime.body(0);
    assert.equal(c.evaluate(), true);
    for (const [x, y] of [
        [424, 137],
        [474, 137],
        [425, 136],
        [425, 152],
    ]) {
        ball.x = x;
        ball.y = y;
        assert.equal(c.evaluate(), false);
    }
});

test('only original balloons count toward the pop-all goal', () => {
    const original = createPart(T.BALLOON, 0, 80, 80);
    original.flags |= 0x8000;
    const placed = createPart(T.BALLOON, 1, 200, 80);
    const c = goal(3, [original, placed]);
    assert.equal(c.evaluate(), false);
    c.runtime.body(0).part.appearance |= Appearance.HIDDEN;
    assert.equal(c.evaluate(), true);
});

test('motor goals require five consecutive ticks, but gear goals accumulate successes', () => {
    const motorGoal = goal(6, [createPart(T.MOUSE_MOTOR, 0, 80, 80)]);
    motorGoal.runtime.body(0).part.secondaryState = 1;
    for (let i = 0; i < 4; i++) assert.equal(motorGoal.evaluate(), false);
    motorGoal.runtime.body(0).part.secondaryState = 0;
    assert.equal(motorGoal.evaluate(), false);
    motorGoal.runtime.body(0).part.secondaryState = 1;
    for (let i = 0; i < 4; i++) assert.equal(motorGoal.evaluate(), false);
    assert.equal(motorGoal.evaluate(), true);
    const gearGoal = goal(13, [createPart(T.GEAR, 0, 80, 80)]);
    const gear = gearGoal.runtime.body(0);
    for (let i = 0; i < 12; i++) {
        gear.part.state = 1;
        assert.equal(gearGoal.evaluate(), false);
        gear.part.state = 0;
        assert.equal(gearGoal.evaluate(), false);
    }
    gear.part.state = 1;
    assert.equal(gearGoal.evaluate(), true);
});

test('Mel rescue uses the original rescue flag and nine-tick confirmation', () => {
    const c = goal(95, [createPart(T.MEL_SCHLEMMING, 0, 80, 80)]);
    assert.equal(c.evaluate(), false);
    c.runtime.body(0).part.properties |= 0x80;
    for (let i = 0; i < 8; i++) assert.equal(c.evaluate(), false);
    assert.equal(c.evaluate(), true);
});

test('score passwords retain the original substitutions and checksum', () => {
    const words = ['ROBOT', 'CAGE', 'GEARS'];
    assert.equal(encodePassword('ROBOT', 0), 'ROBOT-ZZZZZZ');
    for (const score of [0, 1, 10, 32767, 65535, 999999]) {
        const encoded = encodePassword(words[0], score);
        assert.deepEqual(decodePassword(encoded, words), { id: 2, score, validScore: true });
    }
    assert.deepEqual(decodePassword('robot', words), { id: 2, score: 0, validScore: true });
    assert.deepEqual(decodePassword('ROBOT-ZZZZZ1', words), { id: 2, score: 0, validScore: false });
    assert.equal(decodePassword('UNKNOWN', words), null);
});

test('bonus rates switch with thresholds and freeze the other counter at a reel boundary', () => {
    const score = new Score(100, [4001, 100]);
    for (let i = 0; i < 7; i++) score.update(false);
    assert.equal(score.designBonus, 4000);
    assert.equal(score.runBonus, 100);
    for (let i = 0; i < 22; i++) score.update(true);
    assert.equal(score.designBonus, 4000);
    assert.equal(score.runBonus, 99);
    assert.equal(score.award(), 4199);
    assert.deepEqual([score.designBonus, score.runBonus], [0, 0]);
});
