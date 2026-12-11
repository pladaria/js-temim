// Standard MIDI event decoding. Keep the original tempo in microseconds per quarter note.
export function decodeMidi(input) {
    const bytes = input instanceof Uint8Array ? input : new Uint8Array(input);
    const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
    let position = 0;
    let limit = bytes.length;
    const require = (length) => {
        if (position + length > limit) throw new RangeError('Truncated MIDI file');
    };
    const byte = () => {
        require(1);
        return bytes[position++];
    };
    const word = () => {
        require(2);
        const value = view.getUint16(position);
        position += 2;
        return value;
    };
    const dword = () => {
        require(4);
        const value = view.getUint32(position);
        position += 4;
        return value;
    };
    const tag = () => String.fromCharCode(byte(), byte(), byte(), byte());
    const variable = () => {
        let value = 0;
        for (let count = 0; count < 4; count++) {
            const next = byte();
            value = (value << 7) | (next & 127);
            if (!(next & 128)) return value;
        }
        throw new Error('Invalid MIDI variable-length integer');
    };
    if (tag() !== 'MThd') throw new Error('Invalid MIDI header');
    const headerLength = dword();
    if (headerLength < 6) throw new Error('Invalid MIDI header length');
    const format = word();
    const trackCount = word();
    const division = word();
    if (format > 1 || !trackCount || !division || division & 0x8000)
        throw new Error('Unsupported MIDI timing or track format');
    require(headerLength - 6);
    position += headerLength - 6;
    const events = [];
    let endTick = 0;
    for (let track = 0; track < trackCount; track++) {
        if (tag() !== 'MTrk') throw new Error('Invalid MIDI track');
        const length = dword();
        require(length);
        const end = position + length;
        limit = end;
        let tick = 0;
        let status = 0;
        while (position < end) {
            tick += variable();
            let command = byte();
            if (command < 128) {
                if (!status) throw new Error('MIDI running status has no preceding channel event');
                position--;
                command = status;
            }
            if (command === 255) {
                const type = byte();
                const count = variable();
                require(count);
                if (type === 0x51) {
                    if (count !== 3) throw new Error('Invalid MIDI tempo');
                    const tempo =
                        (bytes[position] << 16) | (bytes[position + 1] << 8) | bytes[position + 2];
                    if (!tempo) throw new Error('Invalid zero MIDI tempo');
                    events.push({ tick, tempo });
                }
                position += count;
                if (type === 0x2f) break;
            } else if (command === 0xf0 || command === 0xf7) {
                status = 0;
                const count = variable();
                require(count);
                events.push({ tick, message: [0xf0, ...bytes.slice(position, position + count)] });
                position += count;
            } else {
                if (command < 0x80 || command >= 0xf0) throw new Error('Unsupported MIDI event');
                status = command;
                const message = [command, byte()];
                if ((command & 0xf0) !== 0xc0 && (command & 0xf0) !== 0xd0) message.push(byte());
                if (message.slice(1).some((value) => value > 127))
                    throw new Error('Invalid MIDI channel data');
                events.push({ tick, message });
            }
            if (position > end) throw new Error('MIDI event extends beyond its track');
        }
        endTick = Math.max(endTick, tick);
        position = end;
        limit = bytes.length;
    }
    events.sort((first, second) => first.tick - second.tick);
    let tick = 0;
    let time = 0;
    let tempo = 500000;
    const timed = [];
    for (const event of events) {
        time += ((event.tick - tick) * tempo) / (division * 1000000);
        tick = event.tick;
        if (event.tempo) tempo = event.tempo;
        else timed.push({ time, message: event.message });
    }
    const duration = time + ((endTick - tick) * tempo) / (division * 1000000);
    return { events: timed, duration, division, trackCount };
}
