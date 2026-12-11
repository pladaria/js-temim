import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import { collisionBorder, detectContacts } from '../src/game/collisions.mjs';
import { createPart, PartType } from '../src/game/parts.mjs';
import { cosine, direction, intersection, rotate, sine } from '../src/game/math.mjs';

const compiler = process.env.CC ?? 'cc';
const available = spawnSync(compiler, ['--version']).status === 0;

test('original quantized directions, trigonometry and parallel-line quirks are preserved', () => {
    assert.equal(direction(0, 100), 0);
    assert.equal(direction(-100, 0), 0x4000);
    assert.equal(direction(0, -100), 0x8000);
    assert.equal(direction(100, 0), 0xc000);
    assert.equal(sine(0x4000), 0x4000);
    assert.equal(cosine(0x8000), -0x4000);
    assert.deepEqual(rotate(100, 100, 0x4000), { x: -100, y: 100 });
    assert.deepEqual(
        intersection({ x1: 0, y1: 64, x2: 128, y2: 64 }, { x1: 64, y1: 0, x2: 64, y2: 128 }),
        { x: 64, y: 64, intersects: true },
    );
    assert.equal(
        intersection({ x1: 64, y1: 64, x2: 128, y2: 64 }, { x1: 64, y1: 64, x2: 128, y2: 64 })
            .intersects,
        false,
    );
});

test(
    'sweeps match C over 3000 polygons and 1200 open switch segments',
    { skip: !available },
    () => {
        const directory = mkdtempSync(join(tmpdir(), 'temim-reference-'));
        try {
            const binary = join(directory, 'collision-reference');
            const compilation = spawnSync(
                compiler,
                [
                    '-O2',
                    '-o',
                    binary,
                    new URL('./reference/collision-reference.c', import.meta.url).pathname,
                ],
                { encoding: 'utf8' },
            );
            assert.equal(compilation.status, 0, compilation.stderr);
            let seed = 0x61344;
            const random = (maximum) => {
                seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
                return seed % maximum;
            };
            const cases = [];
            const inputs = [];
            const angles = [0, 0x1000, 0x2000, 0x4000, 0x8000, 0xa000, 0xc000, 0xf000];
            let switchContacts = 0;
            for (let index = 0; index < 4200; index++) {
                const switchCase = index >= 3000;
                const ballType = [PartType.BOWLING_BALL, PartType.BASEBALL, PartType.SUPER_BALL][
                    random(3)
                ];
                const part = createPart(ballType, 0, 80 + random(100), 80 + random(100));
                const targetPart = createPart(
                    switchCase
                        ? PartType.LIGHT_SWITCH
                        : random(2)
                          ? PartType.INCLINE
                          : PartType.BRICK_WALL,
                    1,
                    100,
                    160,
                );
                if (switchCase) targetPart.state = random(8);
                else {
                    targetPart.width = 16 * (1 + random(6));
                    targetPart.height = targetPart.type === PartType.INCLINE ? 32 : 16;
                }
                targetPart.appearance = random(2) ? 0x10 : 0;
                const target = {
                    part: targetPart,
                    x: targetPart.x,
                    y: targetPart.y,
                    border: collisionBorder(targetPart),
                };
                const body = {
                    part,
                    x: part.x,
                    y: part.y,
                    previousX: part.x + random(41) - 20,
                    previousY: part.y + random(41) - 20,
                    border: collisionBorder(part),
                    contact: null,
                };
                const prior = random(2);
                const angle = angles[random(angles.length)];
                if (prior) body.contact = { target, angle };
                // Original DS:0cce / 0cd6: retain all four points for normal calculation.
                const targetPoints = !switchCase
                    ? target.border.map(({ x, y }) => [x, y])
                    : targetPart.state < 4
                      ? [
                            [8, 8],
                            [15, 8],
                            [15, 9],
                            [8, 9],
                        ]
                      : [
                            [15, 24],
                            [8, 24],
                            [8, 23],
                            [15, 23],
                        ];
                const input = [
                    body.x,
                    body.y,
                    body.previousX,
                    body.previousY,
                    part.width,
                    part.height,
                    target.x,
                    target.y,
                    targetPart.width,
                    targetPart.height,
                    prior,
                    angle,
                    body.border.length,
                    switchCase ? -4 : target.border.length,
                    ...body.border.flatMap(({ x, y }) => [x, y]),
                    ...targetPoints.flat(),
                ];
                inputs.push(input.join(' '));
                detectContacts(body, [target, body]);
                if (switchCase && body.contact) switchContacts++;
                cases.push([
                    body.x,
                    body.y,
                    body.contact?.angle ?? -1,
                    Number(body.rolling),
                    Number(body.contactLeft),
                    Number(body.contactRight),
                ]);
            }
            assert.ok(switchContacts > 10, 'Exercise actual switch contacts');
            const process = spawnSync(binary, [], {
                input: inputs.join('\n') + '\n',
                encoding: 'utf8',
                maxBuffer: 8 * 1024 * 1024,
            });
            assert.equal(process.status, 0, process.stderr);
            const expected = process.stdout
                .trim()
                .split('\n')
                .map((line) => line.split(' ').map(Number));
            assert.equal(expected.length, cases.length);
            for (let index = 0; index < cases.length; index++) {
                assert.deepEqual(cases[index], expected[index], `Sweep ${index}: ${inputs[index]}`);
            }
        } finally {
            rmSync(directory, { recursive: true, force: true });
        }
    },
);
