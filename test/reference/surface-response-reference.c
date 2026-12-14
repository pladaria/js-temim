/* SPDX-License-Identifier: GPL-3.0-or-later
 * Test-only semantic reconstruction from TEMIM 1.02 assembly:
 * 1090:012d (limits), 1090:033f (rolling), 1090:0644 (bounce).
 * Integer widths and signed shifts follow those routines. This is not a VM.
 * Lookup values come from the original 10c8:296e / 2946 cosine table.
 */
#include <stdint.h>
#include <stdio.h>
#include <stdlib.h>

typedef int16_t Word;
typedef uint16_t Angle;
static Word cosine_table[2049];
static Word cosine(Angle angle) {
    unsigned index = angle >> 4;
    return cosine_table[index & 2048 ? 4096 - index : index];
}
static Word sine(Angle angle) { return cosine((Angle)(angle + 0xc000)); }
static Word limit(Word value, int terminal) {
    return value > terminal ? terminal : value < -terminal ? -terminal : value;
}
static void rotate(Word *x, Word *y, Angle angle) {
    Word c = cosine(angle), s = sine(angle), old_x = *x, old_y = *y;
    *x = (Word)(((int32_t)old_x * c - (int32_t)old_y * s) >> 14);
    *y = (Word)(((int32_t)old_x * s + (int32_t)old_y * c) >> 14);
}
static void rolling(Word *vx, Word *vy, Angle angle, Word gravity,
                    Word friction, int extra_friction) {
    Word c = cosine((Angle)-angle), s = sine((Angle)-angle);
    Word lateral = ((*vx > 0 && (Word)angle > 0) || (*vx < 0 && (Word)angle < 0))
        ? (Word)(((int32_t)s * *vx) >> 14) : 0;
    Word normal = abs((Word)(((int32_t)c * abs(gravity)) >> 14)) + abs(lateral);
    Word drag = (Word)(((int32_t)normal * friction) >> 8);
    Word resistance = abs((Word)(((int32_t)c * drag) >> 14)) + (extra_friction ? 32 : 2);
    Word slope = (Word)(((int32_t)s * abs(gravity)) >> 14);
    Word tangent_gravity = (Word)(((int32_t)abs(c) * slope) >> 14);
    Word horizontal = (Word)(*vx + tangent_gravity);
    if (horizontal < 0) {
        Word reduced = (Word)(horizontal + resistance);
        *vx = reduced < 0 ? reduced : 0;
    } else {
        Word reduced = (Word)(horizontal - resistance);
        *vx = reduced > 0 ? reduced : 0;
    }
    Word vertical = (angle + 0x4000u) & 0x8000 ? (Word)-*vx : *vx;
    *vy = (Word)(((int32_t)s * vertical) >> 14);
}
static void rebound(Word *vx, Word *vy, Angle angle, Word elasticity, int friction) {
    rotate(vx, vy, angle);
    if (!friction) *vy = (Word)-*vy;
    else {
        Word reflected = (Word)-(((int32_t)*vy * elasticity) >> 8);
        if (reflected < 0) { reflected = (Word)(reflected + 64); *vy = reflected < 0 ? reflected : 0; }
        else { reflected = (Word)(reflected - 64); *vy = reflected > 0 ? reflected : 0; }
    }
    rotate(vx, vy, (Angle)-angle);
}
int main(void) {
    for (int i = 0; i < 2049; i++) {
        int value; if (scanf("%d", &value) != 1) return 2;
        cosine_table[i] = value;
    }
    int mode, x, y, vx, vy, angle, left, right, gravity, friction, elasticity, extra, terminal;
    while (scanf("%d %d %d %d %d %d %d %d %d %d %d %d %d", &mode, &x, &y, &vx, &vy,
                 &angle, &left, &right, &gravity, &friction, &elasticity, &extra, &terminal) == 13) {
        Angle surface = angle;
        if (surface == 0 || surface == 0x8000) {
            if (!left) surface += 0x1000;
            else if (!right) surface -= 0x1000;
        }
        Word out_x = vx, out_y = vy;
        if (mode) rolling(&out_x, &out_y, surface, gravity, friction, extra);
        else rebound(&out_x, &out_y, surface, elasticity, friction);
        out_x = limit(out_x, terminal); out_y = limit(out_y, terminal);
        int32_t position_x = mode ? x * 512 + 137 : x * 512 + (out_x >= 0 ? 511 : 0);
        int32_t position_y = y * 512 + (gravity >= 0 ? 511 : 0);
        printf("%d %d %d %d\n", out_x, out_y, position_x, position_y);
    }
    return 0;
}
