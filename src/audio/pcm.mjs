import { BinaryReader } from '../io/binary.mjs';

// Original SND resources: format 3, 16-bit byte count, sample rate, unsigned mono PCM.
export function decodeSound(bytes) {
    const reader = new BinaryReader(bytes, 'SND resource');
    const format = reader.u16();
    const length = reader.u16();
    const sampleRate = reader.u16();
    if (
        format !== 3 ||
        sampleRate < 4000 ||
        sampleRate > 48000 ||
        length > bytes.length - 6 ||
        (bytes.length - 6 - length) % 65536 !== 0
    )
        throw new Error('Unsupported or invalid original SND resource');
    // 1010:07a4 / 124b pass the 16-bit count to the driver. SND_HUM includes
    // an extra 64 KiB in the archive; the original plays only its 7058-byte prefix.
    const data = reader.take(length);
    const samples = Float32Array.from(data, (value) => (value - 128) / 128);
    return { sampleRate, samples };
}
