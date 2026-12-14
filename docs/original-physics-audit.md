# Original physics reference

This audit uses patched Windows TEMIM 1.02, SHA-256
`891c57fc6242a155b865def9c17a2b6d8940ca443d67ae993bd64b66b8cabbb3`. The comparison criterion is
equivalence with its game routines. The original source files, recovered executable, NE segments and
all 2561 trigonometric table values were checked.

## Audited 18 Hz path

| Original routines          | JavaScript rule checked                                              | Verification                                                            |
| -------------------------- | -------------------------------------------------------------------- | ----------------------------------------------------------------------- |
| `1080:1464/1777`           | Mechanism order, acceleration, collision passes and rope recheck     | Source comparison; scene and mechanism fixtures                         |
| `1090:012d/01b0/0240`      | Signed velocity limits, loaded-mass force and 9-bit positions        | Assembly comparison; native bucket motion samples                       |
| `1050:00f0/02db/0550/08fe` | Support continuity, candidate order, both polygon sweeps and normals | Independent C oracle: 4200 sweeps plus two endpoint frames              |
| `1090:033f/0644`           | Rolling, friction, elasticity, edge adjustment and fraction snapping | Assembly-derived C oracle: 2400 states plus explicit endpoint responses |
| `1090:1480/158b/15c8`      | Bucket collection, directional collision exclusion and carrying      | Source comparison; bucket load and containment fixtures                 |
| `10a8:3cc1/3c6d/45c6/45f8` | Weighted rope transfer, projection velocity and collected mass       | Assembly comparison; rope and bucket regression cases                   |
| `1048:0592`, `1080:1388`   | Cannonball and incline collision vertices                            | Extracted original outlines and orientation tests                       |

No discrepancy was found in the audited original-mode rules. Original mode uses the native integer
formulae and both sweep passes, including corner normals that differ from the inclined face. The
fine-step adjustments do not participate in this path. This establishes code equivalence for the
listed rules, rather than proving every interaction in all 160 puzzles.

### Puzzle 29 endpoint

The cannonball's native tick 128 begins at integer position `(353, 160)`, with fixed-point position
`(180928, 82129)`. After gravity, velocity is `(-1320, 2779)`. Integration proposes `(350, 165)`.
The original sweep against the 64-pixel incline at `(296, 168)` resolves to `(352, 161)`, edge 0,
normal 62992. Its rebound is `(-517, -451)`, with fixed-point position `(180224, 82943)`.

On the following tick the sweep resolves to `(350, 160)`, normal 57968 and rolling contact. The
resulting velocity is `(-356, -237)`; fractional X remains 179707 and Y snaps to 82431. Both
geometry frames match the C collision reference, including their edge index and side flags. The
response test preserves these explicit assembly-derived integer results.

## 60 Hz adjustments

Motion and collision resolution still run every fine step. Fine support probes retain the native
margin for subpixel ramp motion, but their extra distance can only retain the same support face. A
probe that finds another face, another object or no support is discarded and the actual movement is
swept again. It cannot accelerate falling or create an unrelated collision.

At an initial ramp-tip impact, the normal sampler checks the moving polygon's support vertex. It
retains the inclined-face normal only if the horizontal drift omitted by subdividing a native step
would bring that vertex into the original extended edge span. This changes neither collision
positions nor the original impulse formula. Receding vertices, distant corners, underside hits,
existing rolling contacts and full-size native steps keep their existing normals. Newly spawned
projectiles use their actual motion scale, including the native first-step allowance.

In the puzzle-29 endpoint fixture the fine rebound now travels left and upward with the same normal,
and both velocity components are within 64 native units of the original response. Bucket
acceleration and fixed-height descent remain checked separately from whole-level success. The
authored solution completes in both modes. Fine trajectories and the timing of grazing contacts
still differ; completion alone is not used as evidence of equivalence.
