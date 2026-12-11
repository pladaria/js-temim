import { Appearance, PartType as T } from '../parts.mjs';
import {
    originalGoals,
    popOriginalBalloons,
    breakBowls,
    fireCannons,
    launchRockets,
    putBaseballsInBucket,
} from './original.mjs';

// The 73 additional Windows puzzles use their own goal routines, including new part-specific flags.
export const extraGoals = new Map();
const define = (ids, rule) => ids.forEach((id) => extraGoals.set(id, rule));
const alias = (ids, id) => define(ids, originalGoals.get(id));
const between = (value, low, high) => low < value && value < high;
const inBox = (b, left, right, top, bottom) =>
    between(b.x, left, right) && between(b.y, top, bottom);
const inclusiveBox = (b, left, right, top, bottom) =>
    b.x >= left && b.x <= right && b.y >= top && b.y <= bottom;
const property = (flag) => (b) => !!(b.part.properties & flag);
const rescued = property(0x80);
const carried = property(0x10);
const eaten = property(0x200);
const punched = property(0x400);
const vacuumed = property(0x100);

export const rescueMels = (c) => c.hold(c.moving(T.MEL_SCHLEMMING).every(rescued), 9);
define([88], (c) => c.hold(c.moving(T.MEL_SCHLEMMING).some(rescued), 9));
define([89, 141], (c) => c.fixed(T.ERNIE_THE_ALLIGATOR).every(rescued));
define([90, 98], popOriginalBalloons);
define([91], (c) => c.moving(T.TENNIS_BALL).every((b) => carried(b) && b.x <= 76));
alias([92], 29);
define([93], (c) => c.moving(T.POKEY_THE_CAT).every(punched));
define([94], (c) => c.moving(T.MORT_THE_MOUSE).every(eaten));
define([95, 102, 120, 144, 146, 149, 154, 160], rescueMels);
define([96], (c) => c.moving(T.CANNONBALL).some((b) => b.y > 368));
define([97], (c) =>
    c.tick > 120 &&
    c
        .moving(T.MORT_THE_MOUSE)
        .every((b) => b.x !== b.previousX && b.y !== b.previousY && b.y <= 358));
define([99], (c) => {
    const shots = c.moving(T.CANNONBALL);
    return shots.length > 0 && shots.every((b) => b.y <= -8);
});
define([100, 108, 139], breakBowls);
define([101], (c) => {
    const walls = c.fixed(T.BRICK_WALL);
    const originalLength = walls.reduce(
        (sum, b) => sum + Math.max(b.part.designWidth, b.part.designHeight),
        0,
    );
    const remaining = walls
        .filter((b) => !(b.part.appearance & Appearance.HIDDEN) && b.part.width && b.part.height)
        .reduce((sum, b) => sum + Math.max(b.part.width, b.part.height), 0);
    return remaining !== 0 && Math.trunc(originalLength / remaining) > 2;
});
define([103], (c) =>
    c.moving(T.MORT_THE_MOUSE).filter((b) => inBox(b, 29, 103, 215, 291)).length > 5);
define([104], (c) => c.moving(T.CANNONBALL).length > 0 && c.moving(T.CANNONBALL).every(carried));
define([105], (c) =>
    c.hold(
        c.fixed(T.MOUSE_MOTOR).every((b) => b.part.secondaryState !== 0) &&
            c.fixed(T.BOB_THE_FISH).every((b) => b.part.state <= 10),
        5,
    ));
define([106], (c) => c.moving(T.BUCKET).some((b) => b.initialY < b.y - 32));
define([107], (c) => c.moving(T.CAGE).every((b) => b.initialY > b.y + 16));
alias([110], 57);
define([109], (c) => c.fixed(T.WINDMILL).every((b) => b.part.state === 3));
define([111], (c) =>
    c.all(T.ROCKET).every((b) => b.y <= -48) && c.all(T.BOB_THE_FISH).every(punched));
define([112], (c) =>
    c.hold(
        c.moving(T.EIGHT_BALL).every((b) => inclusiveBox(b, 6, 82, 20, 68)),
        91,
    ));
define([113], (c) => {
    if (
        c
            .all(T.BOWLING_BALL)
            .some((b) => b.part.flags & 2 && b.contact?.target.part.type === T.KELLY_THE_MONKEY)
    )
        c.memories.set('bowling-ball-hit-monkey', true);
    return (
        c.memories.has('bowling-ball-hit-monkey') &&
        c.all(T.KELLY_THE_MONKEY).every((b) => b.part.state >= 5)
    );
});
define([114], (c) => c.moving(T.TENNIS_BALL).every(vacuumed));
define([115], (c) => c.moving(T.BASEBALL).some((b) => b.x < -8 || b.x > 560 || b.y > 357));
define([116], (c) => c.moving(T.BASKETBALL).some((b) => between(b.x, 421, 463) && b.y === 88));
define([117], (c) =>
    c.hold(
        c.fixed(T.GEAR).every((b) => b.part.state !== b.previousState) &&
            c.fixed(T.FLASHLIGHT).every((b) => b.part.state !== 0),
        13,
        false,
    ));
define([118], (c) => c.moving(T.BASKETBALL).every(carried));
define([119], (c) =>
    c
        .moving(T.BALLOON)
        .filter((b) => !(b.part.appearance & Appearance.HIDDEN))
        .every((b) => b.y <= 176));
define([121, 124, 128, 131, 132, 143, 148, 157, 158, 159], launchRockets);
alias([122], 4);
alias([123], 19);
define([125], (c) => c.moving(T.MORT_THE_MOUSE).some((b) => between(b.x, 403, 421) && b.y > 313));
define([126, 130], fireCannons);
define([127], (c) => c.moving(T.MORT_THE_MOUSE).every(vacuumed));
define([129], (c) => c.moving(T.BALLOON).every((b) => b.part.state === 0 && b.y <= 0));
define([133], (c) => c.moving(T.BASKETBALL).some((b) => inBox(b, 469, 493, 211, 227)));
define([134], (c) => c.moving(T.BOWLING_BALL).some((b) => between(b.x, 453, 507) && b.y === 296));
define([135], putBaseballsInBucket);
define([136], (c) =>
    c
        .fixed(T.BRICK_WALL)
        .every((b) => b.part.appearance & Appearance.HIDDEN || !b.part.width || !b.part.height));
define([137], (c) =>
    c.hold(
        c.moving(T.SUPER_BALL).every((b) => inclusiveBox(b, 6, 192, 50, 166)),
        91,
    ));
define([138], (c) => {
    const firstBumper = c.fixed(T.PINBALL_BUMPER)[0];
    for (const b of c.moving(T.CANNONBALL)) {
        if (!(b.part.flags & 2) || b.contact?.target.part.type !== T.PINBALL_BUMPER) continue;
        c.memories.set(
            b.contact.target === firstBumper ? 'first-bumper-hit' : 'other-bumper-hit',
            true,
        );
    }
    return c.hold(c.memories.has('first-bumper-hit') && c.memories.has('other-bumper-hit'), 5);
});
define([140], (c) =>
    [24, 120, 200, 232, 312].every((bottom) =>
        c
            .moving(T.BOWLING_BALL, T.BASKETBALL, T.BASEBALL, T.CANNONBALL, T.TENNIS_BALL)
            .some((b) => b.y + b.part.height === bottom),
    ));
define([142], (c) =>
    c.tick >= 0 &&
    c
        .moving(T.BALLOON)
        .every(
            (b) =>
                b.part.state === 0 &&
                ((b.x === b.previousX && b.y === b.previousY) || b.y <= -24 || b.y >= 358),
        ));
define([145], (c) =>
    c
        .moving(T.BALLOON)
        .filter((b) => b.part.state === 0)
        .every((b) => !between(b.x, 0, 560) && b.y <= -44));
define([147], (c) =>
    c
        .fixed(T.WOOD_WALL)
        .every(
            (b) =>
                b.x <= 455 ||
                b.part.appearance & Appearance.HIDDEN ||
                !b.part.width ||
                !b.part.height,
        ));
define([150], (c) => c.moving(T.TEAPOT).every((b) => b.part.state >= 6));
define([151], (c) => c.moving(T.BASKETBALL).some((b) => inBox(b, 85, 187, 305, 317)));
define([152], (c) => c.moving(T.BALLOON).some((b) => inBox(b, 439, 493, 241, 289)));
define([153], (c) => c.moving(T.BASKETBALL).some((b) => !inclusiveBox(b, -32, 558, -32, 358)));
define([155], (c) => c.moving(T.MORT_THE_MOUSE).every((b) => inclusiveBox(b, 10, 140, 246, 320)));
define([156], (c) => c.fixed(T.MEL_S_HOUSE).every((b) => b.part.state >= 6));
