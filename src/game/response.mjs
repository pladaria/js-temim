// SPDX-License-Identifier: GPL-3.0-or-later
// Original 1090:033f, 1090:0644 and 1090:0809; OpenTIM corroborates the typed arithmetic.
import { PartType, partDefinition } from './parts.mjs';
import { cosine, direction, rotate, signed, sine, word } from './math.mjs';
import { POSITION_SCALE } from './atmosphere.mjs';

function clampVelocity(body) {
    const terminal = body.environment.terminalVelocity;
    body.velocityX = Math.max(-terminal, Math.min(terminal, body.velocityX));
    body.velocityY = Math.max(-terminal, Math.min(terminal, body.velocityY));
}

function snapFractions(body) {
    body.positionX = body.x * POSITION_SCALE + (body.velocityX >= 0 ? POSITION_SCALE - 1 : 0);
    body.positionY =
        body.y * POSITION_SCALE + (body.environment.acceleration >= 0 ? POSITION_SCALE - 1 : 0);
}

function adjustedAngle(body) {
    let angle = body.contact.angle;
    if (angle === 0 || angle === 0x8000) {
        if (!body.contactLeft) angle += 0x1000;
        else if (!body.contactRight) angle -= 0x1000;
    }
    return word(angle);
}

export function bounceOffSurface(body) {
    const angle = adjustedAngle(body);
    const definition = partDefinition(body.part.type);
    const target = partDefinition(body.contact.target.part.type);
    const rotated = rotate(body.velocityX, body.velocityY, angle);
    let elasticity = Math.min(definition.elasticity, target.elasticity);
    if (body.part.type === PartType.SUPER_BALL && elasticity > 127) {
        elasticity = definition.elasticity;
    }
    if (!definition.friction) rotated.y = signed(-rotated.y);
    else {
        const reflected = signed(-(Math.imul(rotated.y, elasticity) >> 8));
        rotated.y = signed(
            reflected < 0 ? Math.min(0, reflected + 64) : Math.max(0, reflected - 64),
        );
    }
    const velocity = rotate(rotated.x, rotated.y, -angle);
    body.velocityX = velocity.x;
    body.velocityY = velocity.y;
    clampVelocity(body);
    snapFractions(body);
}

export function rollOnSurface(body, timeScale = 1) {
    const angle = adjustedAngle(body);
    const acceleration = body.environment.acceleration;
    const target = body.contact.target.part;
    const friction =
        target.type === PartType.CONVEYOR && target.secondaryState
            ? 256
            : Math.max(
                  partDefinition(body.part.type).friction,
                  partDefinition(target.type).friction,
              );
    const c = cosine(-angle);
    const s = sine(-angle);
    const signedAngle = signed(angle);
    const aligned =
        (body.velocityX > 0 && signedAngle > 0) || (body.velocityX < 0 && signedAngle < 0);
    const lateral = aligned ? Math.imul(s, body.velocityX) >> 14 : 0;
    const normal = Math.abs(Math.imul(c, Math.abs(acceleration)) >> 14) + Math.abs(lateral);
    const resistance =
        Math.abs(Math.imul(c, signed(Math.imul(normal, friction) >>> 8)) >> 14) +
        (body.part.flags & 0x20 ? 32 : 2);
    const downhill = Math.imul(signed(Math.imul(s, Math.abs(acceleration)) >> 14), Math.abs(c));
    // Rolling resistance contains a velocity-proportional term on uphill surfaces.
    // Fractional powers of the original affine update preserve its decay per 55 ms;
    // multiplying that term directly by dt weakens resistance at higher update rates.
    const decay = aligned ? (Math.abs(c * s) / (16384 * 16384)) * (friction / 256) : 0;
    const responseTime =
        timeScale === 1
            ? 1
            : decay > 0
              ? -Math.expm1(Math.log1p(-decay) * timeScale) / decay
              : timeScale;
    const horizontal =
        timeScale === 1
            ? signed(body.velocityX + signed(downhill >> 14))
            : body.velocityX + signed(downhill >> 14) * responseTime;
    const scaledResistance = resistance * responseTime;
    body.velocityX =
        horizontal < 0
            ? Math.min(0, horizontal + scaledResistance)
            : Math.max(0, horizontal - scaledResistance);
    const vertical = word(angle + 0x4000) & 0x8000 ? -body.velocityX : body.velocityX;
    body.velocityY = signed(Math.imul(sine(-angle), vertical) >> 14);
    clampVelocity(body);
    body.positionY = body.y * POSITION_SCALE + (acceleration >= 0 ? POSITION_SCALE - 1 : 0);
}

function collisionCenter(body, sampleStep) {
    return {
        x:
            Math.floor(body.x + (body.velocityX * sampleStep) / POSITION_SCALE) +
            (body.part.width >> 1),
        y:
            Math.floor(body.y + (body.velocityY * sampleStep) / POSITION_SCALE) +
            (body.part.height >> 1),
    };
}

// sampleStep is measured in original ticks. Only the normal is sampled; collision detection,
// velocities, masses, damping and the bodies' actual positions keep their existing rules.
export function collideMovingBodies(body, other, sampleStep = 0) {
    const firstCenter = collisionCenter(body, sampleStep);
    const secondCenter = collisionCenter(other, sampleStep);
    const angle = word(
        direction(firstCenter.x - secondCenter.x, secondCenter.y - firstCenter.y) + 0xc000,
    );
    const first = rotate(body.velocityX, body.velocityY, angle);
    const second = rotate(other.velocityX, other.velocityY, angle);
    // 1090:0809 uses definition masses here, even when a bucket has contents.
    const firstMass = partDefinition(body.part.type).mass;
    const secondMass = partDefinition(other.part.type).mass;
    const firstMomentum = firstMass * first.x;
    const secondMomentum = secondMass * second.x;
    const total = firstMass + secondMass;
    const x1 = signed(
        Math.trunc((firstMomentum + secondMomentum * 2 - secondMass * first.x) / total),
    );
    const x2 = signed(
        Math.trunc((secondMomentum + firstMomentum * 2 - firstMass * second.x) / total),
    );
    const a = rotate(x1, first.y, -angle);
    const b = rotate(x2, second.y, -angle);
    body.velocityX = a.x >> 1;
    body.velocityY = a.y >> 1;
    other.velocityX = b.x >> 1;
    other.velocityY = b.y >> 1;
    let separate =
        (Math.abs(body.velocityX) < 256 && Math.abs(other.velocityX) < 256) || body.rolling;
    if (Math.abs(body.velocityY) < Math.abs(body.velocityX)) separate = false;
    if (body.part.properties & 0x10) separate = true;
    if (separate) {
        const left = body.x + (body.part.width >> 1) < other.x + (other.part.width >> 1);
        body.velocityX = left ? Math.min(body.velocityX, -1024) : Math.max(body.velocityX, 1024);
        if (!(body.part.properties & 0x10)) {
            other.velocityX = left
                ? Math.max(other.velocityX, 1024)
                : Math.min(other.velocityX, -1024);
        }
    }
    body.responded = true;
    other.responded = true;
    clampVelocity(body);
    clampVelocity(other);
    snapFractions(body);
    snapFractions(other);
}
