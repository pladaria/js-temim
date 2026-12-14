import { POSITION_SCALE } from './atmosphere.mjs';
import { PartType } from './parts.mjs';
import { compatibleSurfaceAngles } from './collisions.mjs';
import { cosine, extendEndpoint, sine } from './math.mjs';

// A fine impact can select the mover's facet just beyond a ramp tip, while a native
// sweep still crosses the inclined face. Sample only the missing horizontal drift;
// collision positions and the original impulse calculation remain unchanged.
export function inclineImpactAngle(body, timeScale) {
    const contact = body.contact;
    const target = contact?.target;
    if (
        timeScale >= 1 ||
        !contact ||
        body.rolling ||
        target.dynamic ||
        target.part.type !== PartType.INCLINE ||
        contact.borderIndex !== 0 ||
        !body.border.length
    )
        return contact?.angle;
    const face = target.border[0],
        end = face?.end ?? target.border[1];
    if (!face || !end || face.angle === contact.angle) return contact.angle;
    const normalX = sine(face.angle),
        normalY = cosine(face.angle);
    if (body.velocityX * normalX + body.velocityY * normalY <= 0) return contact.angle;
    const vertex = body.border.reduce((best, point) =>
        point.x * normalX + point.y * normalY > best.x * normalX + best.y * normalY ? point : best,
    );
    const span = extendEndpoint({ x1: face.x, y1: face.y, x2: end.x, y2: end.y });
    const left = target.x + Math.min(span.x1, span.x2);
    const right = target.x + Math.max(span.x1, span.x2);
    const supportX = body.x + vertex.x;
    const sampledX = supportX + (body.velocityX * (1 - timeScale)) / POSITION_SCALE;
    const entersLeft = supportX < left && sampledX >= left && body.velocityX > 0;
    const entersRight = supportX > right && sampledX <= right && body.velocityX < 0;
    return entersLeft || entersRight ? face.angle : contact.angle;
}

// A subdivided sweep can select the ball's corner at a joined floor/ramp endpoint.
// Preserve the original compatible support face when the native footprint enters that ramp.
export function inclineTransitionAngle(body, previous, timeScale) {
    const contact = body.contact;
    const target = contact?.target;
    if (
        timeScale >= 1 ||
        !contact ||
        body.rolling ||
        !previous ||
        previous.target === target ||
        previous.target.dynamic ||
        target.dynamic ||
        target.part.type !== PartType.INCLINE ||
        contact.borderIndex !== 0
    )
        return null;
    const face = target.border[0];
    const end = face?.end ?? target.border[1];
    const old = previous.target.border[previous.borderIndex];
    const oldEnd =
        old?.end ??
        previous.target.border[(previous.borderIndex + 1) % previous.target.border.length];
    if (
        !face ||
        !end ||
        !old ||
        !oldEnd ||
        !compatibleSurfaceAngles(face.angle, previous.angle) ||
        compatibleSurfaceAngles(contact.angle, previous.angle)
    )
        return null;
    const joins = [face, end].some((point) =>
        [old, oldEnd].some(
            (prior) =>
                Math.abs(target.x + point.x - previous.target.x - prior.x) <= 1 &&
                Math.abs(target.y + point.y - previous.target.y - prior.y) <= 1,
        ),
    );
    if (!joins) return null;
    const normalX = sine(face.angle),
        normalY = cosine(face.angle);
    const vertex = body.border.reduce((best, point) =>
        point.x * normalX + point.y * normalY > best.x * normalX + best.y * normalY ? point : best,
    );
    const span = extendEndpoint({ x1: face.x, y1: face.y, x2: end.x, y2: end.y });
    const left = target.x + Math.min(span.x1, span.x2);
    const right = target.x + Math.max(span.x1, span.x2);
    const supportX = body.x + vertex.x;
    const sampledX = supportX + (body.velocityX * (1 - timeScale)) / POSITION_SCALE;
    if (supportX < left || supportX > right || sampledX < left || sampledX > right) return null;
    return face.angle;
}
