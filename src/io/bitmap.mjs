import { BinaryReader } from './binary.mjs';

const TRANSPARENT_INDEX = 5;

// 1018:227f replaces palette entry 5 when constructing the sprite mask.
export function decodeBitmap(bytes, { transparent = true } = {}) {
    const reader = new BinaryReader(bytes, 'Windows bitmap');
    reader.require(54);
    if (reader.u16() !== 0x4d42) throw new Error('Invalid Windows bitmap signature');
    const pixelOffset = reader.view.getUint32(10, true);
    const headerSize = reader.view.getUint32(14, true);
    if (headerSize < 40) throw new Error('Unsupported Windows bitmap header');
    const width = reader.view.getInt32(18, true);
    const storedHeight = reader.view.getInt32(22, true);
    const height = Math.abs(storedHeight);
    const planes = reader.view.getUint16(26, true);
    const depth = reader.view.getUint16(28, true);
    const compression = reader.view.getUint32(30, true);
    if (width <= 0 || height <= 0 || width * height > 16777216) {
        throw new Error('Invalid Windows bitmap dimensions');
    }
    if (planes !== 1 || compression !== 0 || ![1, 4, 8, 24].includes(depth)) {
        throw new Error(`Unsupported bitmap encoding: ${depth} bits, compression ${compression}`);
    }
    const colorCount = depth <= 8 ? reader.view.getUint32(46, true) || 2 ** depth : 0;
    const paletteOffset = 14 + headerSize;
    reader.require(colorCount * 4, paletteOffset);
    const stride = Math.ceil((width * depth) / 32) * 4;
    reader.require(height * stride, pixelOffset);
    if (pixelOffset < paletteOffset + colorCount * 4) throw new Error('Overlapping bitmap data');
    const rgba = new Uint8ClampedArray(width * height * 4);
    const indices = depth <= 8 ? new Uint8Array(width * height) : null;
    for (let y = 0; y < height; y++) {
        const sourceY = storedHeight > 0 ? height - 1 - y : y;
        const row = pixelOffset + sourceY * stride;
        for (let x = 0; x < width; x++) {
            let colorOffset;
            let index = 0;
            if (depth === 24) {
                colorOffset = row + x * 3;
            } else {
                const bit = x * depth;
                index =
                    (reader.bytes[row + (bit >> 3)] >> (8 - depth - (bit & 7))) &
                    ((1 << depth) - 1);
                if (index >= colorCount) throw new Error('Bitmap palette index is out of range');
                colorOffset = paletteOffset + index * 4;
                indices[y * width + x] = index;
            }
            const output = (y * width + x) * 4;
            rgba[output] = reader.bytes[colorOffset + 2];
            rgba[output + 1] = reader.bytes[colorOffset + 1];
            rgba[output + 2] = reader.bytes[colorOffset];
            rgba[output + 3] = transparent && depth <= 8 && index === TRANSPARENT_INDEX ? 0 : 255;
        }
    }
    return { width, height, rgba, indices };
}

// Pak frame dimensions are big-endian, while atlas coordinates are little-endian.
// 1028:0000, 1008:0cb4 and the byte swap helper 1030:0a58 establish this layout.
export function decodeShapeTable(bytes, bitmap) {
    const reader = new BinaryReader(bytes, 'Pak shape table');
    const format = reader.u16();
    if (format !== 0x4001 && format !== 0xc001) throw new Error('Unsupported Pak shape table');
    const count = reader.u16();
    reader.u16();
    reader.require(count * 16);
    const frames = [];
    for (let index = 0; index < count; index++) {
        const offset = 6 + index * 16;
        const width = reader.view.getUint16(offset + 4, false);
        const height = reader.view.getUint16(offset + 6, false);
        const x = reader.view.getUint16(offset + 8, true);
        const y = reader.view.getUint16(offset + 10, true);
        // Some shipped UI tables extend beyond their bitmap. GDI clips these blits.
        if (!width || !height || width > 4096 || height > 4096) {
            throw new Error(`Invalid Pak frame ${index}: ${x},${y} ${width}x${height}`);
        }
        frames.push(Object.freeze({ x, y, width, height }));
    }
    return Object.freeze(frames);
}
