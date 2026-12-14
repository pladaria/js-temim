import { RasterCache } from './scaling/cache.mjs';
import { reverseRope } from '../game/connection-order.mjs';
import { Appearance, PartType, TILED_TYPES, partDefinition, partOrigin } from '../game/parts.mjs';
import { ORIGINAL_INTERFACE } from '../data/interface.mjs';
import { rasterLine, ropeCurve, rasterPolygon } from './raster.mjs';
import { beltAnchor, beltSegments, ropeSegments, RopeLengths } from './connections.mjs';

export class SpriteRenderer {
    constructor(
        context,
        resources,
        { scalingAlgorithm = 'original', ropeAntialiasing = false, rasterCache = null } = {},
    ) {
        this.context = context;
        this.resources = resources;
        this.ropeAntialiasing = ropeAntialiasing;
        this.rasters = rasterCache ?? new RasterCache(scalingAlgorithm);
        this.mirroredImages = new WeakMap();
        this.ropeLengths = new RopeLengths((part) => this.attachmentOrigin(part));
    }

    surface(shape) {
        if (!shape.canvas) {
            const canvas = document.createElement('canvas');
            canvas.width = shape.bitmap.width;
            canvas.height = shape.bitmap.height;
            canvas
                .getContext('2d')
                .putImageData(new ImageData(shape.bitmap.rgba, canvas.width, canvas.height), 0, 0);
            shape.canvas = canvas;
        }
        return shape.canvas;
    }

    frame(
        type,
        frameIndex,
        x,
        y,
        {
            flipX = false,
            flipY = false,
            scale = 1,
            width = null,
            height = null,
            pixelSnap = true,
        } = {},
    ) {
        const shape = this.resources.shape(type);
        const frame = shape.frames[frameIndex];
        if (!frame) return false;
        width ??= frame.width * scale;
        height ??= frame.height * scale;
        if (width <= 0 || height <= 0) return false;
        const context = this.context;
        context.save();
        context.translate(
            (pixelSnap ? Math.round(x) : x) + (flipX ? width : 0),
            (pixelSnap ? Math.round(y) : y) + (flipY ? height : 0),
        );
        context.scale(flipX ? -1 : 1, flipY ? -1 : 1);
        context.drawImage(this.rasters.frame(shape, frameIndex), 0, 0, width, height);
        context.restore();
        return true;
    }

    // Speaker-wave exception: copy the already-filtered upper contour into the lower half.
    mirrorUpperHalf(source) {
        let image = this.mirroredImages.get(source);
        if (!image) {
            image = document.createElement('canvas');
            image.width = source.width;
            image.height = source.height;
            const context = image.getContext('2d');
            context.imageSmoothingEnabled = false;
            const upper = Math.ceil(source.height / 2);
            const lower = Math.floor(source.height / 2);
            context.drawImage(source, 0, 0, source.width, upper, 0, 0, source.width, upper);
            context.translate(0, source.height);
            context.scale(1, -1);
            context.drawImage(source, 0, 0, source.width, lower, 0, 0, source.width, lower);
            this.mirroredImages.set(source, image);
        }
        return image;
    }

    image(source, x, y) {
        this.context.drawImage(this.rasters.get(source), x, y, source.width, source.height);
    }

    frameRegion(type, index, region, x, y, width = region.width, height = region.height) {
        const shape = this.resources.shape(type);
        const frame = shape.frames[index];
        const image = this.rasters.frame(shape, index);
        const scaleX = image.width / frame.width;
        const scaleY = image.height / frame.height;
        this.context.drawImage(
            image,
            region.x * scaleX,
            region.y * scaleY,
            region.width * scaleX,
            region.height * scaleY,
            x,
            y,
            width,
            height,
        );
    }

    bounds(part) {
        if ([PartType.BELT, PartType.ROPE, PartType.SEVERED_ROPE].includes(part.type))
            return { x: part.x, y: part.y, width: 0, height: 0 };
        const definition = partDefinition(part.type);
        const frame = this.resources.shape(part.type).frames[part.state];
        const size = definition.sizes?.[part.state];
        if (definition.layers)
            return {
                x: part.x,
                y: part.y,
                width: size?.[0] ?? part.width,
                height: size?.[1] ?? part.height,
            };
        const offset = definition.offsets?.[part.state] ?? [0, 0];
        const width = TILED_TYPES.has(part.type)
            ? part.width
            : (size?.[0] ?? frame?.width ?? part.width);
        const height = TILED_TYPES.has(part.type)
            ? part.height
            : (size?.[1] ?? frame?.height ?? part.height);
        const x =
            part.x +
            (part.appearance & Appearance.FLIP_X
                ? (definition.offsets ? (part.baseWidth ?? part.width) - width : 0) - offset[0]
                : offset[0]);
        const y =
            part.y +
            (part.appearance & Appearance.FLIP_Y
                ? (definition.offsets ? (part.baseHeight ?? part.height) - height : 0) - offset[1]
                : offset[1]);
        return { x, y, width, height };
    }

    world(world, { clip = null, offsetX = 0, offsetY = 0, projection = null } = {}) {
        const context = this.context;
        context.save();
        if (clip) {
            context.beginPath();
            context.rect(clip.left, clip.top, clip.right - clip.left, clip.bottom - clip.top);
            context.clip();
        }
        if (!projection) context.translate(-offsetX, -offsetY);
        const commands = [];
        for (const [ordinal, part] of world.orderedParts.entries()) {
            if (part.appearance & Appearance.HIDDEN) continue;
            this.commands(part, ordinal, commands);
        }
        commands.sort((a, b) => b.layer - a.layer || b.ordinal - a.ordinal);
        for (const command of commands) {
            if (command.kind) {
                // Original connection routines project endpoints before rasterizing.
                // Restore the camera translation; all connection pixels are screen coordinates.
                context.save();
                if (!projection) context.translate(offsetX, offsetY);
                const view = { offsetX, offsetY, projection, interpolated: world.interpolated };
                if (command.kind === 'belt') this.belt(world, command.part, view);
                else this.rope(world, command.part, view);
                context.restore();
            } else if (projection) {
                const frame = this.resources.shape(command.type).frames[command.frame];
                this.frame(
                    command.type,
                    command.frame,
                    projection.x + (Math.imul(command.x - offsetX, projection.scale) >> 10),
                    projection.y + (Math.imul(command.y - offsetY, projection.scale) >> 10),
                    {
                        ...command,
                        width: Math.trunc((frame.width * projection.scale) / 1024),
                        height: Math.trunc((frame.height * projection.scale) / 1024),
                    },
                );
            } else {
                if (command.clipBottom !== undefined) {
                    context.save();
                    context.beginPath();
                    context.rect(-1000, -1000, 8000, Math.max(0, command.clipBottom + 1000));
                    context.clip();
                }
                this.frame(command.type, command.frame, command.x, command.y, {
                    ...command,
                    pixelSnap: !world.interpolated,
                });
                if (command.clipBottom !== undefined) context.restore();
            }
            if (!projection && world.runtimeOrder && command.type === PartType.MAGNIFYING_GLASS) {
                const part = world.part(command.partId);
                if (part?.focus) this.magnifierBeam(part);
            }
        }
        context.restore();
    }

    commands(part, ordinal, commands) {
        // 1078:0f7b / type 49: only a moving rope endpoint, with no sprite of its own.
        if (part.type === PartType.SEVERED_ROPE) return;
        const definition = partDefinition(part.type);
        const add = (frame, x, y, layer = definition.layer, flipX = false, flipY = false) => {
            commands.push({
                type: part.type,
                partId: part.id,
                frame,
                x,
                y,
                layer,
                ordinal,
                flipX,
                flipY,
                clipBottom:
                    part.properties & 0x10 && [PartType.CANDLE, PartType.ROCKET].includes(part.type)
                        ? part.clipBottom
                        : undefined,
            });
        };
        if (part.type === PartType.BELT || part.type === PartType.ROPE) {
            commands.push({
                kind: part.type === PartType.BELT ? 'belt' : 'rope',
                part,
                layer: definition.layer,
                ordinal,
            });
            return;
        }
        if (TILED_TYPES.has(part.type)) {
            const columns = Math.max(1, Math.floor(part.width / 16));
            const rows = Math.max(1, Math.floor(part.height / 16));
            for (let row = 0; row < rows; row++) {
                for (let column = 0; column < columns; column++) {
                    let frame = part.state;
                    if (rows === 1) {
                        frame +=
                            column === 0
                                ? 0
                                : column === columns - 1
                                  ? 3
                                  : 1 + (((part.x >> 4) + column - 1) & 1);
                    } else if (columns === 1) {
                        frame +=
                            row === 0
                                ? 4
                                : row === rows - 1
                                  ? 7
                                  : 5 + (((part.y >> 4) + row - 1) & 1);
                    }
                    add(frame, part.x + column * 16, part.y + row * 16);
                }
            }
            return;
        }
        const layers = definition.layers?.[part.state];
        const offset = definition.offsets?.[part.state] ?? [0, 0];
        const frames = layers ?? [[definition.layer, part.state, ...offset]];
        for (const [layer, originalFrame, localX, localY] of frames) {
            let frame = originalFrame;
            let flipX = !!(part.appearance & Appearance.FLIP_X);
            let flipY = !!(part.appearance & Appearance.FLIP_Y);
            if (part.type === PartType.POKEY_THE_CAT && frame === 1 && flipY) frame = 10;
            if (part.type === PartType.EYE_HOOK && flipY) frame++;
            const source = this.resources.shape(part.type).frames[frame];
            if (!source) continue;
            const x =
                part.x + (flipX ? (part.baseWidth ?? part.width) - source.width - localX : localX);
            const y =
                part.y +
                (flipY ? (part.baseHeight ?? part.height) - source.height - localY : localY);
            if (
                (part.type === PartType.POKEY_THE_CAT && frame === 10) ||
                part.type === PartType.EYE_HOOK
            )
                flipY = false;
            add(frame, x, y, layer, flipX, flipY);
        }
    }

    attachmentOrigin(part) {
        return partOrigin(part, (type, state) => {
            const frame = this.resources.shape(type).frames[state];
            return frame ? [frame.width, frame.height] : null;
        });
    }

    // 1060:3302: a solid yellow triangle converges on the target's fuse.
    magnifierBeam(part) {
        const rocket = part.focus.type === PartType.ROCKET;
        const startX = part.x + (part.appearance & Appearance.FLIP_X ? -1 : 15);
        this.context.fillStyle = ORIGINAL_INTERFACE.palette[14];
        rasterPolygon(
            [
                { x: startX, y: part.y + 6 },
                { x: part.focus.x - (rocket ? 1 : 0), y: part.focus.y + (rocket ? 4 : 0) },
                { x: startX, y: part.y + 16 },
            ],
            (x, y) => this.context.fillRect(x, y, 1, 1),
        );
    }

    connectionPoint(point, { offsetX = 0, offsetY = 0, projection = null } = {}) {
        let x = point.x - offsetX;
        let y = point.y - offsetY;
        if (projection) {
            // 1060:2052 / 2ba1 use an arithmetic shift, including negative positions.
            x = projection.x + (Math.imul(x, projection.scale) >> 10);
            y = projection.y + (Math.imul(y, projection.scale) >> 10);
        }
        return { x, y };
    }

    pixelLine(x1, y1, x2, y2) {
        rasterLine(x1, y1, x2, y2, (x, y) => this.context.fillRect(x, y, 1, 1));
    }

    connectionLine(x1, y1, x2, y2, sag = 0, interpolated = false) {
        const trace = (line) => {
            // Preserve the original fixed-point samples, also in projected previews.
            if (sag > 0 && interpolated && this.ropeAntialiasing) {
                // Keep subpixel endpoints for smooth drawing, with the same 16-segment curve.
                const controlX = (x1 + x2) / 2,
                    controlY = (y1 + y2) / 2 + sag;
                let previousX = x1,
                    previousY = y1;
                for (let step = 1; step <= 16; step++) {
                    const t = step / 16,
                        remaining = 1 - t;
                    const x =
                        remaining * remaining * x1 + 2 * remaining * t * controlX + t * t * x2;
                    const y =
                        remaining * remaining * y1 + 2 * remaining * t * controlY + t * t * y2;
                    line(previousX, previousY, x, y);
                    previousX = x;
                    previousY = y;
                }
            } else if (sag > 0) ropeCurve(x1, y1, x2, y2, sag, line);
            else line(x1, y1, x2, y2);
        };
        if (!this.ropeAntialiasing) {
            trace((...points) => this.pixelLine(...points.map(Math.round)));
            return;
        }
        const context = this.context;
        context.save();
        context.strokeStyle = context.fillStyle;
        context.lineWidth = 1;
        context.lineCap = 'butt';
        context.lineJoin = 'round';
        context.beginPath();
        // Center the stroke on the same logical pixels as the original rasterizer.
        context.moveTo(x1 + 0.5, y1 + 0.5);
        trace((_startX, _startY, endX, endY) => context.lineTo(endX + 0.5, endY + 0.5));
        context.stroke();
        context.restore();
    }

    rope(world, rope, view = {}) {
        const lengths = this.ropeLengths.get(world, rope);
        const segments = ropeSegments(world, rope, lengths, (part) => this.attachmentOrigin(part));
        this.context.fillStyle = ORIGINAL_INTERFACE.palette[6];
        for (const segment of segments) {
            const start = this.connectionPoint(segment.start, view);
            const end = this.connectionPoint(segment.end, view);
            // The original preview passes slack unchanged after projecting endpoints.
            this.connectionLine(start.x, start.y, end.x, end.y, segment.sag, view.interpolated);
            if (!view.projection) {
                // 1060:2d4d..2da4: original rope-knot bitmap; none on pulleys/broken ends.
                for (const [index, point] of [start, end].entries()) {
                    if (segment.knots[index]) {
                        if (view.interpolated)
                            this.frame(PartType.ROPE, 0, point.x - 5, point.y - 2, {
                                pixelSnap: false,
                            });
                        else this.frame(PartType.ROPE, 0, point.x - 5, point.y - 2);
                    }
                }
            }
        }
    }

    belt(world, belt, view = {}) {
        this.context.fillStyle = ORIGINAL_INTERFACE.palette[0];
        for (const segment of beltSegments(world, belt, (part) => this.attachmentOrigin(part))) {
            const [start, end] = segment.map((point) => this.connectionPoint(point, view));
            this.connectionLine(start.x, start.y, end.x, end.y);
        }
    }

    selectionBounds(world, part) {
        if (part.type === PartType.BELT) {
            const last = world.part(part.belt?.[1]);
            if (!last) return this.bounds(part);
            const anchor = beltAnchor(world, last, (part) => this.attachmentOrigin(part));
            return {
                x: anchor.x,
                y: anchor.y,
                width: anchor.width,
                height: last.height >> 1 < anchor.width ? 10 : anchor.width,
            };
        }
        if (part.type === PartType.ROPE) {
            const connection = part.ropes[0].connection;
            const last = world.part(connection?.parts[1]);
            if (!last) return this.bounds(part);
            const origin = this.attachmentOrigin(last);
            const point = last.ropes[connection.slots[1]].position;
            return { x: origin.x + point[0] - 8, y: origin.y + point[1] - 4, width: 16, height: 8 };
        }
        return this.bounds(part);
    }

    hit(world, x, y, { connections = !world.runtimeOrder } = {}) {
        let fallback = null;
        for (const part of world.orderedParts) {
            if (part.appearance & Appearance.HIDDEN) continue;
            if (part.type === PartType.BELT || part.type === PartType.ROPE) continue;
            const bounds = this.bounds(part);
            if (
                x <= bounds.x ||
                y <= bounds.y ||
                x >= bounds.x + bounds.width ||
                y >= bounds.y + bounds.height
            )
                continue;
            let selected = part;
            if (connections) {
                const origin = this.attachmentOrigin(part);
                const belt = world.visibleParts.find(
                    (p) => p.type === PartType.BELT && p.belt?.includes(part.id),
                );
                const shaft = beltAnchor(world, part, () => origin);
                const shaftX = shaft.x;
                const shaftY = shaft.y;
                const shaftHeight = part.height >> 1 < shaft.width ? 10 : shaft.width;
                if (
                    belt &&
                    shaftX < x &&
                    x < shaftX + shaft.width &&
                    shaftY < y &&
                    y < shaftY + shaftHeight
                ) {
                    if (belt.belt[0] === part.id) belt.belt.reverse();
                    selected = belt;
                } else if (part.type !== PartType.PULLEY) {
                    for (let slot = 0; slot < 2; slot++) {
                        const rope = world.visibleParts.find(
                            (p) =>
                                p.type === PartType.ROPE &&
                                p.ropes[0].connection?.parts.some(
                                    (id, i) =>
                                        id === part.id && p.ropes[0].connection.slots[i] === slot,
                                ),
                        );
                        const point = part.ropes[slot].position;
                        const anchorX = origin.x + point[0];
                        const anchorY = origin.y + point[1];
                        if (
                            rope &&
                            anchorX - 8 < x &&
                            x < anchorX + 8 &&
                            anchorY - 4 < y &&
                            y < anchorY + 4
                        ) {
                            if (rope.ropes[0].connection.parts[0] === part.id)
                                reverseRope(world, rope);
                            selected = rope;
                            break;
                        }
                    }
                }
            }
            if (!(selected.flags & 0x8000) && !(selected.properties & 0x40)) return selected;
            fallback = selected;
        }
        return fallback;
    }
}
