import { signed } from '../game/math.mjs';

// Pixel output for TEMIM's one-pixel GDI pens (1040:02a8).
// GDI includes the first point and excludes the last; midpoint ties favor top/left.
// Pixel clipping happens after stepping, so it never restarts the line's error term.
export function rasterLine(x1, y1, x2, y2, plot) {
    const dx = Math.abs(x2 - x1);
    const dy = Math.abs(y2 - y1);
    const stepX = x1 < x2 ? 1 : -1;
    const stepY = y1 < y2 ? 1 : -1;
    const horizontal = dx >= dy;
    const major = horizontal ? dx : dy;
    const minor = horizontal ? dy : dx;
    const minorStep = horizontal ? stepY : stepX;
    let error = minor * 2 - major;
    for (let index = 0; index < major; index++) {
        plot(x1, y1, index);
        if (error > 0 || (error === 0 && minorStep < 0)) {
            if (horizontal) y1 += stepY;
            else x1 += stepX;
            error -= major * 2;
        }
        if (horizontal) x1 += stepX;
        else y1 += stepY;
        error += minor * 2;
    }
}

// 1060:2215: quadratic forward differences, 16 steps, eight fractional bits.
// Each distinct pair is a separate GDI Polyline call, including its endpoint rule.
export function ropeCurve(x1, y1, x2, y2, sag, line) {
    const controlX = signed(x1 + x2) >> 1;
    const controlY = signed((signed(y1 + y2) >> 1) + sag);
    const secondX = x2 + x1 - controlX * 2;
    const secondY = y2 + y1 - controlY * 2;
    const firstX = (controlX - x1) << 5;
    const firstY = (controlY - y1) << 5;
    let fixedX = x1 << 8;
    let fixedY = y1 << 8;
    let previousX = x1;
    let previousY = y1;
    for (let index = 0; index <= 16; index++) {
        const x = signed(fixedX >> 8);
        const y = signed(fixedY >> 8);
        if (x !== previousX || y !== previousY) {
            line(previousX, previousY, x, y);
            previousX = x;
            previousY = y;
        }
        fixedX = (fixedX + firstX + Math.imul(index * 2 + 1, secondX)) | 0;
        fixedY = (fixedY + firstY + Math.imul(index * 2 + 1, secondY)) | 0;
    }
}

// Solid integer polygons used by the magnifier's GDI POLYGON call (1040:0404).
// Fill scanlines in alternate mode, then apply the same one-pixel pen as other lines.
export function rasterPolygon(points, plot) {
    if (points.length < 3) return;
    const top = Math.min(...points.map((point) => point.y));
    const bottom = Math.max(...points.map((point) => point.y));
    for (let y = top; y < bottom; y++) {
        const crossings = [];
        for (let index = 0; index < points.length; index++) {
            const first = points[index];
            const last = points[(index + 1) % points.length];
            if ((first.y <= y && y < last.y) || (last.y <= y && y < first.y))
                crossings.push(first.x + ((y - first.y) * (last.x - first.x)) / (last.y - first.y));
        }
        crossings.sort((a, b) => a - b);
        for (let index = 0; index + 1 < crossings.length; index += 2)
            for (let x = Math.ceil(crossings[index]); x < Math.ceil(crossings[index + 1]); x++)
                plot(x, y);
    }
    points.forEach((point, index) => {
        const next = points[(index + 1) % points.length];
        rasterLine(point.x, point.y, next.x, next.y, plot);
    });
}
