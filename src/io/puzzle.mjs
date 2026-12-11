import { BinaryReader } from './binary.mjs';

const SIGNATURES = new Set([0xaced, 0xacee]);
const MAX_PARTS = 4096;
const NO_LINK = 0xffff;

// Field order is taken from 1070:0e07 and 1070:09b0, checked against their assembly.
export function decodePuzzle(bytes, { freeform = false, id = null } = {}) {
    const reader = new BinaryReader(bytes, `Puzzle ${id ?? 'file'}`);
    if (!SIGNATURES.has(reader.u16())) throw new Error('Invalid TIM puzzle signature');
    const version = reader.u16();
    if (version < 0x102 || version > 0x105) throw new Error('Unsupported TIM puzzle version');
    let title = '';
    let objective = '';
    let bonus = null;
    if (freeform) {
        if (version >= 0x104) objective = reader.string();
    } else {
        title = reader.string();
        objective = reader.string();
        bonus = [reader.u16(), reader.u16()];
    }
    const airPressure = reader.u16();
    const gravity = reader.u16();
    const objectivePosition = freeform ? null : [reader.i16(), reader.i16()];
    const musicId = reader.u16();
    const counts = [reader.u16(), reader.u16(), reader.u16()];
    if (counts.some((count) => count > MAX_PARTS)) throw new Error('Invalid puzzle part count');
    const parts = [];
    for (const [group, count] of [
        ['fixed', counts[0]],
        ['moving', counts[1]],
    ]) {
        for (let index = 0; index < count; index++) {
            parts.push(readPart(reader, parts.length, group));
        }
    }
    const explicitInventory = version >= 0x105 ? reader.u16() !== 0 : false;
    if (!freeform || explicitInventory) {
        for (let index = 0; index < counts[2]; index++) {
            parts.push(readPart(reader, parts.length, 'inventory'));
        }
    }
    if (reader.position !== reader.bytes.length) {
        throw new Error(`Puzzle has ${reader.bytes.length - reader.position} unparsed bytes`);
    }
    for (const part of parts) {
        const references = [...part.links, ...part.plugs];
        if (part.belt) references.push(...part.belt);
        if (part.pulley !== null) references.push(part.pulley);
        for (const rope of part.ropes) {
            if (rope.connection) references.push(...rope.connection.parts);
        }
        if (references.some((reference) => reference !== NO_LINK && reference >= parts.length)) {
            throw new Error(`Invalid part reference in puzzle ${id}, part ${part.id}`);
        }
    }
    return {
        id,
        version,
        title,
        objective,
        bonus,
        airPressure,
        gravity,
        objectivePosition,
        musicId,
        parts,
        inventoryCount: counts[2],
        explicitInventory,
        freeform,
    };
}

function readPart(reader, id, group) {
    const type = reader.u16();
    if (type >= 66) throw new Error(`Unknown original part type ${type}`);
    const flags = reader.u16();
    const appearance = reader.u16();
    const properties = reader.u16();
    const state = reader.i16();
    const secondaryState = reader.i16();
    const width = reader.u16();
    const height = reader.u16();
    const designWidth = reader.u16();
    const designHeight = reader.u16();
    const x = reader.i16();
    const y = reader.i16();
    const extra = reader.i16();
    const hasBelt = reader.u16() !== 0;
    const beltPosition = [reader.u8(), reader.u8()];
    const beltWidth = reader.u16();
    const belt = hasBelt ? [reader.u16(), reader.u16()] : null;
    const ropes = [];
    for (let slot = 0; slot < 2; slot++) {
        const present = reader.u16() !== 0;
        const position = [reader.u8(), reader.u8()];
        const connection = present
            ? {
                  parts: [reader.u16(), reader.u16()],
                  slots: [reader.u8(), reader.u8()],
              }
            : null;
        ropes.push({ position, connection });
    }
    const links = [reader.u16(), reader.u16()];
    const plugs = [reader.u16(), reader.u16()];
    const pulley = type === 7 ? reader.u16() : null;
    return {
        id,
        type,
        group,
        flags,
        appearance,
        properties,
        state,
        secondaryState,
        width,
        height,
        designWidth,
        designHeight,
        x,
        y,
        extra,
        beltPosition,
        beltWidth,
        belt,
        ropes,
        links,
        plugs,
        pulley,
    };
}
