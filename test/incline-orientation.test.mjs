import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import { Resources } from '../src/resources.mjs';
import { World } from '../src/game/world.mjs';
import { Editor } from '../src/game/editor.mjs';
import { Appearance, PartType as T, createPart } from '../src/game/parts.mjs';
import { resetDesignPart } from '../src/game/design.mjs';
import { collisionBorder } from '../src/game/collisions.mjs';
import { EnhancedSimulation } from '../src/game/enhanced-simulation.mjs';
import { SpriteRenderer } from '../src/graphics/sprites.mjs';
import { SaveStore } from '../src/storage.mjs';

const resources = await new Resources(new URL('../win31/', import.meta.url), async (url) => ({
    ok: true,
    arrayBuffer: async () => new Uint8Array(await readFile(url)).buffer,
})).load();
const frameSize = (type, state) => {
    const frame = resources.shape(type).frames[state];
    return frame ? [frame.width, frame.height] : null;
};
const orientations = [
    0,
    Appearance.FLIP_X,
    Appearance.FLIP_Y,
    Appearance.FLIP_X | Appearance.FLIP_Y,
];

function ramp(width, orientation) {
    const part = createPart(T.INCLINE, 0, 240, 200);
    part.width = part.designWidth = width;
    part.state = width / 16 - 1;
    part.appearance = (part.appearance & ~Appearance.FLIP_X) | orientation;
    resetDesignPart(part, frameSize);
    return part;
}
function world(parts) {
    return new World({ freeform: true, parts, gravity: 272, airPressure: 67 });
}
function visualTop(renderer, part, column) {
    const commands = [];
    renderer.commands(part, 0, commands);
    const command = commands[0];
    const shape = resources.shape(T.INCLINE),
        frame = shape.frames[command.frame];
    const x = command.flipX ? frame.width - 1 - column : column;
    for (let y = 0; y < frame.height; y++) {
        const sourceY = command.flipY ? frame.height - 1 - y : y;
        const pixel = ((frame.y + sourceY) * shape.bitmap.width + frame.x + x) * 4;
        if (shape.bitmap.rgba[pixel + 3]) return y;
    }
    throw new Error('Empty incline column');
}

test('incline outlines match the original sprites in all sizes and saved orientations', () => {
    const renderer = new SpriteRenderer({}, resources);
    for (const width of [16, 32, 48, 64])
        for (const orientation of orientations) {
            const part = world([ramp(width, orientation)]).part(0);
            const [first, last] = collisionBorder(part);
            for (const x of [2, Math.floor(width / 2), width - 3]) {
                const y = first.y + ((last.y - first.y) * x) / (last.x - first.x);
                assert.ok(
                    Math.abs(visualTop(renderer, part, x) - y) < 2,
                    `Width ${width}, orientation ${orientation}, column ${x}`,
                );
            }
            assert.equal(part.appearance & Appearance.FLIP_Y, 0);
        }
});

test('both incline flip controls use the native toggle and undo as one operation', () => {
    for (const vertical of [false, true])
        for (const orientation of [0, Appearance.FLIP_X]) {
            const machine = world([ramp(64, orientation)]);
            const editor = new Editor(machine, { frameSize });
            editor.selection = 0;
            const before = machine.snapshot();
            assert.equal(editor.flip(vertical), true);
            const after = machine.snapshot();
            assert.equal(
                machine.part(0).appearance & Appearance.FLIP_X,
                orientation ^ Appearance.FLIP_X,
            );
            assert.equal(machine.part(0).appearance & Appearance.FLIP_Y, 0);
            assert.equal(editor.history.length, 1);
            editor.undo();
            assert.deepEqual(machine.parts, before);
            editor.redo();
            assert.deepEqual(machine.parts, after);
        }
});

test('a falling cannonball follows the visible incline in both physics modes', () => {
    for (const mode of ['original', 'enhanced'])
        for (const orientation of orientations) {
            const slope = ramp(64, orientation);
            const ball = createPart(T.CANNONBALL, 1, 260, 100);
            ball.group = 'moving';
            const simulation = new EnhancedSimulation(world([slope, ball]), {
                physicsMode: mode,
                frameSize,
            });
            const incline = simulation.body(0),
                cannonball = simulation.body(1);
            const leftward =
                Boolean(orientation & Appearance.FLIP_X) !==
                Boolean(orientation & Appearance.FLIP_Y);
            let struck = false;
            for (let step = 0; step < simulation.updatesPerSecond * 4; step++) {
                simulation.update();
                if (!struck && cannonball.contact?.target === incline) {
                    struck = true;
                    assert.equal(cannonball.contact.borderIndex, 0);
                    assert.ok(
                        leftward ? cannonball.velocityX < 0 : cannonball.velocityX > 0,
                        `${mode}, orientation ${orientation}: impact must follow the visible slope`,
                    );
                }
            }
            assert.ok(struck, `${mode}, orientation ${orientation}`);
            assert.ok(
                leftward ? cannonball.x < incline.x : cannonball.x > incline.x + 64,
                `${mode}, orientation ${orientation}: cannonball must leave on the downhill side`,
            );
        }
});

test('compact puzzle-26 saves retain their visible slope through loading and export', () => {
    let stored = null;
    const storage = {
        getItem: () => stored,
        setItem: (_key, value) => {
            stored = value;
        },
    };
    const save = new SaveStore(storage);
    save.setOriginalPuzzles(resources.puzzles);
    const machine = new World(resources.puzzle(26));
    const part = machine.part(50);
    Object.assign(part, { group: 'placed', x: 248, y: 168, state: 3, width: 64, designWidth: 64 });
    // Reproduce the old port's vertical flip on this originally left-facing incline.
    part.appearance |= Appearance.FLIP_X | Appearance.FLIP_Y;
    save.saveMachine('puzzle:26', machine.parts, machine.puzzle);
    const legacy = JSON.parse(stored);
    const restored = new World(resources.puzzle(26));
    restored.restore(save.loadMachine('puzzle:26'));
    assert.equal(restored.part(50).appearance & (Appearance.FLIP_X | Appearance.FLIP_Y), 0);
    assert.deepEqual([restored.part(50).x, restored.part(50).y], [248, 168]);
    const [first, second] = collisionBorder(restored.part(50));
    assert.ok(second.y > first.y, 'The saved visible downhill direction must remain rightward');
    // Loading does not mutate the exported source; the next normal save writes native flags.
    assert.deepEqual(JSON.parse(stored), legacy);
    save.saveMachine('puzzle:26', restored.parts, restored.puzzle);
    const exported = save.exportState();
    const imported = new SaveStore(storage);
    imported.setOriginalPuzzles(resources.puzzles);
    imported.importState(exported);
    assert.equal(
        imported.loadMachine('puzzle:26').find((p) => p.id === 50).appearance &
            (Appearance.FLIP_X | Appearance.FLIP_Y),
        0,
    );
    assert.deepEqual(imported.data.completed, save.data.completed);
});
