# Connection rasterization

Primary reference: the supplied Windows 1.02 executable, using the same verified hash as the
[interface reference](interface-reference.md). Draw parameters were checked against the assembly,
since the decompiler loses several arguments and aliases temporary variables across calls.

- `1040:02a8` calls GDI `Polyline` with two points and a one-pixel indexed pen. The starting point
  is included; the final point is excluded. It clips pixels without restarting the line.
- `10a8:166a` selects opposite wheel-box edges using the dominant displacement axis. Equal
  displacements use the horizontal case. `1060:2052` draws the two black segments; it does not
  calculate circle tangents. `10a8:4913..491a` resolves the belt endpoints when resetting the
  machine. `10a8:222d..225c` refreshes them during editing, but not during simulation. Belt anchors
  therefore stay on the jack-in-the-box crank when its sprite expands upward; rope endpoints
  continue to follow their animated attachment coordinates.
- `10a8:176f`, `1060:2ba1` follow the first endpoint's selected link, pulley link 0 and the final
  endpoint. Pulley slot 0 receives the rope and slot 1 leaves it. Normal endpoints use rendered
  attachment coordinates. Rope lines use DS palette entry 6 with no surrounding black stroke.
- `1060:2d4d..2da4` draws logical shape 10, frame 0, at endpoint minus (5, 2). It omits knots on
  pulleys, severed ends and preview drawings.
- `10a8:396f/3b05` use the game's integer length estimate and separate lengths for the first and
  last spans. Design mode refreshes those lengths. Runtime holds them while endpoints move.
- `1060:2443/2215` uses a quadratic curve only when slack exceeds four. Its control point is the
  signed midpoint plus slack in Y. Forward differences use eight fractional bits and 16
  subdivisions, drawing each distinct sample pair as a separate line.
- `1068:0b0c/0b1b` and `0d9f/0dae` select palette entry 10 (green) for a valid connection target, or
  12 (red) otherwise. `1068:04d8..0503` draws the temporary cursor-to-anchor line with that color.
  Attached rope spans remain yellow; completed belts remain black. Before the first attachment, the
  port carries the original drawer icon beside the cursor.
- Both connection renderers project endpoint coordinates before drawing in previews, using a signed
  product shifted right by ten. The original slack value remains unscaled.

The port always uses the curved path when slack is positive, including slack of one to four pixels.
Only taut segments are drawn straight. The original fast-rope menu option is omitted.

With connection antialiasing disabled, `src/graphics/raster.mjs` emits opaque integer pixels with
GDI's top/left midpoint tie rule. Canvas fills individual pixels and copies the original knot
bitmap. Existing sprite images still use `drawImage`.

The Graphics menu offers optional rope and belt antialiasing, saved as
`preferences.ropeAntialiasing`. `configuration.ropeAntialiasing` sets its initial value, which
defaults to true. This mode traces the same endpoints and fixed-point curve samples as a continuous
Canvas path, centered on the original pixels with a one-game-pixel stroke. Canvas smooths its edges
at the backing resolution. It also applies to previews and pending connection lines while editing.
The stored preference key stays unchanged. Knot sprites, connection lengths and physics retain their
existing behavior.

The Windows executable delegates final pixel selection to GDI and its display driver. Reference
material: [GDI lines](https://learn.microsoft.com/en-us/windows/win32/gdi/lines), the
[Windows 3.1 driver notes](https://dos-help.soulsphere.org/ddag31qh.hlp/dispoutput.html) and
[Wine GDI](https://github.com/wine-mirror/wine/blob/master/dlls/win32u/dibdrv/objects.c). The
JavaScript implementation follows the GDI coverage rules; comparison against a specific original
Windows 3.1 display driver remains pending.

`test/graphics.test.mjs` checks every octant, endpoint exclusion, negative coordinates, clipping,
the quadratic equation, original knot placement, preview quantization and all 77 connected ropes and
50 belts in the supplied puzzles (43 ropes pass through pulleys). The browser check also reads
canvas pixels to verify opaque palette colors after preview rasterization.

Rope/belt dynamics and connection editing now have native implementations in `src/game/`.
`1060:3302` also draws the magnifier's original yellow triangle, using integer polygon output.
Contained candles and rockets retain the bucket's sprite clipping plane. Text rasterization and
selection pen coverage still require comparison with an original GDI driver; see the
[validation notes](port-status.md).
