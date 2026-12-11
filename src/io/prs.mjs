import { BinaryReader, decodeText } from './binary.mjs';

const HEADER_SIZE = 48;
const ENTRY_HEADER_SIZE = 28;
const SIGNATURE = 'PRS Format Resource File\r\n';

// Original archive reader: 1018:0e4b and 1018:0f04. Length includes the entry header.
export class PrsArchive {
    constructor(bytes, name = 'PRS archive') {
        const reader = new BinaryReader(bytes, name);
        reader.require(HEADER_SIZE);
        if (decodeText(reader.bytes.subarray(0, SIGNATURE.length)) !== SIGNATURE) {
            throw new Error(`${name}: invalid PRS signature`);
        }
        if (reader.bytes[31] !== 0x1a) throw new Error(`${name}: invalid PRS header marker`);
        this.entries = [];
        this.resources = new Map();
        reader.position = HEADER_SIZE;
        while (reader.position < reader.bytes.length) {
            const start = reader.position;
            reader.require(ENTRY_HEADER_SIZE);
            const type = decodeText(reader.take(4)).replace(/\0.*$/, '');
            const id = reader.u16();
            const resourceName = decodeText(reader.take(18)).replace(/\0.*$/, '');
            const length = reader.u32();
            if (length < ENTRY_HEADER_SIZE) throw new Error(`${name}: invalid resource length`);
            const data = reader.take(length - ENTRY_HEADER_SIZE);
            const key = `${type}:${id}`;
            if (this.resources.has(key)) throw new Error(`${name}: duplicate resource ${key}`);
            const entry = Object.freeze({ type, id, name: resourceName, offset: start, data });
            this.resources.set(key, entry);
            this.entries.push(entry);
        }
    }

    get(type, id) {
        const entry = this.resources.get(`${type}:${id}`);
        if (!entry) throw new Error(`Missing original resource ${type}:${id}`);
        return entry;
    }

    has(type, id) {
        return this.resources.has(`${type}:${id}`);
    }
}
