#!/usr/bin/env python3
"""Extract original TEMIM 1.02 data tables; never translate executable instructions."""

import hashlib
import json
from pathlib import Path
import runpy
import struct

ROOT = Path(__file__).resolve().parents[1]

# State counts corroborated by the original render pointer tables and sprite atlases.
STATE_COUNTS = {
    3: 3, 4: 7, 12: 10, 13: 19, 15: 23, 16: 3, 18: 12, 19: 6, 20: 3,
    21: 8, 22: 3, 24: 4, 25: 2, 26: 16, 27: 7, 29: 4, 31: 13, 35: 10,
    36: 10, 37: 2, 38: 4, 39: 5, 40: 4, 41: 6, 42: 2, 45: 6, 51: 9,
    54: 31, 58: 9, 61: 15, 62: 12,
}


def segment(image, index):
    ne = struct.unpack_from('<I', image, 0x3c)[0]
    table = ne + struct.unpack_from('<H', image, ne + 0x22)[0]
    shift = struct.unpack_from('<H', image, ne + 0x32)[0]
    address, size = struct.unpack_from('<HH', image, table + (index - 1) * 8)
    start = address << shift
    return image[start:start + (size or 65536)]


def extract(image):
    defaults = segment(image, 30)
    physics = segment(image, 31)
    data = segment(image, 34)
    assert len(defaults) == 66 * 16 and len(physics) == 66 * 58

    def word(blob, offset):
        return struct.unpack_from('<H', blob, offset)[0]

    def signed_byte(offset):
        return struct.unpack_from('<b', data, offset)[0]

    result = []
    for type_id in range(66):
        d = type_id * 16
        p = type_id * 58
        layers_pointer = word(physics, p + 0x16)
        offsets_pointer = word(physics, p + 0x18)
        sizes_pointer = word(physics, p + 0x1a)
        count = STATE_COUNTS.get(type_id, 1)
        frames = None
        if layers_pointer:
            assert type_id in STATE_COUNTS, type_id
            frames = []
            for state in range(count):
                record = word(data, layers_pointer + state * 2)
                layers = []
                visited = set()
                while record:
                    assert record not in visited and record + 15 <= len(data)
                    visited.add(record)
                    source_type = data[record + 2]
                    for slot in range(4):
                        frame = data[record + 3 + slot]
                        if frame == 255:
                            break
                        layers.append([source_type, frame,
                                       signed_byte(record + 7 + slot * 2),
                                       signed_byte(record + 8 + slot * 2)])
                    record = word(data, record)
                frames.append(layers)
        result.append(dict(
            type=type_id,
            flags=word(defaults, d), properties=word(defaults, d + 2),
            designWidth=word(defaults, d + 4), designHeight=word(defaults, d + 6),
            width=word(defaults, d + 8), height=word(defaults, d + 10),
            density=word(physics, p), mass=word(physics, p + 2),
            elasticity=word(physics, p + 4), friction=word(physics, p + 6),
            collisionVertexCount=word(physics, p + 0x1e),
            maximumWidth=word(physics, p + 0xc), maximumHeight=word(physics, p + 0xe),
            minimumWidth=word(physics, p + 0x10), minimumHeight=word(physics, p + 0x12),
            order=word(physics, p + 0x20), layer=physics[p + 0x1c],
            secondaryLayer=physics[p + 0x1d], layers=frames,
            offsets=[[signed_byte(offsets_pointer + state * 2),
                      signed_byte(offsets_pointer + state * 2 + 1)] for state in range(count)]
                    if offsets_pointer else None,
            sizes=[[word(data, sizes_pointer + state * 4),
                    word(data, sizes_pointer + state * 4 + 2)] for state in range(count)]
                  if sizes_pointer else None,
        ))
    return result


def write_math_tables(image, destination):
    arctangent = struct.unpack('<512H', segment(image, 29))
    cosine = struct.unpack_from('<2049h', segment(image, 26), 0x1943)
    assert arctangent[0] == 0 and arctangent[-1] == 511
    assert cosine[0] == 16384 and cosine[1024] == 0 and cosine[-1] == -16384
    lines = ['// Original TEMIM 1.02 lookup data, not executable instructions.']
    for name, values in [('ARCTANGENT', arctangent), ('COSINE', cosine)]:
        lines.append('export const ' + name + ' = Object.freeze([')
        for start in range(0, len(values), 12):
            lines.append('    ' + ', '.join(map(str, values[start:start + 12])) + ',')
        lines.append(']);')
    destination.write_text('\n'.join(lines) + '\n')


def main():
    # Reuse the separately verified patch reader. This script is an analysis/build tool only.
    analysis = runpy.run_path(str(ROOT / 'disasm/analyze.py'))
    image, _ = analysis['decompress_patch']((ROOT / 'win31/patch/TEMIM.EX_').read_bytes())
    digest = hashlib.sha256(image).hexdigest()
    assert digest == '891c57fc6242a155b865def9c17a2b6d8940ca443d67ae993bd64b66b8cabbb3'
    tables = extract(image)
    destination = ROOT / 'src/data/part-tables.mjs'
    destination.parent.mkdir(parents=True, exist_ok=True)
    destination.write_text(
        '// Original data only: NE segments 30, 31 and 34 of TEMIM 1.02.\n'
        '// Regenerate with python3 scripts/extract-part-tables.py.\n'
        f'// Executable SHA-256: {digest}\n'
        'export const PART_TABLES = ' + json.dumps(tables, indent=4) + ';\n'
    )
    write_math_tables(image, ROOT / 'src/data/math-tables.mjs')
    print(f'Extracted {len(tables)} original part definitions and integer trigonometry tables')


if __name__ == '__main__':
    main()
