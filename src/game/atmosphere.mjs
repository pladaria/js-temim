import { PartType, partDefinition } from './parts.mjs';

export const POSITION_SCALE = 512;

export function signedWord(value) {
    return (value << 16) >> 16;
}

// Original 1090:0000. Each division truncates toward zero, as in the Win16 code.
export function atmosphere(gravity, pressure, type) {
    const density = partDefinition(type).density;
    const air = pressure < 70 ? pressure >> 1 : pressure * 16;
    const attraction = gravity < 140 ? (gravity >> 2) + 1 : gravity > 278 ? gravity * 2 : gravity;
    let acceleration = 0;
    if (density > air) acceleration = attraction - Math.trunc((air * attraction) / density);
    if (density < air) acceleration = Math.trunc((density * attraction) / air) - attraction;
    let terminalVelocity = 0x2600 - air;
    if (type === PartType.BULLET || type === PartType.CANNONBALL) terminalVelocity = 0x3000;
    if (type === PartType.BULLET) acceleration = 0;
    if (type === PartType.EIGHT_BALL) acceleration = 0;
    return { acceleration, terminalVelocity };
}

// 1090:01b0, 1090:012d and 1090:0240. Positions have nine fractional bits.
export function accelerate(body, environment) {
    body.velocityY = signedWord(body.velocityY + environment.acceleration);
    body.velocityX = Math.max(
        -environment.terminalVelocity,
        Math.min(environment.terminalVelocity, body.velocityX),
    );
    body.velocityY = Math.max(
        -environment.terminalVelocity,
        Math.min(environment.terminalVelocity, body.velocityY),
    );
    body.force = (Math.abs(body.velocityX) + Math.abs(body.velocityY)) * body.mass;
}

export function advanceMotion(body, environment) {
    body.positionX = (body.positionX + body.velocityX) | 0;
    body.positionY = (body.positionY + body.velocityY) | 0;
    if (body.rolling) {
        body.positionY += environment.acceleration <= 0 ? -2 * POSITION_SCALE : 2 * POSITION_SCALE;
    }
    body.x = signedWord(body.positionX >> 9);
    body.y = signedWord(body.positionY >> 9);
    if (body.x < -1000 || body.x > 6000) {
        body.x = Math.max(-1000, Math.min(6000, body.x));
        body.positionX = body.x * POSITION_SCALE;
    }
    if (body.y < -1000 || body.y > 6000) {
        body.y = Math.max(-1000, Math.min(6000, body.y));
        body.positionY = body.y * POSITION_SCALE;
    }
}

export function integrateMotion(body, environment) {
    accelerate(body, environment);
    advanceMotion(body, environment);
}
