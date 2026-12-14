// SPDX-License-Identifier: GPL-3.0-or-later
// TEMIM 1050:* reconstruction, cross-checked with OpenTIM's GPL-licensed C analysis.
import { COLLISION_BORDERS } from '../data/collision-borders.mjs';
import { Appearance, PartType, TILED_TYPES, partDefinition } from './parts.mjs';
import {
    between,
    cosine,
    direction,
    extendEndpoint,
    intersection,
    quadrant,
    signed,
    sine,
    word,
} from './math.mjs';

const OUTWARD_X = [0, -1, 0, 1];
const OUTWARD_Y = [-1, 0, 1, 0];

export function collisionBorder(part) {
    // 1078:00f2 copies the original vertex count; 1050:0373 skips a null border pointer.
    // Visible helpers and effects with zero vertices must not acquire a default rectangle.
    if (partDefinition(part.type).collisionVertexCount === 0) return [];
    // Two supplied puzzles contain zero-width inclines with state -1 and height -2.
    // Preserve those records; their empty rectangles do not supply a collision surface.
    if (part.width <= 0 || part.height <= 0) return [];
    let points;
    const table = COLLISION_BORDERS[part.type];
    if (table) {
        const flipped = part.appearance & Appearance.FLIP_X ? 1 : 0;
        let shape = 0;
        let group = 0;
        switch (table.selection) {
            case 'flip-x':
                shape = flipped;
                break;
            case 'state-flip-x':
                group = flipped;
                shape = part.type === PartType.BOXING_GLOVE ? Math.min(1, part.state) : part.state;
                break;
            case 'state':
                shape = part.state;
                break;
            case 'switch':
                shape = part.state < 4 ? 0 : 1;
                break;
            case 'mel':
                shape = part.state === 30 ? 1 : 0;
                break;
            case 'title':
                shape = part.state === 0 ? 0 : 1;
                break;
        }
        points = table.shapes[group]?.[shape];
        if (!points) throw new RangeError(`Unrecognized polygon state ${part.type}:${part.state}`);
    }
    if (!points)
        switch (part.type) {
            case PartType.BOWLING_BALL:
            case PartType.BASKETBALL:
                points = [
                    [8, 0],
                    [23, 0],
                    [31, 8],
                    [31, 23],
                    [23, 31],
                    [8, 31],
                    [0, 23],
                    [0, 8],
                ];
                break;
            case PartType.BASEBALL:
            case PartType.TENNIS_BALL:
                points = [
                    [3, 0],
                    [11, 0],
                    [14, 4],
                    [14, 10],
                    [11, 14],
                    [3, 14],
                    [0, 10],
                    [0, 4],
                ];
                break;
            case PartType.CANNONBALL:
            case PartType.SUPER_BALL:
            case PartType.EIGHT_BALL:
                points = [
                    [7, 0],
                    [15, 0],
                    [22, 8],
                    [22, 15],
                    [14, 22],
                    [8, 22],
                    [0, 15],
                    [0, 8],
                ];
                break;
            case PartType.TITLE_THE_EVEN_MORE:
                points =
                    part.state === 1
                        ? [
                              [0, 0],
                              [0, 0],
                              [0, 0],
                              [0, 0],
                          ]
                        : [
                              [0, 0],
                              [84, 0],
                              [84, (part.height - 1) & 255],
                              [0, (part.height - 1) & 255],
                          ];
                break;
            case PartType.CREDITS: {
                const left = part.state === 0 ? 110 : 0;
                const top = part.state === 8 ? 10 : 0;
                const right =
                    part.state === 0 ? 111 : part.state === 8 ? 105 : (part.width - 1) & 255;
                const bottom = part.state === 0 ? 1 : (part.height - 1) & 255;
                points = [
                    [left, top],
                    [right, top],
                    [right, bottom],
                    [left, bottom],
                ];
                break;
            }
            case PartType.GEAR:
                points = [
                    [8, 0],
                    [23, 0],
                    [31, 8],
                    [31, 23],
                    [23, 31],
                    [8, 31],
                    [0, 23],
                    [0, 8],
                ];
                break;
            case PartType.CONVEYOR:
            case PartType.MOUSE_MOTOR:
                points = [
                    [0, 0],
                    [part.width & 255, 0],
                    [part.width & 255, part.height & 255],
                    [0, part.height & 255],
                ];
                break;
            case PartType.TRAMPOLINE:
                points = [
                    [0, 11],
                    [47, 11],
                    [47, 27],
                    [0, 27],
                ];
                break;
            case PartType.JACK_IN_THE_BOX:
                points = [
                    [0, 0],
                    [31, 0],
                    [31, 31],
                    [0, 31],
                ];
                break;
            case PartType.GENERATOR:
                points = [
                    [21, 0],
                    [71, 0],
                    [71, 31],
                    [21, 31],
                ];
                break;
            case PartType.ROCKET:
                points = [
                    [4, 0],
                    [10, 0],
                    [14, 51],
                    [0, 51],
                ];
                break;
            case PartType.WINDMILL:
                points = [
                    [8, 47],
                    [18, 17],
                    [28, 47],
                ];
                break;
            case PartType.MORT_THE_MOUSE:
                points = [
                    [0, 6],
                    [12, 0],
                    [23, 6],
                    [23, 10],
                    [0, 10],
                ];
                break;
            case PartType.CANDLE:
                points = [
                    [8, 31],
                    [14, 22],
                    [21, 31],
                ];
                break;
            case PartType.CAGE:
                points = [
                    [0, 24],
                    [19, 0],
                    [25, 0],
                    [45, 24],
                    [45, 63],
                    [43, 63],
                    [43, 26],
                    [34, 16],
                    [11, 16],
                    [2, 26],
                    [2, 63],
                    [0, 63],
                ];
                break;
            case PartType.BUCKET:
                points = [
                    [0, 19],
                    [10, 40],
                    [25, 40],
                    [36, 20],
                    [27, 47],
                    [8, 47],
                ];
                break;
            case PartType.CHEESE:
                points = [
                    [0, 4],
                    [7, 0],
                    [15, 0],
                    [27, 7],
                    [27, 17],
                    [0, 15],
                ];
                break;
            case PartType.NAIL:
                points = [
                    [0, 0],
                    [12, 0],
                    [6, 16],
                ];
                break;
            case PartType.INCLINE: {
                const right = part.width - 1;
                points =
                    part.appearance & Appearance.FLIP_X
                        ? [
                              [0, 15],
                              [right, 0],
                              [right, 16],
                              [0, 31],
                          ]
                        : [
                              [0, 0],
                              [right, 15],
                              [right, 31],
                              [0, 16],
                          ];
                break;
            }
            default:
                if (!TILED_TYPES.has(part.type)) return [];
                points = [
                    [0, 0],
                    [part.width - 1, 0],
                    [part.width - 1, part.height - 1],
                    [0, part.height - 1],
                ];
        }
    if (part.type === PartType.BOB_THE_FISH && part.state >= 11)
        points = [
            [8, 47],
            [24, 44],
            [39, 47],
        ];
    const border = points.map(([x, y], index) => {
        const [nextX, nextY] = points[(index + 1) % points.length];
        const edge = extendEndpoint({ x1: x, y1: y, x2: nextX, y2: nextY });
        return { x, y, angle: word(0xc000 - direction(edge.x2 - x, edge.y2 - y)) };
    });
    // 1070:008c exposes one edge after calculating all four normals. Both sweeps still
    // read its second endpoint (1050:05a1 / 09a8); it must not close onto itself.
    return part.type === PartType.LIGHT_SWITCH ? [{ ...border[0], end: border[1] }] : border;
}

// 10a8:03ac. These interactions use callbacks rather than physical collisions.
export function ignoresPhysicalContact(first, second) {
    const low = Math.min(first.type, second.type);
    const high = Math.max(first.type, second.type);
    return (
        (low === PartType.POKEY_THE_CAT && high === PartType.MORT_THE_MOUSE) ||
        (low === PartType.MORT_THE_MOUSE && high === PartType.CHEESE) ||
        (low === PartType.MEL_SCHLEMMING &&
            [PartType.MEL_SCHLEMMING, PartType.MEL_S_HOUSE].includes(high))
    );
}

function movementAngle(body) {
    return direction(body.previousX - body.x, body.y - body.previousY);
}

// 1050:00f0 retains a compatible prior contact when moving along a surface.
function followsPrevious(context, angle) {
    return !!context.previous && compatibleSurfaceAngles(angle, context.previous.angle);
}

export function compatibleSurfaceAngles(angle, previousAngle) {
    if (quadrant(angle) !== quadrant(previousAngle)) return false;
    let first = word(angle + 0x2000);
    let second = word(previousAngle + 0x2000);
    const valid = () =>
        signed(first) >= 0 &&
        signed(first) <= 0x4000 &&
        signed(second) >= 0 &&
        signed(second) <= 0x4000;
    if (!valid()) {
        first = word(angle + 0xa000);
        second = word(previousAngle + 0xa000);
        if (!valid()) return false;
    }
    return (
        angle === previousAngle ||
        first === 0x2000 ||
        second === 0x2000 ||
        (signed(first) < 0x2000 && signed(second) < 0x2000) ||
        (signed(first) > 0x2000 && signed(second) > 0x2000)
    );
}

function overlaps(body, target, inclusive = false) {
    const dx = body.x - body.previousX;
    const dy = body.y - body.previousY;
    const left = Math.min(body.previousX, body.x);
    const top = Math.min(body.previousY, body.y);
    const right = body.x + body.part.width + Math.abs(dx);
    const bottom = body.y + body.part.height + Math.abs(dy);
    if (inclusive)
        return (
            target.x <= right &&
            left <= target.x + target.part.width &&
            target.y <= bottom &&
            top <= target.y + target.part.height
        );
    return (
        target.x < right &&
        left < target.x + target.part.width &&
        target.y < bottom &&
        top < target.y + target.part.height
    );
}

function contactSides(context, edge, centerX) {
    if (between(centerX, edge.x1, edge.x2)) {
        context.left = true;
        context.right = true;
    }
    if (edge.x1 < edge.x2) {
        if (centerX >= edge.x1) context.left = true;
        else context.right = true;
    } else if (centerX < edge.x2) context.left = true;
    else context.right = true;
}

// Fine sweeps can cross a ramp vertex only because of the pixel grid or support probe.
// Preserve native rolling contacts, but reject a new impact whose sampled normal velocity
// points away from the ramp. Other mechanisms retain their original contact rules.
function separatesFromIncline(context, target, angle) {
    if (
        !context.nativeSampleOffset ||
        (context.previous?.target !== target && context.recentContact?.target !== target) ||
        target.dynamic ||
        target.part.type !== PartType.INCLINE ||
        (context.wasRolling && followsPrevious(context, angle))
    )
        return false;
    const body = context.body;
    const sampledY = body.velocityY + body.environment.acceleration * context.nativeSampleOffset;
    return body.velocityX * sine(angle) + sampledY * cosine(angle) < 0;
}

// The two original sweep passes differ by which polygon supplies edges and vertices.
// This shared implementation preserves the pass order and the one-pixel edge displacement.
function sweepVertices(context, target, reverse) {
    const body = context.body;
    const owner = reverse ? body : target;
    const visitor = reverse ? target : body;
    const edges = owner.border;
    const vertices = visitor.border;
    if (!edges.length || !vertices.length) return false;
    const firstX = owner.x + edges[0].x;
    const firstY = owner.y + edges[0].y;
    let startX = firstX;
    let startY = firstY;
    let found = false;
    for (let edgeIndex = 0; edgeIndex < edges.length; edgeIndex++) {
        const edge = edges[edgeIndex];
        const nextEdge = edge.end ?? edges[(edgeIndex + 1) % edges.length];
        const endX = owner.x + nextEdge.x;
        const endY = owner.y + nextEdge.y;
        const approach = word(context.movement - edge.angle);
        const visible = reverse
            ? approach !== 0x4000 && signed(approach + 0xc000) >= 0
            : approach !== 0xc000 && signed(approach + 0x4000) >= 0;
        if (visible) {
            for (let step = 1; step <= vertices.length; step++) {
                const vertexIndex = step % vertices.length;
                const previous = vertices[(vertexIndex + vertices.length - 1) % vertices.length];
                const vertex = previous.end ?? vertices[vertexIndex];
                const approachPrevious = word(previous.angle - edge.angle + 0x8000);
                const approachNext = word(vertex.angle - edge.angle);
                if (
                    !(signed(approachPrevious) >= 0 || approachPrevious === 0x8000) ||
                    !(approachNext === 0x8000 || signed(approachNext + 0x8000) < 0)
                )
                    continue;
                const dx = body.x - body.previousX;
                const dy = body.y - body.previousY;
                if (!dx && !dy) continue;
                let path;
                if (reverse) {
                    const x = target.x + vertex.x - startX;
                    const y = target.y + vertex.y - startY;
                    path = { x1: x + dx, y1: y + dy, x2: x, y2: y };
                } else {
                    const x = body.previousX + vertex.x - startX;
                    const y = body.previousY + vertex.y - startY;
                    path = { x1: x, y1: y, x2: x + dx, y2: y + dy };
                }
                const line = extendEndpoint({ x1: 0, y1: 0, x2: endX - startX, y2: endY - startY });
                let point = intersection(path, line);
                if (!point.intersects || (point.x === line.x2 && point.y === line.y2)) continue;
                const angle = word(edge.angle + (reverse ? 0x8000 : 0));
                if (separatesFromIncline(context, target, angle)) continue;
                const q = quadrant(angle);
                const sign = reverse ? -1 : 1;
                const shifted = {
                    x1: OUTWARD_X[q] * sign,
                    y1: OUTWARD_Y[q] * sign,
                    x2: line.x2 + OUTWARD_X[q] * sign,
                    y2: line.y2 + OUTWARD_Y[q] * sign,
                };
                const centerX = body.x + (body.part.designWidth >> 1) - startX;
                if (followsPrevious(context, angle)) {
                    const denominator = -(shifted.x2 - shifted.x1);
                    if (!denominator) {
                        body.x = body.previousX;
                        body.y = body.previousY;
                    } else {
                        const numerator = signed(
                            (shifted.y2 - shifted.y1) * shifted.x1 -
                                (shifted.x2 - shifted.x1) * shifted.y1,
                        );
                        point.y = signed(
                            Math.trunc(
                                (numerator - (shifted.y2 - shifted.y1) * path.x2) / denominator,
                            ),
                        );
                        body.y += (point.y - path.y2) * sign;
                    }
                } else {
                    point = intersection(path, shifted);
                    if (point.intersects) {
                        body.x += (point.x - path.x2) * sign;
                        body.y += (point.y - path.y2) * sign;
                    } else {
                        body.x = body.previousX;
                        body.y = body.previousY;
                    }
                }
                context.contact = {
                    target,
                    angle,
                    borderIndex: reverse
                        ? (vertexIndex + vertices.length - 1) % vertices.length
                        : edgeIndex,
                };
                if (reverse) {
                    if (endX < startX) {
                        if (point.x < centerX) context.left = true;
                        else context.right = true;
                    } else if (point.x < centerX) context.right = true;
                    else context.left = true;
                } else
                    contactSides(context, shifted, body.x + (body.part.designWidth >> 1) - startX);
                found = true;
            }
        }
        startX = endX;
        startY = endY;
    }
    return found;
}

// 1050:02db. Targets follow the original static-then-moving list order.
export function detectContacts(body, targets, recentContact = null, nativeSampleOffset = 0) {
    const retainedContact = body.contact;
    const previousFor = (target) => {
        if (retainedContact) return retainedContact;
        // Fine updates can briefly leave one static support before touching the next.
        // History classifies that transition; it never creates a contact across empty space
        // or turns another impact on the same surface into rolling.
        if (
            !target ||
            !recentContact ||
            target.dynamic ||
            recentContact.target.dynamic ||
            target === recentContact.target
        )
            return null;
        return recentContact;
    };
    const context = {
        body,
        nativeSampleOffset,
        recentContact,
        wasRolling: body.rolling,
        previous: body.contact,
        contact: null,
        movement: movementAngle(body),
        left: false,
        right: false,
    };
    const previous = body.contact?.target;
    const check = (target, retained) => {
        if (
            target === body ||
            // 1050:02db calls 1090:158b for the retained target and every new candidate.
            (body.part.type === PartType.BUCKET && body.contents?.includes(target)) ||
            !target.border.length ||
            ignoresPhysicalContact(body.part, target.part) ||
            target.part.appearance & Appearance.HIDDEN
        )
            return;
        context.previous = previousFor(target);
        if (overlaps(body, target) && sweepVertices(context, target, false)) {
            context.movement = movementAngle(body);
        }
        if (overlaps(body, target, !retained) && sweepVertices(context, target, true)) {
            context.movement = movementAngle(body);
        }
    };
    if (previous) check(previous, true);
    for (const target of targets) if (target !== previous) check(target, false);
    body.contact = context.contact;
    body.contactLeft = context.left;
    body.contactRight = context.right;
    context.previous = previousFor(context.contact?.target);
    body.rolling = !!context.contact && followsPrevious(context, context.contact.angle);
    body.part.flags &= 0xfff8;
    if (context.contact) {
        const target = context.contact.target;
        const moving =
            target.part.type === PartType.EIGHT_BALL ||
            (target.dynamic &&
                !(body.part.appearance & 0x8000) &&
                !(target.part.appearance & 0x8000));
        body.part.flags |= moving ? 4 : 2;
        if (body.rolling) body.part.flags |= 1;
    }
    return body.contact;
}
