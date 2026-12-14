import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import { Resources } from '../src/resources.mjs';
import { Demonstration } from '../src/game/scenes.mjs';
import { RenderedSimulation } from './helpers/rendered-simulation.mjs';
import { RenderMode } from './helpers/rendered-simulation.mjs';
import { PartType as T, createPart } from '../src/game/parts.mjs';
import { World } from '../src/game/world.mjs';

const resources = await new Resources(new URL('../win31/', import.meta.url), async (url) => ({
    ok: true,
    arrayBuffer: async () => new Uint8Array(await readFile(url)).buffer,
})).load();
const frameSize = (type, state) => {
    const frame = resources.shape(type).frames[state];
    return frame ? [frame.width, frame.height] : null;
};

function machine(mode, { floor = true, state = 0, lit = true } = {}) {
    const rocket = createPart(T.ROCKET, 1, 100, 100);
    rocket.group = 'moving';
    rocket.state = state;
    rocket.secondaryState = Number(lit);
    const parts = [rocket];
    if (floor) {
        const wall = createPart(T.WOOD_WALL, 0, 80, 152);
        wall.group = 'fixed';
        wall.width = wall.designWidth = 96;
        wall.height = wall.designHeight = 16;
        parts.unshift(wall);
    }
    return new RenderedSimulation(
        new World({ freeform: true, parts, gravity: 272, airPressure: 67 }),
        { renderMode: mode, frameSize },
    );
}

test('the credits rocket burns its fuse, launches and leaves the screen in both rendering modes', () => {
    for (const mode of Object.values(RenderMode)) {
        const effects = [];
        const demo = new Demonstration(
            resources,
            {
                renderMode: mode,
                frameSize,
                audio: {
                    playMusic() {},
                    playEffect(id) {
                        effects.push(id);
                    },
                    stopEffects() {},
                },
            },
            1,
        );
        const rocket = demo.simulation.targets.find((body) => body.part.type === T.ROCKET);
        const initialY = rocket.y;
        const states = [];
        while (demo.index === 1) {
            const previous = rocket.part.state;
            demo.update();
            if (rocket.part.state !== previous && states.length < 9) states.push(rocket.part.state);
            if (rocket.part.state <= 6) assert.equal(rocket.y, initialY, mode);
        }
        assert.deepEqual(states, [1, 2, 3, 4, 5, 6, 7, 8, 9], mode);
        assert.ok(rocket.y < 0, mode);
        assert.equal(effects.filter((id) => id === 15).length, 1, mode);
    }
});

test('a gameplay rocket lifts from a solid floor after its fuse animation', () => {
    for (const mode of Object.values(RenderMode)) {
        const simulation = machine(mode);
        const rocket = simulation.body(1);
        for (let step = 0; step < simulation.updatesPerSecond * 2; step++) {
            simulation.update();
            if (rocket.part.state <= 6) assert.equal(rocket.y, 100, mode);
        }
        assert.ok(rocket.y < 0, mode);
        assert.ok(rocket.velocityY < 0, mode);
    }
});

test('continuous thrust retains the original acceleration per second between animation ticks', () => {
    for (const [mode, steps] of [
        [RenderMode.ORIGINAL, 10],
        [RenderMode.SMOOTH, 10],
    ]) {
        const simulation = machine(mode, { floor: false, state: 7 });
        const rocket = simulation.body(1);
        for (let step = 0; step < steps; step++) {
            const previous = rocket.velocityY;
            simulation.update();
            assert.ok(rocket.velocityY < previous, 'A burning motor must keep accelerating upward');
        }
        // 1090:16ad subtracts 0x400 after gravity, once per 55 ms in the original.
        const expected = 10 * (rocket.environment.acceleration - 1024);
        assert.ok(Math.abs(rocket.velocityY - expected) < 1e-8, mode);
        assert.equal(simulation.world.ticks, 10, mode);
    }
});

test('an unlit rocket on the floor does not receive motor thrust', () => {
    for (const mode of Object.values(RenderMode)) {
        const simulation = machine(mode, { lit: false });
        for (let step = 0; step < simulation.updatesPerSecond; step++) simulation.update();
        assert.equal(simulation.body(1).part.state, 0, mode);
        assert.equal(simulation.body(1).y, 100, mode);
    }
});
