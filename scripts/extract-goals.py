#!/usr/bin/env python3
"""Index original puzzle-goal callbacks for manual semantic porting."""
import collections
import json
from pathlib import Path
import re
import runpy
import hashlib

ROOT = Path(__file__).resolve().parents[1]
DIGEST = '891c57fc6242a155b865def9c17a2b6d8940ca443d67ae993bd64b66b8cabbb3'

def main():
    analysis = runpy.run_path(str(ROOT / 'disasm/analyze.py'))
    image, _ = analysis['decompress_patch']((ROOT / 'win31/patch/TEMIM.EX_').read_bytes())
    assert hashlib.sha256(image).hexdigest() == DIGEST
    metadata = json.loads((ROOT / 'disasm/temim-patched/image.json').read_text())
    references = {site: f'{0x1000+(r["target1"]-1)*8:04x}:{r["target2"]:04x}'
                  for r in metadata['segments'][33]['relocations'] for site in r['sites']}
    blocks = {m[1]: block for block in re.split(r'(?=/\* [0-9a-f]{4}:[0-9a-f]+ \| )',
        (ROOT / 'disasm/ghidra/temim-patched-pseudocode.c.txt').read_text())
        if (m := re.match(r'/\* ([0-9a-f:]+) \|', block))}
    goals = {level: references[0x218e + level*4] for level in range(1,161)}
    directory = ROOT / 'disasm/goals'
    directory.mkdir(exist_ok=True)
    (directory / 'index.json').write_text(json.dumps(goals,indent=4)+'\n')
    grouped = collections.defaultdict(list)
    for level, address in goals.items():
        grouped[address].append(level)
    for address, levels in grouped.items():
        (directory / (address.replace(':','-')+'.c.txt')).write_text(
            f'/* Puzzle IDs: {", ".join(map(str,levels))} */\n'+blocks[address])
    (directory / 'all.c.txt').write_text('\n'.join(blocks[a] for a in sorted(grouped)))
    print(f'Indexed {len(goals)} puzzle goals, {len(grouped)} distinct entry points')

if __name__ == '__main__':
    main()
