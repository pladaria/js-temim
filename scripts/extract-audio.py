#!/usr/bin/env python3
"""Extract original sound resource translation and MIDI filename tables as data."""
import hashlib
import json
from pathlib import Path
import runpy
import struct
import subprocess

ROOT = Path(__file__).resolve().parents[1]
DIGEST = '891c57fc6242a155b865def9c17a2b6d8940ca443d67ae993bd64b66b8cabbb3'

def main():
    analysis = runpy.run_path(str(ROOT / 'disasm/analyze.py'))
    extract = runpy.run_path(str(ROOT / 'scripts/extract-part-tables.py'))
    image, _ = analysis['decompress_patch']((ROOT / 'win31/patch/TEMIM.EX_').read_bytes())
    assert hashlib.sha256(image).hexdigest() == DIGEST
    names = extract['segment'](image, 28)
    audio = extract['segment'](image, 32)
    music = {}
    for position in range(0, len(names), 11):
        ident = struct.unpack_from('<H', names, position)[0]
        if ident >= 1001:
            music[ident] = names[position+2:position+11].split(b'\0')[0].decode().upper()+'.MID'
    assert len(music) == 21
    constants = {
        'MUSIC_FILES': music,
        'EFFECT_IDS': [None, *struct.unpack_from('<26H', audio, 0xe)],
        'VOLUME_STEPS': list(struct.unpack_from('<7H', audio, 0)),
    }
    destination = ROOT / 'src/data/audio.mjs'
    destination.write_text('// Original TEMIM 1.02 audio resource tables from segments 28 and 32.\n'
        '// Regenerate with python3 scripts/extract-audio.py.\n'
        f'// Executable SHA-256: {DIGEST}\n' + '\n'.join(
            f'export const {name} = '+json.dumps(value, indent=4)+';'
            for name,value in constants.items())+'\n')
    subprocess.run(['node', str(ROOT/'node_modules/prettier/bin/prettier.cjs'),
        '--write', str(destination)], check=True, cwd=ROOT)

if __name__ == '__main__':
    main()
