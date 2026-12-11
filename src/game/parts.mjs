import { PART_TABLES } from '../data/part-tables.mjs';

export const PART_NAMES = Object.freeze([
    'Bowling ball',
    'Brick wall',
    'Incline',
    'Teeter-totter',
    'Balloon',
    'Conveyor',
    'Mouse motor',
    'Pulley',
    'Belt',
    'Basketball',
    'Rope',
    'Cage',
    'Pokey the cat',
    'Jack-in-the-box',
    'Gear',
    'Bob the fish',
    'Bellows',
    'Bucket',
    'Cannon',
    'Dynamite',
    'Bullet',
    'Light switch',
    'Dynamite plunger',
    'Eye hook',
    'Fan',
    'Flashlight',
    'Generator',
    'Gun',
    'Baseball',
    'Light bulb',
    'Magnifying glass',
    'Kelly the monkey',
    "Jack-o'-lantern",
    'Heart balloon',
    'Christmas tree',
    'Boxing glove',
    'Rocket',
    'Scissors',
    'Solar panels',
    'Trampoline',
    'Windmill',
    'Explosion',
    'Mort the mouse',
    'Cannonball',
    'Tennis ball',
    'Candle',
    'Straight pipe',
    'Curved pipe',
    'Wood wall',
    'Severed rope',
    'Electric motor',
    'Vacuum cleaner',
    'Cheese',
    'Nail',
    'Mel Schlemming',
    'Title: The Even More',
    'Title: Incredible Machine',
    'Credits',
    "Mel's house",
    'Super ball',
    'Dirt wall',
    'Ernie the alligator',
    'Teapot',
    'Eight ball',
    'Pinball bumper',
    'Lucky clover',
]);

export const PartType = Object.freeze(
    Object.fromEntries(
        PART_NAMES.map((name, index) => [
            name
                .toUpperCase()
                .replace(/[^A-Z0-9]+/g, '_')
                .replace(/_$/, ''),
            index,
        ]),
    ),
);

export const Appearance = Object.freeze({ FLIP_X: 0x0010, FLIP_Y: 0x0020, HIDDEN: 0x2000 });
export const Properties = Object.freeze({ LOCKED: 0x0040 });
export const PartFlags = Object.freeze({ TILED: 0x0040, STATIC: 0x4000 });
export const TILED_TYPES = new Set([
    PartType.BRICK_WALL,
    PartType.WOOD_WALL,
    PartType.DIRT_WALL,
    PartType.STRAIGHT_PIPE,
]);

export function partDefinition(type) {
    const definition = PART_TABLES[type];
    if (!definition) throw new RangeError(`Unknown part type ${type}`);
    return definition;
}

export function createPart(type, id, x, y) {
    const definition = partDefinition(type);
    return {
        id,
        type,
        x,
        y,
        group: 'placed',
        state: type === PartType.INCLINE ? 1 : 0,
        secondaryState: 0,
        flags: definition.flags,
        appearance: 0,
        properties: definition.properties,
        width: definition.width,
        height: definition.height,
        designWidth: definition.designWidth,
        designHeight: definition.designHeight,
        extra: 0,
        beltPosition: [0, 0],
        beltWidth: 0,
        belt: null,
        ropes: [
            { position: [0, 0], connection: null },
            { position: [0, 0], connection: null },
        ],
        links: [0xffff, 0xffff],
        plugs: [0xffff, 0xffff],
        pulley: null,
    };
}

// 1040:17b6 maps logical 16-color shape numbers to their 256-color counterparts.
export function vgaShapeId(type) {
    const special = new Map([
        [70, 1065],
        [71, 1066],
        [72, 1067],
        [73, 1068],
        [74, 1069],
        [75, 1070],
        [80, 1071],
        [90, 1072],
        [100, 1073],
        [101, 1074],
        [110, 1075],
        [120, 1076],
    ]);
    if (special.has(type)) return special.get(type);
    let id = type + 1000;
    if (id > 1049 && id < 1067) id = type + 999;
    if (id > 1008 && id < 1067) id--;
    return id;
}
