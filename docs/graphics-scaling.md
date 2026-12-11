# Graphics scaling

The gear menu's Graphics section selects an algorithm from
[src/graphics/scaling/algorithms.mjs](../src/graphics/scaling/algorithms.mjs). xBRZ 4× is the
default; `configuration.scalingAlgorithm` sets the initial choice, and a saved preference takes
precedence.

Each algorithm accepts an immutable `{ width, height, rgba }` image and returns the same structure
at its output resolution. Adding an algorithm and its translated label to the registry exposes it in
the existing selector. Rendering uses the returned dimensions; it does not assume a scale of four.

`RasterCache` crops each atlas frame before filtering, then builds its Canvas surface on first use.
Repeated draws, mirrored sprites and resource aliases reuse that surface. Switching algorithms keeps
the existing variants, so switching back does not repeat the conversion. Prepared interface plaques
and cursor masks use the same cache. Weak keys tie cache lifetime to the source resources.

The scaler changes raster artwork only. Game coordinates, collision geometry, hit areas and physics
remain in their original units. Canvas text is drawn separately at the configured backing
resolution. Dynamically rasterized ropes, belts and other procedural drawing keep their existing
drawing rules.

The xBRZ 4× option uses xBRZ 1.9's default thresholds, ARGB interpolation and unbuffered color
distance calculation, without its 64 MiB lookup table. Transparent palette colors are canonicalized
and each frame's boundary is clamped to keep opaque tiles seamless. Reference tests compare output
against the original C++ scaler with duplicated border padding, including opaque, transparent and
partially transparent images. See its
[upstream and adaptation notice](../src/vendor/xbrz-NOTICE.txt).

Unknown saved algorithm IDs fall back to the configured default. A saved `original` choice remains
valid and continues to disable filtering.

The speaker-wave exception first assembles all visible wave frames at their original coordinates
into a single 48×28 image. That complete image is scaled once, then its already-scaled upper half is
reflected vertically to replace the lower half. Both the native group and the derived images are
cached per volume level. The source assets and other controls stay unchanged; choosing original
pixels draws the native group without mirroring.
