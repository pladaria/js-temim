#!/usr/bin/env python3
"""Extract TEMIM 1.02 interface data and cursor masks without executing the game."""

import argparse
import hashlib
import json
import re
import textwrap
from pathlib import Path
import runpy
import struct
import subprocess

ROOT = Path(__file__).resolve().parents[1]
DIGEST = '891c57fc6242a155b865def9c17a2b6d8940ca443d67ae993bd64b66b8cabbb3'
TEXT_OFFSETS = {
    'completedSuffix': 0x2c86, 'totalBonus': 0x2c92,
    'newPassword': 0x2ca7, 'clickToContinue': 0x2cb5,
    'replay': 0x25ae, 'advance': 0x25b5,
    'replayTitle': 0x2cd0, 'advanceQuestion': 0x2ce0,
    'solvedAllTitle': 0x2d49, 'solvedAllMessage': 0x2d7e,
    'needPasswordTitle': 0x2b60, 'needPassword': 0x2b6e,
    'invalidScoreTitle': 0x2bdd, 'invalidScore': 0x2bf0,
    'continue': 0x259e, 'yes': 0x25a7, 'no': 0x25ab,
    'quitTitle': 0x27f2, 'quitQuestion': 0x27fc,
    'restartTitle': 0x2824, 'restartQuestion': 0x2832,
    'freeform': 0x2873, 'freeformQuestion': 0x2881,
    'leaveFreeform': 0x28af, 'leaveFreeformQuestion': 0x28c3,
    'gravityTitle': 0x28f1, 'gravityWarning': 0x2906,
    'pressureTitle': 0x294f, 'pressureWarning': 0x2969,
    'clearBinTitle': 0x29ab, 'clearBinQuestion': 0x29bb,
    'adjustBin': 0x29e9, 'puzzlePrefix': 0x2c7e, 'selectPuzzle': 0x2d32,
    'password': 0x2b65, 'descriptionPlaceholder': 0x2d5c,
    'badPasswordTitle': 0x2bb2, 'badPassword': 0x2bbf, 'about': 0x0902,
}


def word(data, offset):
    return struct.unpack_from('<H', data, offset)[0]


def string(data, offset):
    return data[offset:data.index(0, offset)].decode('cp1252')


def segment(image, index):
    ne = struct.unpack_from('<I', image, 0x3c)[0]
    table = ne + word(image, ne + 0x22)
    shift = word(image, ne + 0x32)
    address, size = struct.unpack_from('<HH', image, table + (index - 1) * 8)
    start = address << shift
    return image[start:start + (size or 65536)]


def resources(image):
    ne = struct.unpack_from('<I', image, 0x3c)[0]
    cursor = ne + word(image, ne + 0x24)
    shift = word(image, cursor)
    cursor += 2
    result = {}
    while word(image, cursor):
        kind, count = struct.unpack_from('<HH', image, cursor)
        cursor += 8
        for _ in range(count):
            offset, length, _, ident = struct.unpack_from('<4H', image, cursor)
            cursor += 12
            assert kind & 0x8000 and ident & 0x8000
            result[kind & 0x7fff, ident & 0x7fff] = image[
                offset << shift:(offset + length) << shift]
    return result


def menu(data):
    assert word(data, 0) == 0
    cursor = 4 + word(data, 2)

    def level():
        nonlocal cursor
        result = []
        while True:
            flags = word(data, cursor)
            cursor += 2
            ident = 0 if flags & 0x10 else word(data, cursor)
            if not flags & 0x10:
                cursor += 2
            label = string(data, cursor)
            cursor += len(label.encode('cp1252')) + 1
            item = {'label': label.replace('&', '')}
            if flags & 0x10:
                item['items'] = level()
            else:
                item.update(id=ident, checked=bool(flags & 8), disabled=bool(flags & 3))
            result.append(item)
            if flags & 0x80:
                return result

    return level()


def cursor_images(table):
    result = []
    for (kind, ident), group in table.items():
        if kind != 12:
            continue
        assert struct.unpack_from('<3H', group) == (0, 2, 1)
        image_id = word(group, 18)
        image = table[1, image_id]
        width, doubled_height = struct.unpack_from('<ii', image, 8)
        assert word(image, 18) == 1 and width == 32 and doubled_height == 64
        height = doubled_height // 2
        stride = ((width + 31) // 32) * 4
        # Four hotspot bytes, a BITMAPINFOHEADER and two RGBQUADs precede XOR/AND.
        xor_start = 4 + 40 + 8
        and_start = xor_start + stride * height
        rows = []
        for y in range(height):
            row = (height - y - 1) * stride
            values = []
            for x in range(width):
                bit = 7 - x % 8
                xor_bit = (image[xor_start + row + x // 8] >> bit) & 1
                and_bit = (image[and_start + row + x // 8] >> bit) & 1
                values.append(str(and_bit * 2 + xor_bit))
            rows.append(''.join(values))
        result.append(dict(id=ident, width=width, height=height,
                           hotspot=list(struct.unpack_from('<2H', image)),
                           rows=rows, imageId=image_id))
    return result


def javascript_literal(value):
    lines = []
    for line in json.dumps(value, indent=4).splitlines():
        match = re.fullmatch(r'(\s*(?:"[^"\\]+": )?)("(?:[^"\\]|\\.)*")([,]?)', line)
        if len(line) > 95 and match:
            prefix, encoded, suffix = match.groups()
            text = json.loads(encoded)
            pieces = textwrap.wrap(text, width=58, expand_tabs=False, replace_whitespace=False,
                                   drop_whitespace=False, break_long_words=False,
                                   break_on_hyphens=False)
            assert ''.join(pieces) == text
            lines.append(prefix + (' +\n' + ' ' * (len(prefix) - len(prefix.lstrip()) + 4)).join(
                json.dumps(piece) for piece in pieces) + suffix)
        else:
            lines.append(line)
    return '\n'.join(lines)


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--check', action='store_true')
    args = parser.parse_args()
    analysis = runpy.run_path(str(ROOT / 'disasm/analyze.py'))
    image, _ = analysis['decompress_patch']((ROOT / 'win31/patch/TEMIM.EX_').read_bytes())
    assert hashlib.sha256(image).hexdigest() == DIGEST
    data = segment(image, 34)
    table = resources(image)
    interface = dict(
        texts={key: string(data, offset).replace('\r\n', '\n')
               for key, offset in TEXT_OFFSETS.items()},
        palette=['#' + data[0x09be + index * 4:0x09be + index * 4 + 3].hex()
                 for index in range(16)],
        catalog=list(struct.unpack_from('<60H', data, 0x0e62)),
        # Only the sound and speed menus are retained in the browser settings.
        menus=menu(table[4, 1])[1:3],
        # LOGFONT initialization at 1038:0162..0190; an empty face uses the GDI default.
        font=dict(pointSize=7, weight=300, quality=2, faceName=''),
    )
    outputs = [('interface.mjs', 'ORIGINAL_INTERFACE', interface),
               ('cursors.mjs', 'ORIGINAL_CURSORS', cursor_images(table))]
    for filename, export, value in outputs:
        destination = ROOT / 'src/data' / filename
        if args.check:
            expression = (f"import {{ {export} as data }} from '{destination.as_uri()}';"
                          "process.stdout.write(JSON.stringify(data));")
            current = json.loads(subprocess.check_output(
                ['node', '--input-type=module', '-e', expression], text=True))
            assert current == value, f'{filename} differs from original data'
        else:
            destination.write_text(
                '// Original TEMIM 1.02 interface resource data.\n'
                '// Regenerate with python3 scripts/extract-interface.py.\n'
                f'// Executable SHA-256: {DIGEST}\n'
                f'export const {export} = ' + javascript_literal(value) + ';\n')
            subprocess.run(['node', str(ROOT / 'node_modules/prettier/bin/prettier.cjs'),
                            '--write', str(destination)], check=True, cwd=ROOT)
    print(f'{"Verified" if args.check else "Extracted"} interface data and '
          f'{len(outputs[1][2])} original cursor groups')


if __name__ == '__main__':
    main()
