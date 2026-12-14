/* SPDX-License-Identifier: GPL-3.0-or-later
 * Secondary native test oracle: collision-only functions from OpenTIM, commit
 * 83fac1af87651fb6bcb128c9470fad236133e3c8 (OpenTIM contributors).
 * https://github.com/mrfixit2001/OpenTIM
 * Two direction comparisons are explicitly word-sized to match the TEMIM assembly.
 * Fixture domain excludes buckets and state-dependent sprite size changes.
 * This C is test-only. It is never shipped to or executed by the browser.
 */
#include <stdio.h>
#include <stdint.h>
#include <stdlib.h>
#include <stdbool.h>
typedef int16_t s16;
typedef uint16_t u16;
typedef int32_t s32;
typedef uint32_t u32;
typedef uint8_t byte;
struct ShortVec { s16 x,y; };
struct BorderPoint { byte x,y; u16 normal_angle; };
struct Line { struct ShortVec p0,p1; };
struct Part {
    struct Part *next;
    int type;
    u16 flags1,flags2,flags3;
    struct ShortVec pos,pos_prev1,size,size_something2;
    struct BorderPoint *borders_data;
    u16 num_borders;
    struct Part *bounce_part;
    u16 bounce_angle,bounce_border_index;
    byte bounce_field_0x86[2];
};
enum PartType { P_BOWLING_BALL=0, P_BRICK_WALL=1, P_GUN_BULLET=20, P_CANNON_BALL=43,
    P_POKEY_THE_CAT=12, P_MORT_THE_MOUSE=42, P_CHEESE=52, P_MEL_SCHLEMMING=54,
    P_MELS_HOUSE=58, P_EIGHTBALL=63, F1_0001=1, F1_0002=2, F1_0004=4, F1_4000=0x4000,
    F2_DISAPPEARED=0x2000, F2_8000=0x8000, CHOOSE_STATIC_OR_ELSE_MOVING_PART=0x3000,
    CHOOSE_MOVING_PART=0x1000 };
#define MIN(a,b) ((a)<(b)?(a):(b))
#define MAX(a,b) ((a)>(b)?(a):(b))
#define NO_FLAGS(a,b) (!((a)&(b)))
#define VEC_EQ(a,b) ((a).x==(b).x && (a).y==(b).y)
static struct Part *PART_3a6c,*PART_3a6a,*PART_3a68,*root;
static u16 TMP_BOUNCE_ANGLE_3a6c;
static u16 TMP_MOVEMENT_ANGLE_3a6c;
static u16 TMP_QUADRANT;
static s16 TMP_X2_3a6c;
static s16 TMP_X_3a6a;
static s16 TMP_X_CENTER_3a6a;
static s16 TMP_X_CENTER_3a6c;
static s16 TMP_X_DELTA_3a6c;
static s16 TMP_X_LEFTMOST_3a6c;
static s16 TMP_X_RIGHT_3a6a;
static s16 TMP_X_RIGHT_3a6c;
static s16 TMP_Y2_3a6c;
static s16 TMP_Y_3a6a;
static s16 TMP_Y_BOTTOM_3a6a;
static s16 TMP_Y_BOTTOM_3a6c;
static s16 TMP_Y_CENTER_3a6a;
static s16 TMP_Y_CENTER_3a6c;
static s16 TMP_Y_DELTA_3a6c;
static s16 TMP_Y_TOPMOST_3a6c;
static const u16 lookup[512] = {0,1,2,3,5,6,7,8,10,11,12,14,15,16,17,19,20,21,22,24,25,26,27,29,30,31,33,34,35,36,38,39,40,41,43,44,45,47,48,49,50,52,53,54,55,57,58,59,60,62,63,64,65,67,68,69,71,72,73,74,76,77,78,79,81,82,83,84,86,87,88,89,91,92,93,94,96,97,98,99,101,102,103,104,106,107,108,109,110,112,113,114,115,117,118,119,120,122,123,124,125,126,128,129,130,131,133,134,135,136,137,139,140,141,142,144,145,146,147,148,150,151,152,153,154,156,157,158,159,160,162,163,164,165,166,168,169,170,171,172,174,175,176,177,178,179,181,182,183,184,185,186,188,189,190,191,192,193,195,196,197,198,199,200,202,203,204,205,206,207,208,210,211,212,213,214,215,216,218,219,220,221,222,223,224,226,227,228,229,230,231,232,233,234,236,237,238,239,240,241,242,243,244,246,247,248,249,250,251,252,253,254,255,257,258,259,260,261,262,263,264,265,266,267,268,269,270,272,273,274,275,276,277,278,279,280,281,282,283,284,285,286,287,288,289,290,291,293,294,295,296,297,298,299,300,301,302,303,304,305,306,307,308,309,310,311,312,313,314,315,316,317,318,319,320,321,322,323,324,325,326,327,328,329,330,331,332,333,334,334,335,336,337,338,339,340,341,342,343,344,345,346,347,348,349,350,351,352,353,353,354,355,356,357,358,359,360,361,362,363,364,365,365,366,367,368,369,370,371,372,373,374,375,375,376,377,378,379,380,381,382,383,383,384,385,386,387,388,389,390,390,391,392,393,394,395,396,396,397,398,399,400,401,402,402,403,404,405,406,407,407,408,409,410,411,412,412,413,414,415,416,417,417,418,419,420,421,421,422,423,424,425,425,426,427,428,429,429,430,431,432,433,433,434,435,436,437,437,438,439,440,440,441,442,443,444,444,445,446,447,447,448,449,450,450,451,452,453,453,454,455,456,456,457,458,459,459,460,461,462,462,463,464,464,465,466,467,467,468,469,470,470,471,472,472,473,474,475,475,476,477,477,478,479,479,480,481,482,482,483,484,484,485,486,486,487,488,488,489,490,490,491,492,493,493,494,495,495,496,497,497,498,499,499,500,500,501,502,502,503,504,504,505,506,506,507,508,508,509,510,510,511};

static inline s16 utos(u16 n) { return (s16)n; }
static u16 arctan_c(int dx,int dy) {
    int nx=dx<0, ny=dy<0; dx=abs(dx);dy=abs(dy);
    u16 n= dx==0?1024:dy==0?0:dx==dy?512:dx<dy?1024-lookup[dx*512/dy]:lookup[dy*512/dx];
    if(nx)n=2048-n;if(ny)n=4096-n;return (n-1024)*16;
}
static u16 quadrant_from_angle(u16 a) {
    if(a==0x2000)return 0;if(a==0xa000)return 2;return ((u16)(a+0x2000))>>14;
}
static u16 part_get_movement_delta_angle(struct Part*p) {
    return arctan_c(p->pos_prev1.x-p->pos.x,p->pos.y-p->pos_prev1.y);
}
static int calculate_line_intersection_helper(s16 a,s16 b,s16 c) {
    s16 t;if(b>c){t=b;b=c;c=t;}return (u16)(a-b)<=(u16)(c-b);
}
static bool calculate_line_intersection(const struct Line*a,const struct Line*b,struct ShortVec*out) {
    s32 ax=a->p0.x-a->p1.x,ay=a->p0.y-a->p1.y,bx=b->p1.x-b->p0.x,by=b->p1.y-b->p0.y;
    s32 p=ay*a->p1.x-ax*a->p1.y,q=by*b->p0.x-bx*b->p0.y,d=by*ax-bx*ay;
    if(d){out->x=(q*ax-p*bx)/d;out->y=(q*ay-p*by)/d;}
    else if(by*a->p0.x+bx*a->p0.y==0)*out=a->p1;
    else {out->x=0;out->y=0;}
    return calculate_line_intersection_helper(out->x,a->p0.x,a->p1.x) &&
        calculate_line_intersection_helper(out->x,b->p0.x,b->p1.x) &&
        calculate_line_intersection_helper(out->y,a->p0.y,a->p1.y) &&
        calculate_line_intersection_helper(out->y,b->p0.y,b->p1.y);
}
static void part_set_size_and_pos_render(struct Part*p) { (void)p; }
static bool bucket_contains(struct Part*p,struct Part*q) {(void)p;(void)q;return false;}
static struct Part*get_first_part(int flags) {(void)flags;return root;}
static struct Part*next_part_or_fallback(struct Part*p,int flags) {(void)flags;return p->next;}

void four_points_adjust_p1_by_one(struct Line *points) {
    if (points->p1.x < points->p0.x) {
        points->p1.x -= 1;
    } else if (points->p1.x > points->p0.x) {
        points->p1.x += 1;
    }

    if (points->p1.y < points->p0.y) {
        points->p1.y -= 1;
    } else if (points->p1.y > points->p0.y) {
        points->p1.y += 1;
    }
}

static inline void calculate_border_normal_segment(struct BorderPoint *a, struct BorderPoint *b) {
    struct Line p = { { a->x, a->y }, { b->x, b->y } };
    four_points_adjust_p1_by_one(&p);
    u16 angle = arctan_c(p.p1.x - p.p0.x, p.p1.y - p.p0.y);

    /*
    Transform angle so that
    Right: 0
    Up: 25% of 65536
    Left: 50% of 65536
    Down: 75% of 65536
    */
    a->normal_angle = 0xc000 - angle;
}

void part_calculate_border_normals(struct Part *part) {
    // Calculate between first and last points...
    for (u16 i = 0; i < part->num_borders-1; i++) {
        struct BorderPoint *a = part->borders_data + i;
        struct BorderPoint *b = part->borders_data + i + 1;
        calculate_border_normal_segment(a, b);
    }

    // Then calculate between last and first point
    calculate_border_normal_segment(part->borders_data + part->num_borders-1, part->borders_data);
}

void tmp_3a6c_update_vars() {
    TMP_X2_3a6c = PART_3a6c->pos.x;
    TMP_Y2_3a6c = PART_3a6c->pos.y;

    TMP_X_CENTER_3a6c = PART_3a6c->pos.x + (PART_3a6c->size_something2.x>>1);
    TMP_Y_CENTER_3a6c = PART_3a6c->pos.y + (PART_3a6c->size_something2.y>>1);

    TMP_X_DELTA_3a6c = PART_3a6c->pos.x - PART_3a6c->pos_prev1.x;
    TMP_Y_DELTA_3a6c = PART_3a6c->pos.y - PART_3a6c->pos_prev1.y;

    TMP_X_LEFTMOST_3a6c = MIN(PART_3a6c->pos_prev1.x, PART_3a6c->pos.x);
    TMP_Y_TOPMOST_3a6c = MIN(PART_3a6c->pos_prev1.y, PART_3a6c->pos.y);

    TMP_X_RIGHT_3a6c = PART_3a6c->pos.x + PART_3a6c->size.x + abs(TMP_X_DELTA_3a6c);
    TMP_Y_BOTTOM_3a6c = PART_3a6c->pos.y + PART_3a6c->size.y + abs(TMP_Y_DELTA_3a6c);
}

void tmp_3a6a_update_vars() {
    TMP_X_3a6a = PART_3a6a->pos.x;
    TMP_Y_3a6a = PART_3a6a->pos.y;

    TMP_X_CENTER_3a6a = PART_3a6a->pos.x + (PART_3a6a->size_something2.x>>1);
    TMP_Y_CENTER_3a6a = PART_3a6a->pos.y + (PART_3a6a->size_something2.y>>1);

    TMP_X_RIGHT_3a6a = PART_3a6a->pos.x + PART_3a6a->size.x;
    TMP_Y_BOTTOM_3a6a = PART_3a6a->pos.y + PART_3a6a->size.y;
}

int stub_1050_00f0(u16 angle) {
    if (!PART_3a68) return 0;
    if (quadrant_from_angle(angle) != TMP_QUADRANT) return 0;

    bool flag = 0;

    u16 new_angle = angle + 0x2000;
    u16 tmp_3a90_new_angle = TMP_BOUNCE_ANGLE_3a6c + 0x2000;

    if (utos(new_angle) < 0 || utos(new_angle) > 0x4000 || utos(tmp_3a90_new_angle) < 0 || utos(tmp_3a90_new_angle) > 0x4000) {
        new_angle = angle + 0xa000;
        tmp_3a90_new_angle = TMP_BOUNCE_ANGLE_3a6c + 0xa000;

        if (!(utos(new_angle) < 0 || utos(new_angle) > 0x4000 || utos(tmp_3a90_new_angle) < 0 || utos(tmp_3a90_new_angle) > 0x4000)) {
            flag = 1;
        }
    } else {
        flag = 1;
    }

    if (flag) {
        if (angle == TMP_BOUNCE_ANGLE_3a6c) return 1;
        if (new_angle == 0x2000 || tmp_3a90_new_angle == 0x2000) return 1;
        if (utos(new_angle) < 0x2000 && utos(tmp_3a90_new_angle) < 0x2000) return 1;
        if (utos(new_angle) > 0x2000 && utos(tmp_3a90_new_angle) > 0x2000) return 1;
    }
    return 0;
}

void stub_1050_025e(struct Line *line, s16 x, byte *bounce_field_0x86) {
    if (calculate_line_intersection_helper(x, line->p0.x, line->p1.x) != 0) {
        bounce_field_0x86[0] = 1;
        bounce_field_0x86[1] = 1;
    }
    if (line->p0.x < line->p1.x) {
        if (x >= line->p0.x) {
            bounce_field_0x86[0] = 1;
        } else {
            bounce_field_0x86[1] = 1;
        }
    } else {
        if (x < line->p1.x) {
            bounce_field_0x86[0] = 1;
        } else {
            bounce_field_0x86[1] = 1;
        }
    }
}

int stub_1050_0550(bool some_bool) {
    struct BorderPoint* borders_data = PART_3a6a->borders_data;
    s16 b0x = TMP_X_3a6a + borders_data[0].x;
    s16 b0y = TMP_Y_3a6a + borders_data[0].y;
    
    s16 b1x = TMP_X_3a6a + borders_data[1].x;
    s16 b1y = TMP_Y_3a6a + borders_data[1].y;

    u16 b0angle = borders_data[0].normal_angle;

    s16 somex = b0x;
    s16 somey = b0y;

    u16 border_idx = 1;
    bool found = 0;

    while (borders_data) {
        u16 quad = quadrant_from_angle(b0angle);

        if ((u16)(TMP_MOVEMENT_ANGLE_3a6c - b0angle) != 0xC000 && utos(TMP_MOVEMENT_ANGLE_3a6c - b0angle + 0x4000) >= 0) {
            struct BorderPoint *borders_data_3a6c = PART_3a6c->borders_data;
            u16 angle_3a6c = borders_data_3a6c->normal_angle;
            borders_data_3a6c += 1;
            int border_3a6c_idx = 1;

            while (borders_data_3a6c) {
                u16 ivar5 = angle_3a6c - b0angle + 0x8000;

                if (utos(ivar5) >= 0 || ivar5 == 0x8000) {
                    u16 ivar5 = borders_data_3a6c->normal_angle - b0angle;
                    if (ivar5 == 0x8000 || utos(ivar5 + 0x8000) < 0) {
                        if (TMP_X_DELTA_3a6c != 0 || TMP_Y_DELTA_3a6c != 0) {
                            struct Line line1, line2;

                            line1.p0.x = PART_3a6c->pos_prev1.x + borders_data_3a6c->x - somex;
                            line1.p0.y = PART_3a6c->pos_prev1.y + borders_data_3a6c->y - somey;
                            line1.p1.x = line1.p0.x + TMP_X_DELTA_3a6c;
                            line1.p1.y = line1.p0.y + TMP_Y_DELTA_3a6c;
                            line2.p0.x = 0;
                            line2.p0.y = 0;
                            line2.p1.x = b1x - somex;
                            line2.p1.y = b1y - somey;

                            s16 saved_line1_p1_x = line1.p1.x;
                            s16 saved_line1_p1_y = line1.p1.y;

                            four_points_adjust_p1_by_one(&line2);

                            struct ShortVec point;
                            int intersects = calculate_line_intersection(&line1, &line2, &point);

                            if (intersects && !VEC_EQ(point, line2.p1)) {
                                if (some_bool) {
                                    return 1;
                                }
                                /* TIMWIN: 1108:0c26 */
                                static const s16 dat_0c26[4] = { 0, -1, 0, 1 };
                                /* TIMWIN: 1108:0c2e */
                                static const s16 dat_0c2e[4] = { -1, 0, 1, 0 };

                                line2.p0.x = dat_0c26[quad];
                                line2.p0.y = dat_0c2e[quad];
                                line2.p1.x += dat_0c26[quad];
                                line2.p1.y += dat_0c2e[quad];

                                struct Part *ppvar4;
                                ppvar4 = PART_3a6c;

                                if (stub_1050_00f0(b0angle) == 0) {
                                    ppvar4 = PART_3a6c;
                                    if (calculate_line_intersection(&line1, &line2, &point)) {
                                        PART_3a6c->pos.x += point.x - saved_line1_p1_x;
                                        PART_3a6c->pos.y += point.y - saved_line1_p1_y;
                                    } else {
                                        PART_3a6c->pos = PART_3a6c->pos_prev1;
                                    }
                                } else {
                                    s16 local_22 = (line2.p1.y - line2.p0.y)*line2.p0.x - (line2.p1.x - line2.p0.x)*line2.p0.y;
                                    s16 ivar5 = -(line2.p1.x - line2.p0.x);
                                    if (ivar5 == 0) {
                                        PART_3a6c->pos = PART_3a6c->pos_prev1;
                                    } else {
                                        point.y = (local_22 - (line2.p1.y - line2.p0.y)*line1.p1.x) / ivar5;
                                        PART_3a6c->pos.y += point.y - saved_line1_p1_y;
                                    }
                                }

                                part_set_size_and_pos_render(PART_3a6c);
                                // Changes:
                                // TMP_X2_3a6c, TMP_Y2_3a6c, TMP_X_CENTER_3a6c, TMP_Y_CENTER_3a6c,
                                // TMP_X_DELTA_3a6c, TMP_Y_DELTA_3a6c, TMP_X_LEFTMOST_3a6c, TMP_Y_TOPMOST_3a6c, TMP_X_RIGHT_3a6c, TMP_Y_BOTTOM_3a6c
                                tmp_3a6c_update_vars();

                                PART_3a6c->flags1 &= ~(F1_0004 | F1_0002);

                                if (PART_3a6a->type == P_EIGHTBALL) {
                                    PART_3a6c->flags1 |= F1_0004;
                                } else {
                                    if (NO_FLAGS(PART_3a6c->flags2, F2_8000) && NO_FLAGS(PART_3a6a->flags2, F2_8000) && NO_FLAGS(PART_3a6a->flags1, F1_4000)) {
                                        PART_3a6c->flags1 |= F1_0004;
                                    } else {
                                        PART_3a6c->flags1 |= F1_0002;
                                    }
                                }

                                PART_3a6c->bounce_part = PART_3a6a;
                                PART_3a6c->bounce_angle = b0angle;
                                PART_3a6c->bounce_border_index = border_idx - 1;

                                stub_1050_025e(&line2, TMP_X_CENTER_3a6c - somex, PART_3a6c->bounce_field_0x86);
                                found = 1;
                            }
                        }
                    }
                }

                border_3a6c_idx += 1;
                if (PART_3a6c->num_borders < border_3a6c_idx) {
                    borders_data_3a6c = 0;
                } else {
                    angle_3a6c = borders_data_3a6c->normal_angle;
                    if (PART_3a6c->num_borders == border_3a6c_idx) {
                        borders_data_3a6c = PART_3a6c->borders_data;
                    } else {
                        borders_data_3a6c += 1;
                    }
                }
            }
        }
        border_idx += 1;
        if (PART_3a6a->num_borders < border_idx) {
            borders_data = 0;
        } else {
            somex = b1x;
            somey = b1y;
            b0angle = borders_data[1].normal_angle;
            if (PART_3a6a->num_borders == border_idx) {
                b1x = b0x;
                b1y = b0y;
            } else {
                b1x = TMP_X_3a6a + borders_data[2].x;
                b1y = TMP_Y_3a6a + borders_data[2].y;
            }
            borders_data += 1;
        }
    }

    return found;
}

int stub_1050_08fe(bool some_bool) {
    struct BorderPoint *borders_data = PART_3a6c->borders_data;
    s16 b0x = TMP_X2_3a6c + borders_data[0].x;
    s16 b0y = TMP_Y2_3a6c + borders_data[0].y;

    s16 b1x = TMP_X2_3a6c + borders_data[1].x;
    s16 b1y = TMP_Y2_3a6c + borders_data[1].y;

    u16 b0angle = borders_data[0].normal_angle;

    s16 somex = b0x;
    s16 somey = b0y;

    u16 border_idx = 1;
    bool found = 0;

    while (borders_data) {
        u16 quad = quadrant_from_angle(b0angle + 0x8000);

        if (((u16)(TMP_MOVEMENT_ANGLE_3a6c - b0angle) != 0x4000) && utos(TMP_MOVEMENT_ANGLE_3a6c - b0angle + 0xC000) >= 0) {
            struct BorderPoint *borders_data_3a6a = PART_3a6a->borders_data;
            u16 angle_3a6a = borders_data_3a6a->normal_angle;
            borders_data_3a6a += 1;
            u16 border_3a6a_idx = 1;

            while (borders_data_3a6a) {
                u16 ivar5 = angle_3a6a - b0angle + 0x8000;
                if (utos(ivar5) >= 0 || ivar5 == 0x8000) {
                    u16 ivar5 = borders_data_3a6a->normal_angle - b0angle;
                    if (ivar5 == 0x8000 || utos(ivar5 + 0x8000) < 0) {
                        if (TMP_X_DELTA_3a6c != 0 || TMP_Y_DELTA_3a6c != 0) {
                            struct Line line1, line2;

                            line1.p1.x = PART_3a6a->pos.x + borders_data_3a6a->x - somex;
                            line1.p1.y = PART_3a6a->pos.y + borders_data_3a6a->y - somey;
                            line1.p0.x = line1.p1.x + TMP_X_DELTA_3a6c;
                            line1.p0.y = line1.p1.y + TMP_Y_DELTA_3a6c;
                            line2.p0.x = 0;
                            line2.p0.y = 0;
                            line2.p1.x = b1x - somex;
                            line2.p1.y = b1y - somey;

                            s16 saved_line1_p1_x = line1.p1.x;
                            s16 saved_line1_p1_y = line1.p1.y;

                            four_points_adjust_p1_by_one(&line2);

                            struct ShortVec point;
                            int intersects = calculate_line_intersection(&line1, &line2, &point);

                            if (intersects && !VEC_EQ(point, line2.p1)) {
                                if (some_bool) {
                                    return 1;
                                }
                                /* TIMWIN: 1108:0c26 */
                                static const s16 dat_0c26[4] = { 0, -1, 0, 1 };
                                /* TIMWIN: 1108:0c2e */
                                static const s16 dat_0c2e[4] = { -1, 0, 1, 0 };

                                line2.p0.x = -dat_0c26[quad];
                                line2.p0.y = -dat_0c2e[quad];
                                line2.p1.x += -dat_0c26[quad];
                                line2.p1.y += -dat_0c2e[quad];

                                struct Part *ppvar4;
                                ppvar4 = PART_3a6c;

                                if (stub_1050_00f0(b0angle + 0x8000) == 0) {
                                    ppvar4 = PART_3a6c;
                                    if (calculate_line_intersection(&line1, &line2, &point)) {
                                        PART_3a6c->pos.x -= point.x - saved_line1_p1_x;
                                        PART_3a6c->pos.y -= point.y - saved_line1_p1_y;
                                    } else {
                                        PART_3a6c->pos = PART_3a6c->pos_prev1;
                                    }
                                } else {
                                    s16 local_22 = (line2.p1.y - line2.p0.y)*line2.p0.x - (line2.p1.x - line2.p0.x)*line2.p0.y;
                                    s16 ivar5 = -(line2.p1.x - line2.p0.x);
                                    if (ivar5 == 0) {
                                        PART_3a6c->pos = PART_3a6c->pos_prev1;
                                    } else {
                                        point.y = (local_22 - (line2.p1.y - line2.p0.y)*line1.p1.x) / ivar5;
                                        PART_3a6c->pos.y -= point.y - saved_line1_p1_y;
                                    }
                                }

                                s16 local_1e = TMP_X_CENTER_3a6c - somex;

                                part_set_size_and_pos_render(PART_3a6c);
                                // Changes:
                                // TMP_X2_3a6c, TMP_Y2_3a6c, TMP_X_CENTER_3a6c, TMP_Y_CENTER_3a6c,
                                // TMP_X_DELTA_3a6c, TMP_Y_DELTA_3a6c, TMP_X_LEFTMOST_3a6c, TMP_Y_TOPMOST_3a6c, TMP_X_RIGHT_3a6c, TMP_Y_BOTTOM_3a6c
                                tmp_3a6c_update_vars();

                                PART_3a6c->flags1 &= ~(F1_0004 | F1_0002);

                                if (PART_3a6a->type == P_EIGHTBALL) {
                                    PART_3a6c->flags1 |= F1_0004;
                                } else {
                                    if (NO_FLAGS(PART_3a6c->flags2, F2_8000) && NO_FLAGS(PART_3a6a->flags2, F2_8000) && NO_FLAGS(PART_3a6a->flags1, F1_4000)) {
                                        PART_3a6c->flags1 |= F1_0004;
                                    } else {
                                        PART_3a6c->flags1 |= F1_0002;
                                    }
                                }

                                PART_3a6c->bounce_part = PART_3a6a;
                                PART_3a6c->bounce_angle = b0angle + 0x8000;

                                if (b1x < somex) {
                                    if (point.x < local_1e) {
                                        PART_3a6c->bounce_field_0x86[0] = 1;
                                    } else {
                                        PART_3a6c->bounce_field_0x86[1] = 1;
                                    }
                                } else {
                                    if (point.x < local_1e) {
                                        PART_3a6c->bounce_field_0x86[1] = 1;
                                    } else {
                                        PART_3a6c->bounce_field_0x86[0] = 1;
                                    }
                                }

                                PART_3a6c->bounce_border_index = border_3a6a_idx - 1;
                                found = 1;
                            }
                        }
                    }
                }

                border_3a6a_idx += 1;
                if (PART_3a6a->num_borders < border_3a6a_idx) {
                    borders_data_3a6a = 0;
                } else {
                    angle_3a6a = borders_data_3a6a->normal_angle;
                    if (PART_3a6a->num_borders == border_3a6a_idx) {
                        borders_data_3a6a = PART_3a6a->borders_data;
                    } else {
                        borders_data_3a6a += 1;
                    }
                }
            }
        }
        border_idx += 1;
        if (PART_3a6c->num_borders < border_idx) {
            borders_data = 0;
        } else {
            somex = b1x;
            somey = b1y;
            b0angle = borders_data[1].normal_angle;
            if (PART_3a6c->num_borders == border_idx) {
                b1x = b0x;
                b1y = b0y;
            } else {
                b1x = TMP_X2_3a6c + borders_data[2].x;
                b1y = TMP_Y2_3a6c + borders_data[2].y;
            }
            borders_data += 1;
        }
    }

    return found;
}

bool should_parts_skip_collision(enum PartType a, enum PartType b) {
    // Checks if the two part types are a set of any two specific parts, regardless of order.

    #define CHK(x, y) ((a == x && b == y) || (b == x && a == y))

    if (CHK(P_POKEY_THE_CAT, P_MORT_THE_MOUSE)) return 1;
    if (CHK(P_MORT_THE_MOUSE, P_CHEESE)) return 1;
    if (CHK(P_MEL_SCHLEMMING, P_MELS_HOUSE)) return 1;
    if (CHK(P_MEL_SCHLEMMING, P_MEL_SCHLEMMING)) return 1;

    #undef CHK

    return 0;
}

int stub_1050_02db(struct Part *part) {
    PART_3a6c = part;
    if (!part->borders_data) return 0;

    PART_3a68 = part->bounce_part;
    if (part->bounce_part) {
        TMP_BOUNCE_ANGLE_3a6c = part->bounce_angle;
        TMP_QUADRANT = quadrant_from_angle(part->bounce_angle);
    }

    part->bounce_field_0x86[0] = 0;
    part->bounce_field_0x86[1] = 0;

    TMP_MOVEMENT_ANGLE_3a6c = part_get_movement_delta_angle(part);

    // Changes:
    // TMP_X2_3a6c, TMP_Y2_3a6c, TMP_X_CENTER_3a6c, TMP_Y_CENTER_3a6c,
    // TMP_X_DELTA_3a6c, TMP_Y_DELTA_3a6c, TMP_X_LEFTMOST_3a6c, TMP_Y_TOPMOST_3a6c, TMP_X_RIGHT_3a6c, TMP_Y_BOTTOM_3a6c
    tmp_3a6c_update_vars();
    
    bool has_found_angle = 0;

    if (part->bounce_part && !bucket_contains(part, part->bounce_part)) {
        PART_3a6a = PART_3a68;
        if (PART_3a68->borders_data && NO_FLAGS(PART_3a68->flags2, F2_DISAPPEARED)) {
            // Changes: TMP_X_3a6a, TMP_Y_3a6a, TMP_X_CENTER_3a6a, TMP_Y_CENTER_3a6a, TMP_X_RIGHT_3a6a, TMP_Y_BOTTOM_3a6a
            tmp_3a6a_update_vars();

            if (TMP_X_3a6a < TMP_X_RIGHT_3a6c && TMP_X_LEFTMOST_3a6c < TMP_X_RIGHT_3a6a
                && TMP_Y_3a6a < TMP_Y_BOTTOM_3a6c && TMP_Y_TOPMOST_3a6c < TMP_Y_BOTTOM_3a6a) {
                int result = stub_1050_0550(0);
                if (result != 0) {
                    has_found_angle = 1;
                    TMP_MOVEMENT_ANGLE_3a6c = part_get_movement_delta_angle(PART_3a6c);
                }
            }
            // unsure about side-effects from stub_1050_0550
            // which is why i haven't merged the below if statement with the above one
            if (TMP_X_3a6a < TMP_X_RIGHT_3a6c && TMP_X_LEFTMOST_3a6c < TMP_X_RIGHT_3a6a
                && TMP_Y_3a6a < TMP_Y_BOTTOM_3a6c && TMP_Y_TOPMOST_3a6c < TMP_Y_BOTTOM_3a6a) {
                int result = stub_1050_08fe(0);
                if (result != 0) {
                    has_found_angle = 1;
                    TMP_MOVEMENT_ANGLE_3a6c = part_get_movement_delta_angle(PART_3a6c);
                }
            }
        }
    }

    // Wasn't sure if PART_3a6a got mutated, so I decided not to use EACH_STATIC_THEN_MOVING_PART macro
    PART_3a6a = get_first_part(CHOOSE_STATIC_OR_ELSE_MOVING_PART);
    while (PART_3a6a) {
        if (!bucket_contains(PART_3a6c, PART_3a6a)) {
            if (PART_3a6c != PART_3a6a && PART_3a68 != PART_3a6a) {
                if (PART_3a6a->borders_data) {
                    if (NO_FLAGS(PART_3a6a->flags2, F2_DISAPPEARED)) {
                        if (!should_parts_skip_collision(PART_3a6c->type, PART_3a6a->type)) {
                            // Changes: TMP_X_3a6a, TMP_Y_3a6a, TMP_X_CENTER_3a6a, TMP_Y_CENTER_3a6a, TMP_X_RIGHT_3a6a, TMP_Y_BOTTOM_3a6a
                            tmp_3a6a_update_vars();

                            if (TMP_X_3a6a < TMP_X_RIGHT_3a6c && TMP_X_LEFTMOST_3a6c < TMP_X_RIGHT_3a6a
                                && TMP_Y_3a6a < TMP_Y_BOTTOM_3a6c && TMP_Y_TOPMOST_3a6c < TMP_Y_BOTTOM_3a6a) {
                                int result = stub_1050_0550(0);
                                if (result != 0) {
                                    has_found_angle = 1;
                                    TMP_MOVEMENT_ANGLE_3a6c = part_get_movement_delta_angle(PART_3a6c);
                                }
                            }

                            // The <= is intentional.
                            if (TMP_X_3a6a <= TMP_X_RIGHT_3a6c && TMP_X_LEFTMOST_3a6c <= TMP_X_RIGHT_3a6a
                                && TMP_Y_3a6a <= TMP_Y_BOTTOM_3a6c && TMP_Y_TOPMOST_3a6c <= TMP_Y_BOTTOM_3a6a) {
                                int result = stub_1050_08fe(0);
                                if (result != 0) {
                                    has_found_angle = 1;
                                    TMP_MOVEMENT_ANGLE_3a6c = part_get_movement_delta_angle(PART_3a6c);
                                }
                            }
                        }
                    }
                }
            }
        }

        PART_3a6a = next_part_or_fallback(PART_3a6a, CHOOSE_MOVING_PART);
    }
    PART_3a6a = 0;

    if (has_found_angle == 0) {
        part->bounce_part = 0;
    } else {
        if (stub_1050_00f0(part->bounce_angle) != 0) {
            PART_3a6c->flags1 |= F1_0001;
        }
    }
    return has_found_angle;
}

int main(void) {
    int mx,my,px,py,mw,mh,tx,ty,tw,th,prior,angle,mc,tc,mdw,mdh,tdw,tdh;
    while(scanf("%d %d %d %d %d %d %d %d %d %d %d %d %d %d %d %d %d %d",&mx,&my,&px,&py,
            &mw,&mh,&tx,&ty,&tw,&th,&prior,&angle,&mc,&tc,&mdw,&mdh,&tdw,&tdh)==18) {
        struct BorderPoint mb[32],tb[32];struct Part m={0},t={0};
        /* A negative target count supplies the full normal buffer, then exposes one edge
           exactly as switch reset 1070:008c does. The sweep routines stay unchanged. */
        int open_target = tc < 0;
        if(open_target)tc=-tc;
        if(mc<3||mc>32||tc<3||tc>32)return 2;
        for(int i=0;i<mc;i++){int x,y;scanf("%d %d",&x,&y);mb[i].x=x;mb[i].y=y;}
        for(int i=0;i<tc;i++){int x,y;scanf("%d %d",&x,&y);tb[i].x=x;tb[i].y=y;}
        m.type=0;t.type=1;t.flags1=F1_4000;
        m.pos=(struct ShortVec){mx,my};m.pos_prev1=(struct ShortVec){px,py};
        m.size=(struct ShortVec){mw,mh};m.size_something2=(struct ShortVec){mdw,mdh};
        t.pos=t.pos_prev1=(struct ShortVec){tx,ty};t.size=(struct ShortVec){tw,th};t.size_something2=(struct ShortVec){tdw,tdh};
        m.borders_data=mb;m.num_borders=mc;t.borders_data=tb;t.num_borders=tc;
        part_calculate_border_normals(&m);part_calculate_border_normals(&t);
        if(open_target)t.num_borders=1;
        root=&t;t.next=&m;if(prior){m.bounce_part=&t;m.bounce_angle=angle;}
        stub_1050_02db(&m);
        printf("%d %d %d %d %d %d %d\n",m.pos.x,m.pos.y,m.bounce_part?(int)m.bounce_angle:-1,
            !!(m.flags1&F1_0001),!!m.bounce_field_0x86[0],!!m.bounce_field_0x86[1],m.bounce_part?(int)m.bounce_border_index:-1);
    }
}
