# Part images and collision geometry

Reference: the supplied Windows TEMIM 1.02 executable, SHA-256
`891c57fc6242a155b865def9c17a2b6d8940ca443d67ae993bd64b66b8cabbb3`. The audit compares the original
disassembly and data tables for all 66 part types. It is not a comparison with a running Win16
executable.

## Original rules

- `1078:00f2` copies defaults from segment 30 and the collision-vertex count from segment 31, record
  offset `+0x1e`. Factory callbacks can specialize the polygon afterwards.
- `10a8:25d9` explicitly gives belts (8) and ropes (10) zero width and height. Resizable pieces use
  their configured dimensions; other pieces use their per-state size table or loaded image. A
  missing image pointer gives zero dimensions.
- Severed rope endpoints (49), created by `1078:0f7b`, have zero default dimensions and no image
  loaded by the cutting routine. Their update/reset callbacks are empty; rope physics still moves
  them. `1060:2d4d..2da4` also omits knots on these endpoints and pulleys.
- `1078:020b..020f` copies resolved initial dimensions into the base dimensions after the factory
  calls the size resolver. Runtime-created parts must follow that same ordering.
- `1050:0373..037a` skips targets without a collision-buffer pointer. The zero-vertex types are
  pulley, belt, rope, eye hook, light bulb, magnifying glass, solar panels, explosion, severed rope
  and Mel's house. These can be visible or participate in callbacks without a physical outline.
- Electric motor reset `1068:0248` copies five vertices from DS:`0cb2` or DS:`0cbc`, selected by
  horizontal orientation. Light switch reset `1070:008c` computes four normals, then exposes only
  the first edge by setting its vertex count to one.

## Port behavior

`updatePartSize` is shared by the editor and simulation. Belts, ropes and severed endpoints retain
zero dimensions without requesting an image size. Tiled dimensions remain editable, including wall
fragments shortened by an explosion. Ordinary animated parts still use their original size tables
and image dimensions.

The VGA mapping intentionally aliases logical types 8/9 to resource 1008 and types 49/50 to
resource 1048. Belts are drawn as lines and severed endpoints have no sprite, so those aliases must
never produce basketball or motor images for the connection records. Rope resource 1009 remains
available for the separately drawn knot image.

A zero default size is not a general invisibility rule. In particular, a new explosion acquires its
72x61 image while retaining zero collision vertices. Projectiles and effects also receive their
resolved base dimensions when spawned. New fragments keep the original part's configuration.

The original electric-motor polygons are included in `collision-borders.mjs`; both orientations now
participate in physical collisions. The extracted `collisionVertexCount` makes absence of geometry
explicit, rather than inferring it from an image's dimensions.

## Switch lever contacts

`1070:008c` retains a four-point buffer even after setting the active edge count to one. The forward
sweep reads point 1 at `1050:05a1`, and the reverse sweep advances to it at `1050:09a8`, before
checking that count. This represents an open segment, not a closed one-point polygon. Point 1 also
retains its own normal from the four-point calculation. The placement intersection routine reads the
same endpoint at `10a8:05c0` and `10a8:0644`.

The port stores that endpoint explicitly on the single active edge. Both sweep passes and other
edge-intersection consumers preserve it. Previously the first point connected to itself, producing a
degenerate contact that could trap a ball without moving the lever or miss the lever entirely.

The contact callback remains faithful to `1070:0000`: it changes the lever only for the matching
impact direction, suppresses the ordinary bounce, and supplies power while displaced from its
initial state. Both sockets receive that power through `1070:0103`. In level 11 the baseball must
pass the initially raised lever on its way down and strike it on the rebound from the trampoline;
the cannonball depresses the initially lowered lever on its descent.

## Rope support and bucket friction

`1080:17de..1828` rechecks collisions after a rope constraint. If the rope did not reposition the
part, it saves the contact pointer and left/right support bytes, clears only the pointer, and runs a
second independent sweep. If that sweep finds no contact, it restores the saved pointer and support
bytes. The earlier collision/resting flag bits are not cleared on this path.

The port shares this sequence between both physics modes. Restoring only the pointer loses the
support sides and resting state: a flat brick surface can then be treated as an unsupported edge,
causing a spurious sideways bounce and preventing normal friction.

The friction values remain original: bucket 48, brick 24. `1090:033f` selects their maximum and adds
32 for the bucket's factory flag from `1078:0770`. On a flat, fully supported surface at the normal
atmosphere, this subtracts `floor(271 * 48 / 256) + 32 = 82` velocity units per original update. The
experimental mode scales that decrement with its shorter step; neither mode increases the material
coefficients.

## Validation

All pre-existing extracted part fields matched the executable across all 66 records before the audit
added the original vertex counts. The extraction scripts include those counts and the motor polygons
for regeneration.

`part-geometry.test.mjs` checks every initial outline against the original counts, including the
switch exception; zero-size editor/runtime connections; visible explosions; spawned base sizes; VGA
resource aliases; and a falling ball hitting the motor in both orientations. `severed-rope.test.mjs`
exercises both cuts in level 9 in both physics modes, including dimensions, render commands, rope
segments and hit detection. Existing resource tests run all supplied machines and restore their
designs, and the collision oracle covers 3,000 polygon sweeps plus 1,200 open switch segments.

`bucket-friction.test.mjs` verifies the original friction decrement, retains support during rope
rechecks, allows support to disappear when a taut rope lifts the bucket, and confirms that all three
level-9 buckets land and remain at rest after both cuts in both physics modes.

`light-switch.test.mjs` verifies the original endpoints and normals, placement intersections,
directional contacts with four ball types, uninterrupted movement, both power sockets and removal of
power when the lever returns. It also completes level 11 with all three fans powered and checks that
stopping restores the design. These checks cover both physics modes.
