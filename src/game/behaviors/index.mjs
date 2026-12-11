import { scissors } from './scissors.mjs';
import { title, credits } from './titles.mjs';
import { jackInTheBox, boxingGlove, plunger } from './pushers.mjs';
import { teeter } from './teeter.mjs';
import { cage, bucket, resistPull } from './containers.mjs';
import { cannon, gun } from './projectiles.mjs';
import { candle, dynamite, explosion, rocket } from './fire.mjs';
import { lightBulb, flashlight, solarPanels, magnifyingGlass } from './light.mjs';
import { cat, mouse, monkey, alligator, mel, melHouse } from './animals.mjs';
import { fan, bellows, teapot, vacuum } from './air.mjs';
import { PartType } from '../parts.mjs';
import {
    gear,
    mouseMotor,
    electricMotor,
    windmill,
    generator,
    lightSwitch,
} from './mechanisms.mjs';
import { balloon, bullet, bumper, conveyor, fish, nail, trampoline } from './kinetic.mjs';

// Each entry is reviewed against its callback table in TEMIM 1.02 segment 31.
// A missing entry is deliberately not treated as an inert piece.
const inert = Object.freeze({});
export const BEHAVIORS = new Map([
    ...[
        PartType.BOWLING_BALL,
        PartType.BASKETBALL,
        PartType.BASEBALL,
        PartType.CANNONBALL,
        PartType.TENNIS_BALL,
        PartType.SUPER_BALL,
        PartType.EIGHT_BALL,
        PartType.BRICK_WALL,
        PartType.WOOD_WALL,
        PartType.DIRT_WALL,
        PartType.INCLINE,
        PartType.STRAIGHT_PIPE,
        PartType.CURVED_PIPE,
        PartType.CHEESE,
        PartType.JACK_O_LANTERN,
        PartType.PULLEY,
        PartType.ROPE,
        PartType.CHRISTMAS_TREE,
        PartType.LUCKY_CLOVER,
        PartType.SEVERED_ROPE,
        PartType.BELT,
    ].map((type) => [type, inert]),
    [PartType.LIGHT_BULB, lightBulb],
    [PartType.FLASHLIGHT, flashlight],
    [PartType.SOLAR_PANELS, solarPanels],
    [PartType.MAGNIFYING_GLASS, magnifyingGlass],
    [PartType.TEAPOT, teapot],
    [PartType.VACUUM_CLEANER, vacuum],
    [PartType.SCISSORS, scissors],
    [PartType.TITLE_THE_EVEN_MORE, title],
    [PartType.TITLE_INCREDIBLE_MACHINE, inert],
    [PartType.CREDITS, credits],
    [PartType.ERNIE_THE_ALLIGATOR, alligator],
    [PartType.MEL_SCHLEMMING, mel],
    [PartType.MEL_S_HOUSE, melHouse],
    [PartType.JACK_IN_THE_BOX, jackInTheBox],
    [PartType.BOXING_GLOVE, boxingGlove],
    [PartType.DYNAMITE_PLUNGER, plunger],
    [PartType.KELLY_THE_MONKEY, monkey],
    [PartType.TEETER_TOTTER, teeter],
    [PartType.CAGE, cage],
    [PartType.BUCKET, bucket],
    [PartType.HEART_BALLOON, { pull: resistPull }],
    [
        PartType.EYE_HOOK,
        {
            reset(_runtime, body) {
                body.part.ropes[0].position = [7, body.part.appearance & 32 ? 14 : 1];
            },
        },
    ],
    [PartType.CANNON, cannon],
    [PartType.GUN, gun],
    [PartType.CANDLE, candle],
    [PartType.DYNAMITE, dynamite],
    [PartType.EXPLOSION, explosion],
    [PartType.ROCKET, rocket],
    [PartType.BULLET, bullet],
    [PartType.POKEY_THE_CAT, cat],
    [PartType.MORT_THE_MOUSE, mouse],
    [PartType.FAN, fan],
    [PartType.BELLOWS, bellows],
    [PartType.GEAR, gear],
    [PartType.MOUSE_MOTOR, mouseMotor],
    [PartType.ELECTRIC_MOTOR, electricMotor],
    [PartType.WINDMILL, windmill],
    [PartType.GENERATOR, generator],
    [PartType.LIGHT_SWITCH, lightSwitch],
    [PartType.BALLOON, { ...balloon, pull: resistPull }],
    [PartType.CONVEYOR, conveyor],
    [PartType.TRAMPOLINE, trampoline],
    [PartType.PINBALL_BUMPER, bumper],
    [PartType.NAIL, nail],
    [PartType.BOB_THE_FISH, fish],
]);
