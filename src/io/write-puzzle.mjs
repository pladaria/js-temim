import { decodePuzzle } from './puzzle.mjs';
import { PartFlags, PartType } from '../game/parts.mjs';

// Native counterpart of 1070:104f / 1070:1362. Export a freeform 1.05 machine.
export function encodeMachine(puzzle, parts) {
    const bytes = [];
    const byte = (value) => bytes.push(value & 255);
    const word = (value) => {
        byte(value);
        byte(value >> 8);
    };
    const ordered = ['fixed', 'moving', 'placed', 'inventory'].flatMap((group) =>
        parts.filter((part) => part.group === group),
    );
    // Placed parts join their original moving/static list according to their physics flags.
    const moving = ordered.filter(
        (part) =>
            part.group === 'moving' ||
            (part.group === 'placed' && !(part.flags & PartFlags.STATIC)),
    );
    const fixed = ordered.filter(
        (part) =>
            part.group === 'fixed' || (part.group === 'placed' && part.flags & PartFlags.STATIC),
    );
    const inventory = ordered.filter((part) => part.group === 'inventory');
    const saved = [...fixed, ...moving, ...inventory];
    const indexes = new Map(saved.map((part, index) => [part.id, index]));
    const reference = (id) => word(indexes.get(id) ?? 0xffff);
    word(0xacee);
    word(0x105);
    for (const char of puzzle.objective.slice(0, 399)) byte(char.charCodeAt(0));
    byte(0);
    word(puzzle.airPressure);
    word(puzzle.gravity);
    word(puzzle.musicId);
    word(fixed.length);
    word(moving.length);
    word(inventory.length);
    const writePart = (part) => {
        for (const value of [
            part.type,
            part.flags,
            part.appearance,
            part.properties,
            part.state,
            part.secondaryState,
            part.width,
            part.height,
            part.designWidth,
            part.designHeight,
            part.x,
            part.y,
            part.extra,
        ])
            word(value);
        word(part.belt ? 1 : 0);
        part.beltPosition.forEach(byte);
        word(part.beltWidth);
        if (part.belt) part.belt.forEach(reference);
        for (const rope of part.ropes) {
            word(rope.connection ? 1 : 0);
            rope.position.forEach(byte);
            if (rope.connection) {
                rope.connection.parts.forEach(reference);
                rope.connection.slots.forEach(byte);
            }
        }
        part.links.forEach(reference);
        part.plugs.forEach(reference);
        if (part.type === PartType.PULLEY) reference(part.pulley);
    };
    [...fixed, ...moving].forEach(writePart);
    word(inventory.length ? 1 : 0);
    inventory.forEach(writePart);
    const result = Uint8Array.from(bytes);
    decodePuzzle(result, { freeform: true });
    return result;
}
