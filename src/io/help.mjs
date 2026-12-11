import { BinaryReader, decodeText } from './binary.mjs';
import { decodeBitmap } from './bitmap.mjs';

// HC30 reader for the original TIMHELP.HLP. Format reference: Manfred Winterhoff,
// https://bitplane.net/dev/python/winhlp/helpfile (helpdeco, GPL-2.0-or-later).
function packed(reader, size = 2, signed = false) {
    const small = size === 1 ? reader.u8() : reader.u16();
    const wide = !!(small & 1);
    const high = wide ? (size === 1 ? reader.u8() : reader.u16()) : 0;
    const value = (small >>> 1) + high * (size === 1 ? 128 : 32768);
    return (
        value - (signed ? (wide ? (size === 1 ? 16384 : 67108864) : size === 1 ? 64 : 16384) : 0)
    );
}

export class HelpArchive {
    constructor(bytes) {
        this.reader = new BinaryReader(bytes, 'WinHelp archive');
        if (this.reader.u32() !== 0x00035f3f) throw new Error('Invalid WinHelp signature');
        const directory = this.file(this.reader.u32());
        const tree = new BinaryReader(directory, 'WinHelp directory');
        if (tree.u16() !== 0x293b) throw new Error('Invalid WinHelp directory');
        tree.u16();
        const pageSize = tree.u16();
        tree.take(20);
        let page = tree.u16();
        tree.u16();
        tree.u16();
        const levels = tree.u16();
        const count = tree.u32();
        if (!levels || count > 4096) throw new Error('Invalid WinHelp directory size');
        for (let level = 1; level < levels; level++) {
            tree.position = 38 + page * pageSize + 4;
            page = tree.u16();
        }
        this.files = new Map();
        const visited = new Set();
        while (page !== 0xffff) {
            if (visited.has(page)) throw new Error('Cyclic WinHelp directory');
            visited.add(page);
            tree.position = 38 + page * pageSize + 2;
            const entries = tree.u16();
            tree.u16();
            const next = tree.u16();
            for (let index = 0; index < entries; index++) {
                const name = tree.string();
                const offset = tree.u32();
                this.files.set(name, this.file(offset));
            }
            page = next;
        }
        if (this.files.size !== count) throw new Error('Incomplete WinHelp directory');
        const system = new BinaryReader(this.files.get('|SYSTEM'), 'WinHelp system');
        if (system.u16() !== 0x036c || system.u16() > 16)
            throw new Error('This reader requires the original HC30 help file');
        system.take(8);
        this.title = system.string();
        this.fonts = this.readFonts();
        this.topics = this.readTopics();
    }

    file(offset) {
        const reader = this.reader;
        reader.position = offset;
        const reserved = reader.u32();
        const used = reader.u32();
        reader.u8();
        if (used + 9 > reserved) throw new Error('Invalid WinHelp file length');
        return reader.take(used);
    }

    readFonts() {
        const reader = new BinaryReader(this.files.get('|FONT'), 'WinHelp fonts');
        const faceCount = reader.u16();
        const count = reader.u16();
        const facesOffset = reader.u16();
        const descriptors = reader.u16();
        const names = [];
        reader.position = facesOffset;
        for (let index = 0; index < faceCount; index++)
            names.push(
                decodeText(reader.take((descriptors - facesOffset) / faceCount)).split('\0')[0],
            );
        reader.position = descriptors;
        return Array.from({ length: count }, () => {
            const attributes = reader.u8();
            const size = reader.u8() / 2;
            reader.u8();
            const face = names[reader.u16()];
            const color =
                '#' + [...reader.take(3)].map((v) => v.toString(16).padStart(2, '0')).join('');
            reader.take(3);
            return { face, size, color, bold: !!(attributes & 1), italic: !!(attributes & 2) };
        });
    }

    readTopics() {
        const bytes = this.files.get('|TOPIC');
        const map = new BinaryReader(this.files.get('|TOMAP'), 'WinHelp topic map');
        const topicIds = new Map();
        while (map.position < map.bytes.length) {
            const id = map.position / 4;
            const offset = map.u32();
            if (id >= 16) topicIds.set(offset, id);
        }
        const read = (offset, length) => {
            if (length > bytes.length) throw new Error('Invalid WinHelp topic length');
            const result = new Uint8Array(length);
            let copied = 0;
            while (copied < length) {
                const within = offset % 2048;
                if (within < 12) {
                    offset += 12 - within;
                    continue;
                }
                const size = Math.min(length - copied, 2048 - within);
                if (offset + size > bytes.length) throw new Error('Truncated WinHelp topic');
                result.set(bytes.subarray(offset, offset + size), copied);
                copied += size;
                offset += size;
            }
            return result;
        };
        const topics = new Map();
        let topic;
        let offset = 12;
        const visited = new Set();
        while (offset && offset !== 0xffffffff && offset < bytes.length) {
            if (visited.has(offset)) throw new Error('Cyclic WinHelp topics');
            visited.add(offset);
            const header = new BinaryReader(read(offset, 21), 'WinHelp topic header');
            const size = header.u32();
            if (size < 21) break; // The compiler's final sentinel has no content.
            const textLength = header.u32();
            header.u32();
            const next = header.u32();
            const formatLength = header.u32();
            const kind = header.u8();
            if (formatLength < 21 || formatLength > size) throw new Error('Invalid WinHelp record');
            const data = read(offset, size);
            const text = data.subarray(formatLength);
            if (textLength !== text.length) throw new Error('Unexpected compressed WinHelp text');
            if (kind === 2 && !textLength) break;
            if (kind === 2) {
                topic = {
                    id: topicIds.get(offset),
                    title: decodeText(text).split('\0')[0],
                    blocks: [],
                };
                topics.set(topic.id, topic);
            } else if (kind === 1 && topic) {
                topic.blocks.push(this.paragraph(data.subarray(21, formatLength), text));
            } else throw new Error(`Unsupported WinHelp record ${kind}`);
            if (!next || next === 0xffffffff) break;
            offset += next;
        }
        return topics;
    }

    paragraph(format, text) {
        const reader = new BinaryReader(format, 'WinHelp paragraph');
        packed(reader, 2, true);
        reader.take(4);
        const flags = reader.u16();
        if (flags & 1) packed(reader, 2, true);
        const spacing = [];
        for (let bit = 1; bit <= 6; bit++)
            spacing[bit] = flags & (1 << bit) ? packed(reader, 1, true) : 0;
        if (flags & 0x100) reader.take(3);
        if (flags & 0x200) {
            const count = packed(reader, 1, true);
            for (let i = 0; i < count; i++) if (packed(reader, 1) & 0x4000) packed(reader, 1);
        }
        const runs = [];
        let font = 3;
        let link = null;
        let position = 0;
        while (reader.position < format.length) {
            const end = text.indexOf(0, position);
            if (end < 0) throw new Error('Unterminated WinHelp text run');
            if (end > position)
                runs.push({ text: decodeText(text.subarray(position, end)), font, link });
            position = end + 1;
            const command = reader.u8();
            if (command === 255) break;
            if (command === 128) font = reader.u16();
            else if (command === 129 || command === 130) runs.push({ break: true });
            else if (command === 131) runs.push({ text: '\t', font, link });
            else if (command === 137) link = null;
            else if (command === 139) runs.push({ text: '\u00a0', font, link });
            else if (command === 140) {
                /* The hyphen itself is in the next text run. */
            } else if (command === 0xe0 || command === 0xe1) link = reader.u32();
            else if ([134, 135, 136].includes(command)) {
                const type = reader.u8();
                const size = packed(reader, 2, true);
                const end = reader.position + size;
                if (type !== 3 || reader.u16() !== 0)
                    throw new Error('Unsupported embedded WinHelp object');
                runs.push({ image: reader.u16(), link, alignment: command - 134 });
                reader.take(end - reader.position);
            } else throw new Error(`Unsupported WinHelp command ${command.toString(16)}`);
        }
        return { runs, spacing, centered: !!(flags & 0x800), rightAligned: !!(flags & 0x400) };
    }

    bitmap(id) {
        const bytes = this.files.get(`bm${id}`);
        const reader = new BinaryReader(bytes, 'WinHelp bitmap');
        if (![0x506c, 0x706c].includes(reader.u16()) || !reader.u16())
            throw new Error('Invalid help bitmap');
        const picture = reader.u32();
        reader.position = picture;
        const type = reader.u8();
        const packing = reader.u8();
        packed(reader);
        packed(reader);
        const planes = packed(reader, 1);
        const depth = packed(reader, 1);
        const width = packed(reader);
        const height = packed(reader);
        const colors = packed(reader) || 2 ** depth;
        packed(reader);
        const size = packed(reader);
        packed(reader);
        const offset = reader.u32();
        reader.u32();
        if (type !== 6 || ![0, 1].includes(packing))
            throw new Error('Unsupported help bitmap encoding');
        const palette = reader.take(colors * 4);
        reader.position = picture + offset;
        const data = new BinaryReader(reader.take(size), 'WinHelp bitmap pixels');
        const pixels = [];
        while (data.position < data.bytes.length) {
            const count = packing ? data.u8() : 0x81;
            if (count & 128) pixels.push(...data.take(count & 127));
            else {
                const value = data.u8();
                for (let i = 0; i < count; i++) pixels.push(value);
            }
        }
        const expected = Math.ceil((width * depth) / 32) * 4 * height;
        if (pixels.length !== expected) throw new Error('Invalid help bitmap pixel length');
        const bmp = new Uint8Array(54 + palette.length + pixels.length);
        const view = new DataView(bmp.buffer);
        view.setUint16(0, 0x4d42, true);
        view.setUint32(2, bmp.length, true);
        view.setUint32(10, 54 + palette.length, true);
        view.setUint32(14, 40, true);
        view.setInt32(18, width, true);
        view.setInt32(22, height, true);
        view.setUint16(26, planes, true);
        view.setUint16(28, depth, true);
        view.setUint32(46, colors, true);
        bmp.set(palette, 54);
        bmp.set(pixels, 54 + palette.length);
        return decodeBitmap(bmp, { transparent: false });
    }
}
