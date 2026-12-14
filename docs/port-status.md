# Native port: implementation and validation

Primary reference: the supplied Windows 1.02 patch, SHA-256
`891c57fc6242a155b865def9c17a2b6d8940ca443d67ae993bd64b66b8cabbb3`. The browser runs native ES
modules and semantic game objects. Original addresses identify sources; they are never runtime
instruction addresses or dispatch keys. Windows and x86 are not emulated.

## Implemented

- Original PRS archives, all 74 VGA atlases, indexed transparency and compound sprite layers.
- All 160 puzzles, both demonstration machines and eight supplied freeform machines.
- Native callbacks for all 66 part types: motion, contacts, animals, motors, belts, gears, ropes,
  pulleys, electricity, light, fire, explosions, buckets, projectiles and Mel.
- Original integer direction tables, nine-bit fixed-point positions, collision polygons, sweeps,
  response ordering, mass ordering and creation of temporary parts. Moving objects retain their list
  order; runtime insertions join the original mass/design-position order.
- The 160 individual victory predicates, including per-puzzle counters and remembered events.
- Rewards, score passwords, unlocking, replay and the final transition to freeform mode.
- Dynamix's opening animation and alternating title/credit machines.

- Original client-area interface, control-panel graphics, pressed buttons, volume repeat, selector,
  inventory, catalog, digit-strip transitions and AND/XOR cursors. Window chrome is omitted.
- Placement checks, screen-relative mechanism grids, movable-part pixel positioning, flips, resize
  handles, undo/redo, and freeform locking. Connection tools can route through pulleys and reconnect
  existing ends. Loading a TIM reconstructs shared ownership from its indexed records.
- Original PCM effects and MIDI events. Effects retain their samples, sample rates and logical-ID
  mapping. Distinct effects mix, and conveyors loop their complete sample while running. Basketball
  impacts use an additional CC BY 4.0 recording credited in the README. MIDI is synthesized in
  JavaScript with SpessaSynth and an optimized GeneralUser GS SoundFont, using an audio-thread
  sample clock. See [audio-reference.md](audio-reference.md) for the subset and validation details.
- `.TIM` import/export and localStorage at `js-temim:save:v1`. Progress, score, designs, freeform
  environment/description settings and preferences are stored separately. Older machine arrays
  remain readable.

## Evidence and limits

The tests cover all original resource records, all 160 goal registrations, representative
interaction chains, editor transactions, passwords, scores and storage. Every supplied puzzle,
demonstration and freeform machine runs for up to 500 updates with valid animation frames, then
restores its design. The secondary C collision oracle covers 3,000 randomized polygon sweeps; it is
test-only.

The Chrome check renders all 160 puzzles and exercises the interface. It solves the first original
puzzle using three motors and belts, checks replay/rewards/progression, renders PCM and MIDI through
Web Audio. It also checks repeated song/screen changes, music timing during a UI-thread stall, the
worker fallback, cancellation and original cursors without canvas readback. This establishes
functional coverage, **not proof that every original solution has identical trajectories or
timings**.

Direct comparison with a running Win16 original has not been performed. In particular:

- The nominal update interval is 55 ms, based on the original message-clock path. Machine-speed
  effects and exact Win16/display-driver pacing still need an original-runtime baseline.
- Browser fallback for the requested GDI font can differ in metrics and rasterization. No Windows
  system font is supplied with the game. GDI polygon/selection coverage also needs driver
  comparison.
- MIDI instrument timbres depend on the synthesizer; the port does not include an original Windows
  MIDI device's instrument bank. Browser audio starts after a user gesture.
- Automated rendering and smoke simulation do not establish that all 160 puzzles are solvable with
  every solution accepted by the Windows version. Complex rope/teeter/contact chains need broader
  differential fixtures before claiming complete behavioral equivalence.

The [part geometry audit](part-geometry-reference.md) records the source rules for internal
connection records, temporary effects, sprite aliases and collision outlines across all 66 types.

The [original physics audit](original-physics-audit.md) checks the relevant 18 Hz motion, collision,
surface response, bucket and rope rules against the original routines. Independent C checks include
normal/edge selection and explicit endpoint frames. Code equivalence is the reference criterion for
those audited rules; whole-game equivalence is not inferred from them.

## Experimental 60 Hz mode

The Speed menu offers original physics and enhanced physics (experimental, enabled by default). The
choice is saved as `preferences.physicsMode` in the existing save. Switching modes retains positions
and velocities and resets the wall-clock accumulator; it does not restart the machine.

The original mode delegates to the original `Simulation.update` path. Enhanced mode performs real
motion integration, collision sweeps, rope constraints and contact responses at 60 updates per
second. Velocities keep their original units; displacement, gravity and rolling resistance account
for the shorter time step. Mechanisms, animation frames, sounds and goal counters remain on the
nominal 55 ms clock. Discrete animation frames are not interpolated.

Queued teeter reactions retain the original phase ordering (`1080:1464`, `10a8:4509`): mechanisms
update before motion and contacts. A request discovered between native clock boundaries must wait
until the update after its containing contact tick. It cannot run early through the ordinary
mechanism pass either. The supplied puzzle-27 layout therefore fires both guns on cycle 20 and
misses the left balloon in both modes; its free-falling balloons already match at common times.

Repeated fine contacts with a yielding teeter are coalesced by mechanism and native cycle, retaining
the strongest mover and its requested direction (`10a8:4509`, `10d0:0000`). A later cycle cannot
overwrite or postpone an eligible reaction; obsolete pushes at an end stop are ignored. Released
support pointers remain released between callbacks instead of becoming artificial rolling contacts.

Teeter launch selection and its collision rays (`10d0:0240`, `1090:1289`) use passengers at the
preceding mechanism sample, including their fractional horizontal position. Original mechanisms run
before that tick's motion; testing already-advanced fine-step positions can miss a passenger or
launch the wrong ball. The supplied puzzle-28 design fills all six pots in both modes and its
bowling ball retains the native rebound range. Motion still updates at 60 Hz.

New gun bullets and cannonballs (`1078:1b3e`, `1048:125a`) receive the original birth update's
motion plus the fine clock's overshoot on their first sweep, including gravity. Subsequent motion
uses the normal fine step. Delaying the reaction without retaining that birth movement made shots
lag behind their original trajectories. Unrelated spawns do not receive this adjustment.

Free motion preserves the original updated-velocity integration: each substep adds the missing
`deltaVelocity * (1 - timeScale) / 2` displacement when unconstrained. Only actual continuous
acceleration contributes, so terminal-speed clamping and instantaneous velocity assignments do not
introduce artificial drift. This matches the original free-flight curve at common physical times.
Uphill resistance uses a fractional power of the original velocity decay rather than linear scaling;
flat-surface friction retains its constant decrement. While rolling uphill, the support offset
retains at least one collision-grid pixel even when the time-scaled displacement is smaller.
Otherwise rounding can drop slope contact, introduce additional bounces and prevent the level-20
basketball from completing the same pulley-bridge solution that works in original mode.

Transitions between different static supports retain their contact context for at most one original
55 ms tick. A brief unsupported substep between a conveyor and a ramp must not turn native rolling
into an extra bounce. Actual sweeps still determine contact; history does not bridge empty space,
affect moving-body collisions or change another impact on the same surface. Explicit mechanism
releases and physics-mode changes clear it. The level-21 bowling ball now climbs the three
motor/conveyor sections on its first attempt in both modes.

Moving-body response retains the native definition masses, fixed-point rotations and one-half
velocity damping (`1090:0809`). Enhanced mode samples both centers symmetrically at the relevant 55
ms tick boundary when deriving the impact normal. A boundary crossed within the current fine step
requires a small backward sample, not the following tick. Detection and response still occur on
every physical step, and sampling does not shift the bodies' actual positions. This avoids
step-dependent projectile impulses and ball-to-ball chains in the supplied puzzle-23 design.

Rope projection retains the native integer geometry and quantized sideways response (`10a8:41dd` /
`3c6d`). This discrete velocity assignment is not divided by the fine time step: doing so amplified
one-pixel corrections and swung the puzzle-25 balloon away from the powered gear. The supplied
pulley layout now pops both target balloons in either mode while leaving the left balloon intact.

Trampoline compression also retains its original first 55 ms interval (`10d0:0900` / `0a4e`). A
contact arriving between mechanism ticks must not advance the first animation frame immediately;
otherwise the spring releases early with a different incoming velocity. This is measured in
simulation time, including mode changes and pauses, rather than the browser's wall clock.

Rocket thrust follows the physical step: `1090:16ad` subtracts 1024 velocity units per original 55
ms tick, so enhanced mode applies the corresponding fraction on each 60 Hz step. Fuse frames,
ignition sound and flame interactions retain the mechanism clock. Applying the full impulse only on
animation ticks allowed intermediate floor contacts to cancel it and trap a burning rocket.

Enhanced trajectories can differ, particularly for buckets, teeters, ropes and repeated contacts.
Original-level solutions are not guaranteed in this experimental mode. The original mode remains the
reference for fidelity comparisons.

## Remaining interface differences

- Original Tab navigation (`1058:0ada`, `1088:0508`, `1060:0bb9`) cycles control targets by
  repositioning the game pointer. The port currently implements direct keyboard shortcuts but does
  not reproduce this navigation.
- Freeform descriptions and password entry use append/backspace editing. The original routines
  (`1058:0f36`, `10b0:0939/0ac3`) also support caret positioning and editing within the text.
- `1068:08d7` contains edge scrolling by 16 pixels. The port keeps its camera fixed. All 160
  supplied numbered puzzles have (-8, -8) scroll limits, so this is not a missing area of those
  maps; support for other scroll limits remains incomplete.

The interface review checked button states and repetition, gravity/pressure input and the original
atmosphere formulas, and sampled victory predicates 2, 97, 99, 104 and 117 against the disassembly.
It did not establish complete simulation equivalence. The trajectory/timing comparison limits above
still apply.

## Preserved quirks and explicit adaptations

- The completion summary waits `completionDelaySeconds` (one second by default) while physics
  continues. Set it to zero in `configuration.mjs` for the original immediate summary.
- The original manual-based copy-protection check is omitted.
- The large selector Play button uses a repaired original border tile. Objective text has the
  requested extra horizontal padding and line spacing.

- Conveyor and gear negative velocity saturation quirks are retained.
- `10a8:1e46` reads the preceding list item when applying its rope insertion exception.
- `10a8:4645` copies history before victory dispatch. Goal predicates account for that ordering.
- The Windows bonus routine `10a0:062b` is called by the design loop `1068:02f8`, not the simulation
  loop `1098:0000`. The port follows that call path rather than inventing a running bonus decay.
- The long hum resource has an extra 64 KiB beyond its 16-bit PCM length. Playback follows the
  original 16-bit sample count.
- The vacuum's lateral-force local can be read before assignment. The port initializes it to zero
  per call and retains it between candidates. Undefined stack contents cannot be reproduced as a
  semantic JavaScript rule.
- Goal 101 can divide by zero after all relevant wall fragments disappear. The port returns false
  for that undefined case. Two original levels contain empty inclines with state -1 and height -2;
  their records are retained and empty collision geometry is ignored.
- Original CPU-benchmark-based sound suppression is omitted: browser performance is not a Win16 CPU
  benchmark. Triggered original effects play when sound is enabled.
- The floating HTML gear contains port settings and About. The original interface provides file
  import/download and exit controls. Gameplay artwork remains on Canvas 2D.

## Reproduction

```sh
npm test
npm run test:browser
npm run format:check
npm run extract:tables
npm run extract:interface
npm run extract:behaviors
npm run extract:goals
npm run extract:audio
npm run extract:startup
```

Extractors verify the patched executable hash and read data only. They never execute the Windows
binary. `extract:behaviors` and `extract:goals` also group original pseudocode into provenance files
under `disasm/`. Raw Ghidra exports are preserved. The browser does not need `disasm/` or an EXE.
