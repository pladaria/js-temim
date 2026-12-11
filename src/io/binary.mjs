export class BinaryReader {
    constructor(bytes, label = 'Binary resource') {
        this.bytes = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes);
        this.view = new DataView(this.bytes.buffer, this.bytes.byteOffset, this.bytes.byteLength);
        this.label = label;
        this.position = 0;
    }

    require(count, offset = this.position) {
        if (
            !Number.isInteger(count) ||
            count < 0 ||
            offset < 0 ||
            offset + count > this.bytes.length
        ) {
            throw new RangeError(`${this.label}: truncated data at ${offset} (${count} bytes)`);
        }
    }

    u8() {
        this.require(1);
        return this.view.getUint8(this.position++);
    }

    u16() {
        this.require(2);
        const value = this.view.getUint16(this.position, true);
        this.position += 2;
        return value;
    }

    i16() {
        const value = this.u16();
        return value < 0x8000 ? value : value - 0x10000;
    }

    u32() {
        this.require(4);
        const value = this.view.getUint32(this.position, true);
        this.position += 4;
        return value;
    }

    string(limit = 4096) {
        const start = this.position;
        while (this.u8() !== 0) {
            if (this.position - start > limit)
                throw new Error(`${this.label}: unterminated string`);
        }
        return decodeText(this.bytes.subarray(start, this.position - 1));
    }

    take(count) {
        this.require(count);
        const result = this.bytes.subarray(this.position, this.position + count);
        this.position += count;
        return result;
    }
}

export function decodeText(bytes) {
    return new TextDecoder('windows-1252').decode(bytes);
}
