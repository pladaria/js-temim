import { Appearance, PartType as T } from '../parts.mjs';

// Original Windows goal entry points are indexed in disasm/goals/index.json.
// Bounds retain strict/inclusive edges from the individual puzzle routines.
export const originalGoals = new Map();
const define = (ids, rule) => ids.forEach((id) => originalGoals.set(id, rule));
const hidden = (body) => !!(body.part.appearance & Appearance.HIDDEN);
const original = (body) => !!(body.part.flags & 0x8000);
const between = (value, low, high) => low < value && value < high;
const inBox = (body, left, right, top, bottom) =>
    body && between(body.x, left, right) && between(body.y, top, bottom);

export const popOriginalBalloons = (c) => c.moving(T.BALLOON).filter(original).every(hidden);
export const breakBowls = (c) => c.fixed(T.BOB_THE_FISH).every((b) => b.part.state >= 11);
export const fireCannons = (c) => c.fixed(T.CANNON).every((b) => b.part.state === 11);
export const lightCandles = (c) => c.moving(T.CANDLE).every((b) => b.part.state !== 0);
export const detonateEverything = (c) => c.all(T.DYNAMITE, T.EXPLOSION).every(hidden);
export const launchJacks = (c) => c.fixed(T.JACK_IN_THE_BOX).every((b) => b.part.state === 18);
export const fireGuns = (c) =>
    c.fixed(T.GUN).every((b) => b.part.state >= 6) && !c.inventory(T.GUN).length;
export const moveBucketTo280 = (c) => c.moving(T.BUCKET).some((b) => b.y === 280);
export const mouseBelowWindow = (c) => c.moving(T.MORT_THE_MOUSE).some((b) => b.y > 368);

define([1], (c) => inBox(c.moving(T.BASKETBALL)[0], 424, 474, 136, 152));
// 10a8:4645 copies current coordinates to previous-1 before goal dispatch.
// Thus the additional previous-1 equality in 1098:0302 is already guaranteed here.
define([2], (c) => c.moving(T.BOWLING_BALL).every((b) => b.y === 264));
define([3, 8, 27, 30, 33, 45, 50, 62], popOriginalBalloons);
define([4], (c) => c.moving(T.BOWLING_BALL).some((b) => b.y > 368));
define([5], (c) => c.moving(T.BASEBALL).some((b) => between(b.x, 23, 244) && b.y === 249));
define([6, 58], (c) =>
    c.hold(
        c.fixed(T.MOUSE_MOTOR).every((b) => b.part.secondaryState !== 0),
        5,
    ));
define([7, 51, 65], breakBowls);
define([9], (c) => c.moving(T.BUCKET).every((b) => b.y === 248));
define([10, 32], fireGuns);
define([11], (c) => {
    const fans = c.fixed(T.FAN);
    return fans.length === 3 && fans.every((b) => b.part.secondaryState !== 0);
});
define([12], (c) => c.moving(T.TENNIS_BALL).some((b) => b.x > 339 && b.y === 313));
define([13], (c) =>
    c.hold(
        c.fixed(T.GEAR).every((b) => b.part.state !== b.previousState),
        13,
        false,
    ));
define([14, 15, 64, 73], fireCannons);
define([16, 56, 83], lightCandles);
define([17], (c) =>
    c.all(T.DYNAMITE_PLUNGER).every((b) => b.part.state === 2) && detonateEverything(c));
define([18], (c) => c.moving(T.MORT_THE_MOUSE).some((b) => b.x > 408 && b.y === 269));
define([19, 48], (c) => {
    const running = c.fixed(T.KELLY_THE_MONKEY).every((b) => between(b.part.state, 0, 5));
    const result = c.hold(running, 13, false);
    return result || (!running && c.successTicks !== 0);
});
define([20], (c) => c.moving()[0]?.x > 480 && c.moving()[0].y === 200);
define([21], (c) => c.moving(T.POKEY_THE_CAT)[0]?.y > 300);
define([22], (c) => c.moving(T.BALLOON).filter((b) => b.part.state === 0).length < 2);
define([23], (c) =>
    c.moving(T.BASEBALL).every((b) => b.x >= 488 && b.x <= 528 && b.y >= 272) &&
    c.moving(T.TENNIS_BALL).every((b) => b.x <= 487 && b.y >= 272));
define([24], (c) =>
    c.tick >= 20 &&
    c
        .moving(T.BALLOON)
        .every((b) => b.part.state === 0 && b.x === b.previousX && b.y === b.previousY));
define([25], (c) =>
    c
        .moving(T.BALLOON)
        .filter((b) => original(b) && b.initialX > 300)
        .every(hidden));
define([26], (c) =>
    c.moving(T.BOWLING_BALL).some((b) => b.initialY > 100 && b.y - b.initialY === 64));
define([28], (c) =>
    [57, 153, 249, 105, 201, 297].every((y) => c.moving(T.BASEBALL).some((b) => b.y === y)));
define([29], (c) => c.moving(T.BASEBALL).every((b) => b.y >= 368));
define([31], (c) => c.moving(T.BASKETBALL).every((b) => b.x >= 342 && b.x <= 442 && b.y >= 218));
define([34], launchJacks);
define([35], (c) => c.moving(T.BOWLING_BALL).some((b) => inBox(b, 469, 509, 197, 209)));
define([36], (c) => {
    if (c.all(T.POKEY_THE_CAT).some((b) => b.part.state !== 0)) c.failed = true;
    return (
        !c.failed &&
        c.all(T.GUN).every((b) => b.part.state >= 6) &&
        c.all(T.BOB_THE_FISH).every((b) => b.part.state <= 10) &&
        c.all(T.BULLET).every(hidden)
    );
});
define([37], (c) => c.moving(T.MORT_THE_MOUSE).some((b) => between(b.x, 31, 121) && b.y > 288));
define([38], (c) => c.moving(T.BOWLING_BALL).some((b) => inBox(b, 327, 361, 213, 233)));
define([39], (c) =>
    c.moving(T.CAGE).every((b) => b.y === 248) &&
    c.moving(T.POKEY_THE_CAT).every((b) => b.x === 425) &&
    c.moving(T.CANNONBALL).length > 0 &&
    c.moving(T.CANNONBALL).every((b) => !!(b.part.properties & 0x10)));
define([40], (c) => c.moving(T.BASKETBALL).every((b) => b.x >= 246 && b.x <= 332 && b.y === 232));
define([41], (c) => c.moving(T.POKEY_THE_CAT).some((b) => b.x > 441 && b.y === 287));
define([42, 75], detonateEverything);
define([43], moveBucketTo280);
define([44], (c) => c.moving(T.TENNIS_BALL).some((b) => b.x > 279 && b.y > 90));
define([46], (c) =>
    c.all(T.BOB_THE_FISH).every((b) => b.part.state <= 10) &&
    c.all(T.CANNONBALL).every((b) => b.y >= 368));
define([47], (c) =>
    c.moving(T.BUCKET).some((b) => b.y === 280 && b.x < 117) &&
    c.moving(T.BUCKET).some((b) => b.y === 280 && b.x > 407));
define([49], (c) =>
    c.moving(T.BASEBALL).every((b) => b.x <= 74 && b.y >= 292) &&
    c.moving(T.TENNIS_BALL).every((b) => b.x >= 454 && b.y >= 292));
define([52], (c) => c.moving(T.CAGE).some((b) => b.y === 264));
export const launchRockets = (c) => c.moving(T.ROCKET).every((b) => b.y <= -48);
define([53, 54, 63, 67, 87], launchRockets);
define([55], (c) => c.fixed(T.BOXING_GLOVE).every((b) => b.part.state === 9));
define([57, 74], (c) => c.moving(T.MORT_THE_MOUSE).every((b) => b.y >= 368));
define([59], (c) =>
    c.moving(T.CANNONBALL).some((b) => !!(b.part.properties & 0x10)) &&
    c.moving(T.BUCKET).every((b) => b.x >= 208 && b.x <= 238 && b.y === 296));
define([60], (c) => c.moving(T.POKEY_THE_CAT).every((b) => b.y >= 200));
define([61], (c) => c.moving(T.CAGE).some((b) => b.y === 248));
define([66], (c) => c.moving(T.BASEBALL).some((b) => b.initialX === 537 && b.y > 63));
define([68], (c) => {
    const cage = c.moving(T.CAGE).at(-1);
    const mouse = c.moving(T.MORT_THE_MOUSE).at(-1);
    return (
        cage &&
        mouse &&
        c.moving(T.CAGE).every((b) => b.y === 264) &&
        between(mouse.x, cage.x, cage.x + 50)
    );
});
define([69], (c) => c.fixed(T.LIGHT_BULB).every((b) => ![0, 2].includes(b.part.state)));
define([70], (c) =>
    c.runtime.world.ticks >= 308 && c.fixed(T.BOB_THE_FISH).every((b) => b.part.state <= 10));
define([71], (c) => c.moving(T.BASEBALL).every((b) => b.x >= 360 && b.x <= 378 && b.y >= 193));
export const putBaseballsInBucket = (c) =>
    c.moving(T.BASEBALL).every((b) => !!(b.part.properties & 0x10));
define([72], putBaseballsInBucket);
define([76], (c) =>
    c.tick >= 130 &&
    c
        .moving(T.BALLOON)
        .filter(original)
        .every((b) => b.part.state === 0));
define([77], (c) =>
    c.moving(T.CANNONBALL).length > 0 &&
    c
        .moving(T.BASKETBALL, T.BOWLING_BALL, T.CANNONBALL)
        .every((b) => b.x >= 24 && b.x <= 148 && b.y >= 256));
define([78], (c) => {
    let success = true;
    for (const body of c.all()) {
        switch (body.part.type) {
            case T.POKEY_THE_CAT:
                if (body.x <= body.initialX || body.part.state !== 0) success = false;
                break;
            case T.BOB_THE_FISH:
                if (body.part.state > 10) success = false;
                break;
            case T.CAGE:
                if (body.initialY <= body.y + 8) success = false;
                break;
            case T.MOUSE_MOTOR:
                if (original(body)) {
                    if (body.part.secondaryState) c.memories.set(body.part.id, true);
                    else if (!c.memories.has(body.part.id)) success = false;
                }
                break;
        }
    }
    return success;
});
define([79], (c) => {
    const basketball = c.all(T.BASKETBALL).at(-1);
    const bowlingBall = c.all(T.BOWLING_BALL).at(-1);
    return (
        basketball &&
        bowlingBall &&
        between(basketball.x, 328, 408) &&
        basketball.y > 284 &&
        between(bowlingBall.x, 456, 538) &&
        bowlingBall.y > 284
    );
});
define([80], (c) => c.moving(T.BASKETBALL).some((b) => inBox(b, 423, 442, 103, 122)));
define([81], (c) => {
    const shots = c.moving(T.CANNONBALL);
    const shot = shots.at(-1);
    const bucket = c.moving(T.BUCKET).at(-1);
    if (!shot) return false;
    if (shots.every((b) => !!(b.part.properties & 0x10))) return true;
    if (!bucket) return false;
    // These are previous-1 positions after 10a8:4645, hence the current coordinates.
    const center = shot.x + (shot.part.width >> 1);
    const bottom = shot.y + shot.part.height;
    return (
        bucket.x < center + 5 &&
        center - 5 < bucket.x + bucket.part.width &&
        bucket.y + 22 < bottom &&
        bottom < bucket.y + bucket.part.height
    );
});
define([82], (c) => c.moving(T.BASKETBALL).some((b) => between(b.x, 7, 41) && b.y === 40));
define([84], (c) => {
    const shots = c.moving(T.CANNONBALL);
    return (
        shots.length === 2 &&
        shots.every((b) => !!(b.part.properties & 0x10)) &&
        c.moving(T.BUCKET).every((b) => b.y >= 5000)
    );
});
define([85], (c) => c.moving(T.CAGE).some((b) => between(b.x, 437, 449) && b.y === 264));
define([86], (c) => c.moving(T.MORT_THE_MOUSE).some((b) => between(b.x, 410, 461) && b.y === 301));
