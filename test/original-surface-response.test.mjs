import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import { COSINE } from '../src/data/math-tables.mjs';
import { bounceOffSurface, rollOnSurface } from '../src/game/response.mjs';
import { atmosphere } from '../src/game/atmosphere.mjs';
import { createPart, partDefinition, PartType as T } from '../src/game/parts.mjs';

const compiler = process.env.CC ?? 'cc';
const available = spawnSync(compiler, ['--version']).status === 0;

test(
    'native surface responses match assembly-derived C over 2400 integer states',
    { skip: !available },
    () => {
        const directory = mkdtempSync(join(tmpdir(), 'temim-surface-reference-'));
        try {
            const binary = join(directory, 'surface-response-reference');
            const compilation = spawnSync(
                compiler,
                [
                    '-O2',
                    '-o',
                    binary,
                    new URL('./reference/surface-response-reference.c', import.meta.url).pathname,
                ],
                { encoding: 'utf8' },
            );
            assert.equal(compilation.status, 0, compilation.stderr);
            let seed = 0x29cafe;
            const random = (maximum) => {
                seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
                return seed % maximum;
            };
            const inputs = [],
                actual = [];
            const types = [
                T.BASEBALL,
                T.CANNONBALL,
                T.BOWLING_BALL,
                T.TENNIS_BALL,
                T.SUPER_BALL,
                T.BULLET,
                T.BUCKET,
                T.BALLOON,
                T.ROCKET,
                T.EIGHT_BALL,
            ];
            const targets = [T.INCLINE, T.BRICK_WALL, T.CONVEYOR];
            const angles = [0, 0x8000, 62992, 2544, 57968, 7568, 9360, 0x2000, 0xe000];
            for (let index = 0; index < 2400; index++) {
                const mode = index % 2,
                    type = types[random(types.length)];
                const part = createPart(type, 0, random(2000) - 500, random(600) - 100);
                const target = createPart(targets[random(targets.length)], 1, 0, 0);
                target.secondaryState = random(3) - 1;
                const angle = index % 3 ? angles[random(angles.length)] : random(65536);
                const body = {
                    part,
                    x: part.x,
                    y: part.y,
                    velocityX: random(28001) - 14000,
                    velocityY: random(28001) - 14000,
                    contact: { target: { part: target }, angle },
                    contactLeft: Boolean(random(2)),
                    contactRight: Boolean(random(2)),
                    environment: atmosphere([0, 90, 272, 300][random(4)], 67, type),
                    positionX: part.x * 512 + 137,
                    positionY: part.y * 512 + 333,
                };
                const definition = partDefinition(type),
                    other = partDefinition(target.type);
                let elasticity = Math.min(definition.elasticity, other.elasticity);
                if (type === T.SUPER_BALL && elasticity > 127) elasticity = definition.elasticity;
                const friction = mode
                    ? target.type === T.CONVEYOR && target.secondaryState
                        ? 256
                        : Math.max(definition.friction, other.friction)
                    : definition.friction;
                inputs.push(
                    [
                        mode,
                        body.x,
                        body.y,
                        body.velocityX,
                        body.velocityY,
                        angle,
                        Number(body.contactLeft),
                        Number(body.contactRight),
                        body.environment.acceleration,
                        friction,
                        elasticity,
                        Number(Boolean(part.flags & 0x20)),
                        body.environment.terminalVelocity,
                    ].join(' '),
                );
                if (mode) rollOnSurface(body);
                else bounceOffSurface(body);
                actual.push([body.velocityX, body.velocityY, body.positionX, body.positionY]);
            }
            const reference = spawnSync(binary, [], {
                input: COSINE.join(' ') + '\n' + inputs.join('\n') + '\n',
                encoding: 'utf8',
                maxBuffer: 8 * 1024 * 1024,
            });
            assert.equal(reference.status, 0, reference.stderr);
            const expected = reference.stdout
                .trim()
                .split('\n')
                .map((line) => line.split(' ').map(Number));
            assert.equal(expected.length, actual.length);
            for (let index = 0; index < actual.length; index++)
                assert.deepEqual(actual[index], expected[index], inputs[index]);
        } finally {
            rmSync(directory, { recursive: true, force: true });
        }
    },
);

test('native ramp-tip bounce and next rolling response match the audited frames', () => {
    const part = createPart(T.CANNONBALL, 34, 352, 161);
    const ramp = createPart(T.INCLINE, 13, 296, 168);
    const body = {
        part,
        x: 352,
        y: 161,
        velocityX: -1320,
        velocityY: 2779,
        contact: { target: { part: ramp }, angle: 62992 },
        contactLeft: true,
        contactRight: false,
        environment: atmosphere(272, 67, T.CANNONBALL),
        positionX: 179608,
        positionY: 84908,
    };
    bounceOffSurface(body);
    assert.deepEqual(
        [body.velocityX, body.velocityY, body.positionX, body.positionY],
        [-517, -451, 180224, 82943],
    );
    // Native next tick: accelerate by 272, advance X, then correct the supporting position.
    Object.assign(body, { x: 350, y: 160, velocityY: -179, positionX: 179707, positionY: 82764 });
    body.contact.angle = 57968;
    rollOnSurface(body);
    assert.deepEqual(
        [body.velocityX, body.velocityY, body.positionX, body.positionY],
        [-356, -237, 179707, 82431],
    );
});
