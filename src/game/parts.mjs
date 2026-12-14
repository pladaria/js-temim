import { PART_CREATION } from '../data/part-creation.mjs';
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

export const Appearance = Object.freeze({
    FLIP_X: 0x0010,
    FLIP_Y: 0x0020,
    HANDLED: 0x0040,
    PRIORITY_UPDATE: 0x0800,
    HIDDEN: 0x2000,
});
export const Properties = Object.freeze({ LOCKED: 0x0040 });
export const PartFlags = Object.freeze({ TILED: 0x0040, STATIC: 0x4000 });
export const TILED_TYPES = new Set([
    PartType.BRICK_WALL,
    PartType.WOOD_WALL,
    PartType.DIRT_WALL,
    PartType.STRAIGHT_PIPE,
]);

// Older port saves could flip an incline's image vertically without flipping its outline.
// This native horizontal orientation preserves the visible slope and uses the original tables.
export function normalizePartOrientation(part) {
    if (part.type === PartType.INCLINE && part.appearance & Appearance.FLIP_Y)
        part.appearance = (part.appearance ^ Appearance.FLIP_X) & ~Appearance.FLIP_Y;
    return part;
}

export function partDefinition(type) {
    const definition = PART_TABLES[type];
    if (!definition) throw new RangeError(`Unknown part type ${type}`);
    return definition;
}

// 10a8:25d9: connection records have no body image; tiled pieces keep their edited size.
// A zero factory size alone does not imply invisibility: explosions acquire their atlas size.
export function updatePartSize(part, frameSize) {
    if ([PartType.BELT, PartType.ROPE, PartType.SEVERED_ROPE].includes(part.type)) {
        part.width = 0;
        part.height = 0;
        return;
    }
    if (part.flags & PartFlags.TILED) return;
    const size =
        partDefinition(part.type).sizes?.[part.state] ?? frameSize?.(part.type, part.state);
    if (size) [part.width, part.height] = size;
}

// 10a8:252b: sprite offsets and flips resolve the rendered attachment origin.
export function partOrigin(part, frameSize = null) {
    const definition = partDefinition(part.type);
    const offset = definition.offsets?.[part.state];
    if (!offset) return { x: part.x, y: part.y };
    const [width, height] = definition.sizes?.[part.state] ??
        frameSize?.(part.type, part.state) ?? [part.width, part.height];
    return {
        x:
            part.x +
            (part.appearance & Appearance.FLIP_X
                ? (part.baseWidth ?? part.width) - width - offset[0]
                : offset[0]),
        y:
            part.y +
            (part.appearance & Appearance.FLIP_Y
                ? (part.baseHeight ?? part.height) - height - offset[1]
                : offset[1]),
    };
}

export function createPart(type, id, x, y) {
    const definition = partDefinition(type);
    const creation = PART_CREATION[type] ?? {};
    return {
        id,
        type,
        x,
        y,
        group: 'placed',
        state: creation.state ?? 0,
        secondaryState: creation.secondaryState ?? 0,
        flags: definition.flags | (creation.flags ?? 0),
        appearance: creation.appearance ?? 0,
        properties: definition.properties | (creation.properties ?? 0),
        width: definition.width,
        height: definition.height,
        designWidth: definition.designWidth,
        designHeight: definition.designHeight,
        extra: 0,
        beltPosition: [creation.beltX ?? 0, creation.beltY ?? 0],
        beltWidth: creation.beltWidth ?? 0,
        belt: type === PartType.BELT ? [0xffff, 0xffff] : null,
        ropes: [
            {
                position: [creation.ropeX ?? 0, creation.ropeY ?? 0],
                connection: [PartType.ROPE, PartType.PULLEY].includes(type)
                    ? { parts: [0xffff, 0xffff], slots: [0, 0] }
                    : null,
            },
            { position: [creation.rope2X ?? 0, creation.rope2Y ?? 0], connection: null },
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
