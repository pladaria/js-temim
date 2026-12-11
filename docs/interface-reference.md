# Windows 1.02 interface reference

Source: the supplied patched TEMIM executable, SHA-256
`891c57fc6242a155b865def9c17a2b6d8940ca443d67ae993bd64b66b8cabbb3`. Addresses below refer to
`disasm/ghidra/temim-patched-pseudocode-semantic.c.txt` and its assembly. The interface uses this
executable and its PRS graphics; it does not use OpenTIM's UI.

| Original routine               | Ported drawing or behavior                               |
| ------------------------------ | -------------------------------------------------------- |
| `1038:0162..0190`              | GDI font request: 7 points, weight 300, default face     |
| `1038:09ef`                    | File commands follow the active screen and freeform mode |
| `1058:0bc8/0dd0/0d30`          | Control panel, preview and objective paper               |
| `1058:1308`                    | Original volume control layers and six-step range        |
| `1060:0000/025a/033b/042c`     | Timber panel, title plaques, text buttons and paper      |
| `1060:0661/07ed`               | Raised controls and inset frames                         |
| `1060:0ef9/0f71/0fde/1044`     | Machine border, bin arrows and runner                    |
| `1060:119c` (assembly)         | Five bin rows, 52-pixel pitch, icons and counts          |
| `1060:168d`                    | Hover outline and original editing-handle sprites        |
| `1060:2dd1`                    | Fixed-point projection for the machine preview           |
| `1078:14b6`, `10a0:06ef..0810` | Score/bonus plaques and clipped digit strips             |
| `1080:05ca`                    | Original inclusive button rectangles and cursor IDs      |
| `1088:0057`                    | Initial camera offset (-8, -8)                           |
| `1088:055a/07c1`               | Puzzle selection: 21 rows, arrows and password field     |
| `1088:1b1b/1bc6/1c07`          | Freeform bin catalog, seven columns by four rows         |

Canvas coordinates cover the original 640×440 client area, including the scoreboard below row 367.
The backing resolution is multiplied by `renderScale` in `src/configuration.mjs`. Sprites use
nearest-neighbor sampling; Canvas text is rasterized directly at the backing resolution. Input
coordinates and original cursor masks remain on the logical grid. The machine viewport is (8,
8)–(568, 360). The Windows title bar, frame and menu bar are omitted. Retained sound and speed
options populate the floating HTML gear menu.

The border sprites use palette index 5 as transparency. The main window class selects `BLACK_BRUSH`
at `1030:11dc`; the port paints black behind the machine and inventory frames while keeping the
viewport turquoise. The corner silhouettes and the transparent top row of border frame 10 (above the
runner) therefore expose black, rather than the canvas's turquoise clear color.

Logical shape IDs map to the VGA resources using the original `1040:17b6` mapping: 70–74 map to
1065–1069, 80 to 1071, 90 to 1072, and 100–101 to 1073–1074. Cursor group IDs resolve to original NE
cursor images, retaining hotspots and the AND/XOR masks, including pixel inversion. Cursor images
are cached; ordinary cursor drawing never reads the game canvas back into CPU memory.

`python3 scripts/extract-interface.py` extracts strings, the DS palette and catalog, NE menu and
cursor groups. Only sound and speed menu metadata are retained. `--check` compares these with the
runtime data. The extractor reads the supplied patch as data and verifies its hash; it never
executes the game.

Publisher animation coordinates come from segment 33 (`10c0:0000`). The title and credit machines
alternate after 273 and 339 updates, using their original camera offsets.

Text uses the original 7-point, weight-300 request, rounded to 9 logical pixels at 96 DPI.
`1040:0b3c` subtracts `TEXTMETRIC.tmInternalLeading` (DS:397c, six bytes into the structure at
DS:3976), placing the character box at the supplied Y coordinate. Canvas uses its `top` baseline
without an extra vertical offset. Plaque labels retain the original one-pixel highlight.

`10b0:0676/0795` wraps objective/dialog text and centers the entire block horizontally and
vertically. Lines share its left edge and advance by the selected font's ascent plus one pixel. The
port preserves the original integer centering and line-capacity rules.

Button state and repetition follow the individual Windows routines:

- `1060:033b/0991`: message buttons use frames 44/46/48 at rest and 45/47/49 when pressed. Pressed
  text moves one pixel left and two down. An unambiguous initial letter activates its button,
  including Replay and Advance; translated labels use their own initials.
- `1088:060f/0653/069a` and `1088:1c4c/1c90/1cd4`: selector and catalog controls use the original
  paired sprites. Release outside, capture cancellation, focus loss or a changed modal dialog cannot
  activate a stale button.
- `1088:00dd`: selector paging repeats every four updates. `1068:1a15/1a92`: bin paging repeats
  every three updates. `1058:0000`: volume repeats every eight updates. Each starts on press.
- `1060:1044`: held bin arrows overlay border-atlas frames 40 and 41 at (584, 69) and (605, 69).

The large Play button's defective middle left-border tile is repaired with a clean strip from its
original corner sprite. Objective text has eight pixels of horizontal inset and two additional
pixels of line spacing, as requested adaptations.

Pressed control frames, score reels, password checks and selection restrictions are implemented. The
runner control has one supplied sprite frame; the port does not invent an animation for it. Browser
font fallback and GDI driver rasterization remain comparison limits, described in the
[validation notes](port-status.md).
