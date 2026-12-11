#!/usr/bin/env python3
"""Read TEMIM 1.02 callback provenance and collision polygons as data."""

import ast
import hashlib
import json
from pathlib import Path
import re
import runpy
import struct
import subprocess

ROOT = Path(__file__).resolve().parents[1]
DIGEST = '891c57fc6242a155b865def9c17a2b6d8940ca443d67ae993bd64b66b8cabbb3'
# Original reset routines select these DS tables. Values are unsigned pixel pairs.
BORDERS = {
    2: ('state-flip-x', 4, [0x0dbe, 0x0de6]),
    4: ('fixed', 8, [0x0b16]), 12: ('flip-x', 5, [0x0bf6, 0x0c00]),
    16: ('state-flip-x', 6, [0x0b4a, 0x0b74]),
    18: ('flip-x', 8, [0x0bd6, 0x0be6]),
    19: ('flip-x', 5, [0x0c9e, 0x0ca8]),
    20: ('flip-x', 4, [0x0bb6, 0x0bbe]),
    21: ('switch', 4, [0x0cce, 0x0cd6]),
    22: ('state-flip-x', 4, [0x0ef2, 0x0f10]),
    24: ('flip-x', 5, [0x0cde, 0x0ce8]),
    25: ('flip-x', 6, [0x0d36, 0x0d42]),
    27: ('flip-x', 7, [0x0d4e, 0x0d5c]),
    31: ('flip-x', 9, [0x0e22, 0x0e34]),
    32: ('fixed', 8, [0x2182]), 33: ('fixed', 7, [0x0d90]),
    34: ('fixed', 7, [0x0c16]),
        37: ('state-flip-x', 8, [0x2474, 0x2498]),
    47: ('state', 8, [0x2412, 0x2422, 0x2432, 0x2442]),
    50: ('flip-x', 5, [0x0cb2, 0x0cbc]),
    51: ('flip-x', 8, [0x2f2e, 0x2f3e]),
    52: ('fixed', 6, [0x0c0a]), 53: ('fixed', 3, [0x0e5c]),
    54: ('mel', 5, [0x0d6a, 0x0d74]),
    56: ('title', 7, [0x0c78, 0x0c86]),
    61: ('flip-x', 4, [0x0b06, 0x0b0e]),
    62: ('fixed', 6, [0x24e0]), 64: ('fixed', 8, [0x0bc6]),
    65: ('fixed', 5, [0x24ac]),
}


def main():
    extract = runpy.run_path(str(ROOT / 'scripts/extract-part-tables.py'))
    analysis = runpy.run_path(str(ROOT / 'disasm/analyze.py'))
    image, _ = analysis['decompress_patch']((ROOT / 'win31/patch/TEMIM.EX_').read_bytes())
    assert hashlib.sha256(image).hexdigest() == DIGEST
    data = extract['segment'](image, 34)
    metadata = json.loads((ROOT / 'disasm/temim-patched/image.json').read_text())
    callbacks = {site: f'{0x1000 + (r["target1"] - 1) * 8:04x}:{r["target2"]:04x}'
                 for r in metadata['segments'][30]['relocations'] for site in r['sites']}
    blocks = {m[1]: block for block in re.split(r'(?=/\* [0-9a-f]{4}:[0-9a-f]+ \| )',
              (ROOT / 'disasm/ghidra/temim-patched-pseudocode.c.txt').read_text())
              if (m := re.match(r'/\* ([0-9a-f:]+) \|', block))}
    names = ast.literal_eval(re.search(
        r'export const PART_NAMES = Object.freeze\((\[.*?\])\);',
        (ROOT / 'src/game/parts.mjs').read_text(), re.S)[1])
    directory = ROOT / 'disasm/behaviors'
    directory.mkdir(exist_ok=True)
    manifest = []
    for type_id, name in enumerate(names):
        record = dict(type=type_id, name=name)
        functions = []
        for role, offset in [('contact', 0x22), ('update', 0x26), ('reset', 0x2a),
                             ('flip', 0x2e), ('resize', 0x32), ('pull', 0x36)]:
            address = callbacks[type_id * 58 + offset]
            record[role] = address
            functions.append(f'/* {name}: {role} */\n' + blocks[address])
        manifest.append(record)
        (directory / f'{type_id:02d}.c.txt').write_text('\n'.join(functions))
    factories = {site: f'{0x1000 + (r["target1"] - 1) * 8:04x}:{r["target2"]:04x}'
                 for r in metadata['segments'][29]['relocations'] for site in r['sites']}
    creation = {}
    fields = {6: 'flags', 8: 'appearance', 10: 'properties', 12: 'state',
              0x12: 'secondaryState', 0x56: 'beltX', 0x57: 'beltY', 0x58: 'beltWidth',
              0x6a: 'ropeX', 0x6b: 'ropeY', 0x6c: 'rope2X', 0x6d: 'rope2Y'}
    for type_id in range(66):
        address = factories.get(type_id * 16 + 12)
        if not address:
            continue
        body = blocks[address]
        record = dict(source=address)
        for statement in body.split(';'):
            m = re.search(r'\*\(\w+ \*\)\(param_1 \+ (0x[0-9a-f]+|[0-9]+)\) = '
                          r'(.*?)(0x[0-9a-f]+|[0-9]+)\s*$', statement, re.S)
            if not m or int(m[1], 0) not in fields:
                continue
            offset = int(m[1], 0)
            prefix = m[2]
            # This extracts constant initialization data, never callback instructions.
            if prefix and not re.fullmatch(r'\*\(uint \*\)\(param_1 \+ (?:6|8|10)\) \| ', prefix):
                continue
            record[fields[offset]] = int(m[3], 0)
        if type_id == 55:
            # State-zero factory constants; the other branch marks the title static.
            record = dict(source=address, flags=0x20, appearance=4)
        creation[type_id] = record
        (directory / f'{type_id:02d}.c.txt').write_text(
            f'/* {names[type_id]}: create */\n' + body +
            (directory / f'{type_id:02d}.c.txt').read_text())
    (ROOT / 'src/data/part-creation.mjs').write_text(
        '// Constant initialization data from the original TEMIM 1.02 factories.\n'
        '// Regenerate with python3 scripts/extract-behaviors.py.\n'
        'export const PART_CREATION = ' + json.dumps(creation, indent=4) + ';\n')
    (directory / 'index.json').write_text(json.dumps(manifest, indent=4) + '\n')
    result = {}
    for type_id, (selection, count, pointers) in BORDERS.items():
        if selection == 'state-flip-x':
            # Original per-state pointers; distinct state counts are table-specific.
            states = {2: 4, 16: 3, 22: 3, 37: 2}[type_id]
            pointers = [[struct.unpack_from('<H', data, p + i * 2)[0] for i in range(states)]
                        for p in pointers]
        else:
            pointers = [pointers]
        shapes = [[[list(data[p + i * 2:p + i * 2 + 2]) for i in range(count)]
                   for p in group] for group in pointers]
        result[type_id] = dict(selection=selection, shapes=shapes,
                               source=manifest[type_id]['reset'])
    # Boxing-glove reset has two explicit state branches rather than a pointer table.
    result[35] = dict(selection='state-flip-x', source=manifest[35]['reset'],
                     shapes=[[[list(data[p + i*2:p + i*2+2]) for i in range(6)]
                              for p in group] for group in
                             [[0x0b86, 0x0b92], [0x0b9e, 0x0baa]]])
    for type_id, bases, count in [(3, [0x2eb6, 0x2ed6, 0x2ef6], 8),
                                   (15, [0x0d16], 8)]:
        result[type_id] = dict(selection='fixed' if type_id == 15 else 'state',
            source=manifest[type_id]['reset'],
            shapes=[[[[data[p+i*4], data[p+i*4+2]] for i in range(count)] for p in bases]])
    destination = ROOT / 'src/data/collision-borders.mjs'
    destination.write_text('// Original TEMIM 1.02 collision-coordinate tables.\n'
        '// Regenerate with python3 scripts/extract-behaviors.py.\n'
        f'// Source SHA-256: {DIGEST}\n'
        'export const COLLISION_BORDERS = ' + json.dumps(result, indent=4) + ';\n')
    subprocess.run(['node', str(ROOT / 'node_modules/prettier/bin/prettier.cjs'),
                    '--write', str(destination), str(ROOT / 'src/data/part-creation.mjs')], check=True, cwd=ROOT)
    print(f'Extracted {len(manifest)} callback records and {len(result)} polygon families')


if __name__ == '__main__':
    main()
