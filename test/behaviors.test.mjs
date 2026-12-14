import assert from 'node:assert/strict';
import test from 'node:test';
import { ExtraEffect } from '../src/data/extra-audio.mjs';
import { Appearance, PartType, createPart } from '../src/game/parts.mjs';
import { World } from '../src/game/world.mjs';
import { Simulation } from '../src/game/simulation.mjs';
import { collisionBorder } from '../src/game/collisions.mjs';
import { startMouseMotor } from '../src/game/behaviors/mechanisms.mjs';

function setup(parts) {
    const world = new World({ freeform: true, parts, gravity: 272, airPressure: 67 });
    const sounds = [];
    const simulation = new Simulation(world, { audio: { playEffect: (id) => sounds.push(id) } });
    return { world, simulation, sounds };
}
const piece = (type, id, x, y) => createPart(type, id, x, y);

test('new pieces retain initialization of anchors, capabilities and conveyor frame', () => {
    const balloon = piece(PartType.BALLOON, 0, 80, 80);
    assert.deepEqual(balloon.ropes[0].position, [16, 47]);
    assert.equal(balloon.appearance, 4);
    const conveyor = piece(PartType.CONVEYOR, 1, 80, 200);
    assert.equal(conveyor.state, 28);
    assert.deepEqual(conveyor.beltPosition, [59, 0]);
    assert.equal(conveyor.beltWidth, 14);
});

test('conveyors retain the edition-specific negative saturation bug', () => {
    const { simulation } = setup([
        piece(PartType.BOWLING_BALL, 0, 80, 80),
        piece(PartType.CONVEYOR, 1, 80, 200),
    ]);
    const ball = simulation.body(0);
    const conveyor = simulation.body(1);
    ball.contact = { angle: 0, borderIndex: 0, target: conveyor };
    conveyor.part.secondaryState = -1;
    ball.velocityX = 6000;
    conveyor.behavior.contact(simulation, ball, conveyor);
    assert.equal(ball.velocityX, -4096);
    conveyor.part.secondaryState = 1;
    ball.velocityX = -6000;
    conveyor.behavior.contact(simulation, ball, conveyor);
    assert.equal(ball.velocityX, -1904);
});

test('trampoline compresses for three frames before releasing an upward impulse', () => {
    const { simulation, sounds } = setup([
        piece(PartType.BOWLING_BALL, 0, 88, 80),
        piece(PartType.TRAMPOLINE, 1, 80, 200),
    ]);
    const ball = simulation.body(0);
    const trampoline = simulation.body(1);
    const touch = () => {
        ball.contact = { borderIndex: 0, angle: 0, target: trampoline };
        return trampoline.behavior.contact(simulation, ball, trampoline);
    };
    ball.velocityY = 1500;
    assert.equal(touch(), false);
    assert.equal(ball.velocityY, 1500);
    for (let frame = 1; frame <= 3; frame++) trampoline.behavior.update(simulation, trampoline);
    assert.equal(trampoline.part.state, 3);
    touch();
    assert.equal(ball.velocityY, -2524);
    assert.deepEqual(sounds, [ExtraEffect.TRAMPOLINE_SPRING]);
    trampoline.behavior.update(simulation, trampoline);
    trampoline.behavior.update(simulation, trampoline);
    assert.equal(trampoline.part.state, 0);
    assert.equal(trampoline.part.secondaryState, 0);
});

test('a popped balloon completes the original six transitions before disappearing', () => {
    const { simulation, sounds } = setup([piece(PartType.BALLOON, 0, 80, 80)]);
    const balloon = simulation.body(0);
    balloon.part.secondaryState = 1;
    for (let frame = 1; frame <= 6; frame++) {
        simulation.update();
        assert.equal(balloon.part.state, frame);
        assert.equal(balloon.part.appearance & Appearance.HIDDEN, 0);
    }
    simulation.update();
    assert.ok(balloon.part.appearance & Appearance.HIDDEN);
    assert.deepEqual(sounds, [ExtraEffect.BALLOON_POP]);
});

test('bumper launches with original minimum speed and one-frame flash', () => {
    const { simulation, sounds } = setup([
        piece(PartType.BOWLING_BALL, 0, 120, 84),
        piece(PartType.PINBALL_BUMPER, 1, 80, 80),
    ]);
    const ball = simulation.body(0);
    const bumper = simulation.body(1);
    ball.contact = { angle: 0, borderIndex: 0, target: bumper };
    assert.equal(bumper.behavior.contact(simulation, ball, bumper), false);
    assert.equal(ball.velocityX, 7168);
    assert.equal(ball.velocityY, 0);
    bumper.behavior.update(simulation, bumper);
    assert.equal(bumper.part.state, 1);
    bumper.behavior.update(simulation, bumper);
    assert.equal(bumper.part.state, 0);
    assert.deepEqual(sounds, [26]);
});

test('a motor drives adjacent gears in opposite directions and stops after 100 ticks', () => {
    const motor = piece(PartType.MOUSE_MOTOR, 0, 0, 0);
    const belt = piece(PartType.BELT, 1, -1, -1);
    belt.belt = [0, 2];
    const { simulation } = setup([
        motor,
        belt,
        piece(PartType.GEAR, 2, 80, 0),
        piece(PartType.GEAR, 3, 112, 0),
    ]);
    startMouseMotor(simulation, simulation.body(0));
    simulation.update();
    assert.equal(simulation.body(2).part.state, 1);
    assert.equal(simulation.body(3).part.state, 3);
    assert.equal(simulation.body(0).timer, 99);
    for (let i = 1; i < 100; i++) simulation.update();
    assert.equal(simulation.body(0).part.secondaryState, 0);
    const state = simulation.body(2).part.state;
    simulation.update();
    assert.equal(simulation.body(2).part.state, state);
});

test('windmill countdown decrements before transferring movement to its belt partner', () => {
    const mill = piece(PartType.WINDMILL, 0, 0, 0);
    const belt = piece(PartType.BELT, 1, -1, -1);
    belt.belt = [0, 2];
    const { simulation } = setup([mill, belt, piece(PartType.CONVEYOR, 2, 80, 80)]);
    simulation.body(0).secondaryTimer = 20;
    for (let i = 0; i < 19; i++) simulation.update();
    assert.equal(simulation.body(0).part.secondaryState, 1);
    simulation.update();
    assert.equal(simulation.body(0).part.secondaryState, 0);
    assert.equal(simulation.body(2).part.secondaryState, 0);
});

test('a fish bowl changes to its original three-point shard border when broken', () => {
    const { simulation, sounds } = setup([piece(PartType.BOB_THE_FISH, 0, 80, 80)]);
    const fish = simulation.body(0);
    assert.equal(fish.border.length, 8);
    simulation.breakBowl(fish);
    assert.equal(fish.part.state, 11);
    assert.deepEqual(
        fish.border.map(({ x, y }) => [x, y]),
        [
            [8, 47],
            [24, 44],
            [39, 47],
        ],
    );
    simulation.breakBowl(fish);
    assert.deepEqual(sounds, [10]);
});

test('fan force uses distance and original mass before the velocity phase', () => {
    const fan = piece(PartType.FAN, 0, 0, 80);
    const { simulation } = setup([
        fan,
        piece(PartType.BOWLING_BALL, 1, 100, 80),
        piece(PartType.BALLOON, 2, 150, 80),
    ]);
    const source = simulation.body(0);
    source.part.secondaryState = 1;
    source.behavior.update(simulation, source);
    assert.ok(simulation.body(2).velocityX > simulation.body(1).velocityX);
    assert.ok(simulation.body(1).velocityX > 0);
    assert.equal(source.part.state, 1);
});

test('curved pipe collision polygons retain the eight original concave vertices', () => {
    const pipe = piece(PartType.CURVED_PIPE, 0, 0, 0);
    for (let state = 0; state < 4; state++) {
        pipe.state = state;
        assert.equal(collisionBorder(pipe).length, 8);
    }
});

test('dynamite burns for five frames and creates a temporary blast before reset', () => {
    const { simulation, world, sounds } = setup([piece(PartType.DYNAMITE, 0, 100, 100)]);
    const stick = simulation.body(0);
    stick.part.secondaryState = 1;
    for (let frame = 1; frame <= 5; frame++) {
        stick.behavior.update(simulation, stick);
        assert.equal(stick.part.state, frame);
        assert.equal(world.parts.length, 1);
    }
    stick.behavior.update(simulation, stick);
    const blast = world.parts.find((part) => part.type === PartType.EXPLOSION);
    assert.deepEqual([blast.x, blast.y], [85, 81]);
    assert.ok(stick.part.appearance & Appearance.HIDDEN);
    assert.deepEqual(sounds, [8]);
    simulation.stop();
    assert.equal(world.parts.length, 1);
    assert.equal(world.parts[0].state, 0);
});

test('a blast splits a wall on original tile boundaries and leaves dirt intact', async () => {
    const { blastWall } = await import('../src/game/behaviors/fire.mjs');
    const wall = piece(PartType.BRICK_WALL, 0, 0, 200);
    wall.width = 224;
    wall.height = 16;
    const { simulation } = setup([wall, piece(PartType.EXPLOSION, 1, 68, 160)]);
    const source = simulation.body(1);
    blastWall(simulation, simulation.body(0), source);
    const fragments = simulation.world.parts.filter((part) => part.type === PartType.BRICK_WALL);
    const center = source.x + (source.part.width >> 1);
    const near = ((center - 32) & 0xfff0) + 8;
    const far = ((center + 24) & 0xfff0) + 8;
    assert.deepEqual(
        fragments.map((part) => [part.x, part.width]),
        [
            [0, near],
            [far, 224 - far],
        ],
    );
    assert.equal(simulation.body(fragments[1].id).border[1].x, 224 - far - 1);
});

test('cannon fuse waits on frame seven and gives its shot the original previous position', () => {
    const { simulation, sounds, world } = setup([piece(PartType.CANNON, 0, 100, 200)]);
    const cannon = simulation.body(0);
    cannon.part.secondaryState = 1;
    for (let i = 0; i < 7; i++) cannon.behavior.update(simulation, cannon);
    assert.equal(cannon.part.state, 7);
    for (let i = 0; i < 3; i++) cannon.behavior.update(simulation, cannon);
    assert.equal(cannon.part.state, 7);
    cannon.behavior.update(simulation, cannon);
    assert.equal(cannon.part.state, 8);
    cannon.behavior.update(simulation, cannon);
    const shot = simulation.body(world.parts.find((part) => part.type === PartType.CANNONBALL).id);
    assert.deepEqual([shot.x, shot.y, shot.previousX, shot.previousY], [197, 193, 173, 201]);
    assert.deepEqual([shot.velocityX, shot.velocityY], [12288, -4096]);
    assert.deepEqual(sounds, [6]);
});

test('a vertical rope corrects an outward balloon movement at pixel granularity', () => {
    const balloon = piece(PartType.BALLOON, 0, 100, 80);
    const hook = piece(PartType.EYE_HOOK, 1, 109, 200);
    const rope = piece(PartType.ROPE, 2, -1, -1);
    rope.ropes[0].connection = { parts: [0, 1], slots: [0, 0] };
    balloon.links[0] = 1;
    hook.links[0] = 0;
    const { simulation } = setup([balloon, hook, rope]);
    const body = simulation.body(0);
    const length = simulation.ropes.line(body).lengths[0];
    body.y -= 5;
    body.part.y = body.y;
    assert.equal(simulation.ropes.constrain(body), true);
    assert.equal(body.y, 80);
    assert.equal(body.positionY, 80 * 512);
    assert.equal(simulation.ropes.line(body).lengths[0], length);
});
