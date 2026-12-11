#!/usr/bin/env python3
"""Extract the original publisher-animation coordinates; no executable code is run."""
import hashlib
import json
from pathlib import Path
import runpy
import struct
import subprocess

ROOT = Path(__file__).resolve().parents[1]
DIGEST = '891c57fc6242a155b865def9c17a2b6d8940ca443d67ae993bd64b66b8cabbb3'
analysis = runpy.run_path(str(ROOT / 'disasm/analyze.py'))
extract = runpy.run_path(str(ROOT / 'scripts/extract-part-tables.py'))
image, _ = analysis['decompress_patch']((ROOT / 'win31/patch/TEMIM.EX_').read_bytes())
assert hashlib.sha256(image).hexdigest() == DIGEST
sequence = extract['segment'](image, 33)
frames = []
for offset in range(0, len(sequence) - 6, 12):
    if struct.unpack_from('<H', sequence, offset)[0] == 0:
        break
    frames.append([list(struct.unpack_from('<3h', sequence, offset + half * 6))
                   for half in range(2)])
assert len(frames) == 36
out = ROOT / 'src/data/startup.mjs'
out.write_text('// Original TEMIM 1.02 publisher animation, segment 33; 10c0:0000.\n'
               '// Each frame contains two [x, y offset from 375, sprite index] records.\n'
               '// Regenerate with python3 scripts/extract-startup.py.\n'
               'export const STARTUP_FRAMES = ' + json.dumps(frames, indent=4) + ';\n')
subprocess.run(['node', str(ROOT / 'node_modules/prettier/bin/prettier.cjs'),
                '--write', str(out)], check=True, cwd=ROOT)
