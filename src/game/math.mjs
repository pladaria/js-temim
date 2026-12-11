// SPDX-License-Identifier: GPL-3.0-or-later
// Integer algorithms corroborated against TEMIM and OpenTIM (see README credits).
import { ARCTANGENT, COSINE } from '../data/math-tables.mjs';

export const word = (value) => value & 0xffff;
export const signed = (value) => (value << 16) >> 16;

// 1040:1442. Zero points down; a full clockwise turn occupies one unsigned word.
export function direction(dx, dy) {
    const negativeX = dx < 0;
    const negativeY = dy < 0;
    dx = Math.abs(dx);
    dy = Math.abs(dy);
    let angle;
    if (!dx) angle = 1024;
    else if (!dy) angle = 0;
    else if (dx === dy) angle = 512;
    else if (dx < dy) angle = 1024 - ARCTANGENT[Math.trunc((dx * 512) / dy)];
    else angle = ARCTANGENT[Math.trunc((dy * 512) / dx)];
    if (negativeX) angle = 2048 - angle;
    if (negativeY) angle = 4096 - angle;
    return word((angle - 1024) * 16);
}

// 10c8:296e / 10c8:2946. These deliberately use the original quantized table.
export function cosine(angle) {
    const index = word(angle) >> 4;
    return COSINE[index & 2048 ? 4096 - index : index];
}

export function sine(angle) {
    return cosine(word(angle + 0xc000));
}

export function rotate(x, y, angle) {
    const c = cosine(angle);
    const s = sine(angle);
    return {
        x: signed((Math.imul(x, c) - Math.imul(y, s)) >> 14),
        y: signed((Math.imul(x, s) + Math.imul(y, c)) >> 14),
    };
}

export function quadrant(angle) {
    angle = word(angle);
    if (angle === 0x2000) return 0;
    if (angle === 0xa000) return 2;
    return word(angle + 0x2000) >> 14;
}

export function between(value, first, second) {
    const low = Math.min(first, second);
    const high = Math.max(first, second);
    return word(value - low) <= word(high - low);
}

// 10a8:00c1. Preserve the game's unusual parallel-segment case and truncation.
export function intersection(a, b) {
    const ax = a.x1 - a.x2;
    const ay = a.y1 - a.y2;
    const bx = b.x2 - b.x1;
    const by = b.y2 - b.y1;
    const first = (Math.imul(ay, a.x2) - Math.imul(ax, a.y2)) | 0;
    const second = (Math.imul(by, b.x1) - Math.imul(bx, b.y1)) | 0;
    const determinant = (Math.imul(by, ax) - Math.imul(bx, ay)) | 0;
    let x = 0;
    let y = 0;
    if (determinant) {
        x = signed(Math.trunc(((Math.imul(second, ax) - Math.imul(first, bx)) | 0) / determinant));
        y = signed(Math.trunc(((Math.imul(second, ay) - Math.imul(first, by)) | 0) / determinant));
    } else if (((Math.imul(by, a.x1) + Math.imul(bx, a.y1)) | 0) === 0) {
        x = a.x2;
        y = a.y2;
    }
    return {
        x,
        y,
        intersects:
            between(x, a.x1, a.x2) &&
            between(x, b.x1, b.x2) &&
            between(y, a.y1, a.y2) &&
            between(y, b.y1, b.y2),
    };
}

export function extendEndpoint(line) {
    return {
        ...line,
        x2: signed(line.x2 + Math.sign(line.x2 - line.x1)),
        y2: signed(line.y2 + Math.sign(line.y2 - line.y1)),
    };
}
