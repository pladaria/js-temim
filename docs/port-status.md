# Native port status

Reference executable: the supplied Windows 1.02 patch. Runtime code lives in `src/` and uses
semantic objects for puzzles, parts, connections, editing and motion. It does not execute x86,
emulate Windows, or implement a register/segmented-memory context.

## Implemented

- Direct PRS parsing, including record bounds, names, types and IDs.
- Original indexed Windows BMP decoding, row alignment, bottom-up storage and palette-index-5
  transparency. Pak frame widths/heights use their original mixed byte order.
- All 74 VGA atlases, including compound sprites, their original offsets and layer numbers.
- Native readers for all 160 numbered puzzles, title/credits scenes and eight supplied machines.
  Readers consume each complete resource and validate connection indexes.
- Title and credits artwork, puzzle selection and objective text; machine layout and bin display.
- Placement, drag, flips, resizing, undo/redo and freeform editing. Existing rope and belt
  connections are read and displayed; rendering through pulleys and belt tangency need more work.
- Freeform `.TIM` import/export, using the original 1.05 record format. Export reindexes links.
- localStorage persistence at `js-temim:save:v1`; designs are separate from completed-level IDs.
- Density-dependent acceleration and terminal velocities from `1090:0000`, velocity/force
  integration from `1090:01b0` and fixed-point positions from `1090:0240`.

## Required before this is a complete, faithful game port

- Collision detection and response (`1050:*`, `1090:033f`, `1090:0644`, `1090:0809`), including
  border normals, integer trigonometry, rolling, ropes and moving-part contact ordering.
- Machine-part callbacks and interactions: motors, conveyor drives, animals, explosions,
  electricity, light, pipes, ropes, belts, gears and every edition-specific part.
- Original puzzle-completion callbacks, rewards, progression/unlocking and password workflow.
- Full connection editing, placement validation and original editing restrictions.
- Startup demonstrations, original title/credits animation and replay/end-of-puzzle flow.
- Windows dialogs, control-panel controls and exact original toolbar layout. Current controls are an
  adaptation; browser font rendering does not reproduce Windows GDI text exactly.
- Sound and MIDI backends. `audio.mjs` currently contains explicit empty stubs.
- Runtime comparison of timing and visual output against the original Windows executable.

The simulation currently supports free flight for ball types and refuses unported part behaviors. It
stops before possible contact, rather than inventing a collision response. **No puzzle is marked
complete by this unfinished simulation.** The configured 18.2 updates per second is provisional, not
an established timing match.

## Development

```sh
npm test
python3 scripts/extract-part-tables.py
```

The table extractor reads only original data from NE segments 30, 31 and 34. It uses the previously
verified patch decompressor in `disasm/analyze.py`, checks the 1.02 executable hash and generates
`src/data/part-tables.mjs`. The browser does not need `disasm/` or the executable to run.

The original Windows archive includes UI frame descriptions that extend beyond their source BMP in
two atlases. Their blits are clipped, as by GDI; the decoder preserves those frame dimensions. Keep
these cases when strengthening resource validation.
