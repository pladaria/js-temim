import { Appearance, PartType, TILED_TYPES, partDefinition } from '../game/parts.mjs';

export class SpriteRenderer {
    constructor(context, resources) {
        this.context = context;
        this.resources = resources;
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

    frame(type, frameIndex, x, y, { flipX = false, flipY = false, scale = 1 } = {}) {
        const shape = this.resources.shape(type);
        const frame = shape.frames[frameIndex];
        if (!frame) return false;
        const context = this.context;
        context.save();
        context.translate(
            Math.round(x) + (flipX ? frame.width * scale : 0),
            Math.round(y) + (flipY ? frame.height * scale : 0),
        );
        context.scale((flipX ? -1 : 1) * scale, (flipY ? -1 : 1) * scale);
        context.drawImage(
            this.surface(shape),
            frame.x,
            frame.y,
            frame.width,
            frame.height,
            0,
            0,
            frame.width,
            frame.height,
        );
        context.restore();
        return true;
    }

    bounds(part) {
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
            (part.appearance & Appearance.FLIP_X ? part.width - offset[0] - width : offset[0]);
        const y =
            part.y +
            (part.appearance & Appearance.FLIP_Y ? part.height - offset[1] - height : offset[1]);
        return { x, y, width, height };
    }

    world(world, { clip = null, offsetX = 0, offsetY = 0 } = {}) {
        const context = this.context;
        context.save();
        if (clip) {
            context.beginPath();
            context.rect(clip.left, clip.top, clip.right - clip.left, clip.bottom - clip.top);
            context.clip();
        }
        context.translate(-offsetX, -offsetY);
        const commands = [];
        for (const [ordinal, part] of world.orderedParts.entries()) {
            if (part.appearance & Appearance.HIDDEN) continue;
            this.commands(part, ordinal, commands);
        }
        commands.sort((a, b) => b.layer - a.layer || b.ordinal - a.ordinal);
        for (const command of commands) {
            if (command.kind === 'belt') this.belt(world, command.part);
            else if (command.kind === 'rope') this.rope(world, command.part);
            else this.frame(command.type, command.frame, command.x, command.y, command);
        }
        context.restore();
    }

    commands(part, ordinal, commands) {
        const definition = partDefinition(part.type);
        const add = (frame, x, y, layer = definition.layer, flipX = false, flipY = false) => {
            commands.push({ type: part.type, frame, x, y, layer, ordinal, flipX, flipY });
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
            const x = part.x + (flipX ? part.width - localX - source.width : localX);
            const y = part.y + (flipY ? part.height - localY - source.height : localY);
            if (
                (part.type === PartType.POKEY_THE_CAT && frame === 10) ||
                part.type === PartType.EYE_HOOK
            )
                flipY = false;
            add(frame, x, y, layer, flipX, flipY);
        }
    }

    rope(world, rope) {
        const connection = rope.ropes[0].connection;
        if (!connection) return;
        const endpoints = connection.parts.map((id, index) => {
            const part = world.part(id);
            if (!part || part.group === 'inventory') return null;
            const position = part.ropes[connection.slots[index]]?.position;
            return position ? [part.x + position[0], part.y + position[1]] : null;
        });
        if (endpoints.some((point) => point === null)) return;
        const [[x1, y1], [x2, y2]] = endpoints;
        const context = this.context;
        context.beginPath();
        context.moveTo(x1, y1);
        context.lineTo(x2, y2);
        context.strokeStyle = '#000000';
        context.lineWidth = 3;
        context.stroke();
        context.strokeStyle = '#f3b300';
        context.lineWidth = 1;
        context.stroke();
    }

    belt(world, belt) {
        if (!belt.belt) return;
        const [first, second] = belt.belt.map((id) => world.part(id));
        if (!first || !second || first.group === 'inventory' || second.group === 'inventory')
            return;
        const x1 = first.x + first.beltPosition[0] + first.beltWidth / 2;
        const y1 = first.y + first.beltPosition[1] + first.beltWidth / 2;
        const x2 = second.x + second.beltPosition[0] + second.beltWidth / 2;
        const y2 = second.y + second.beltPosition[1] + second.beltWidth / 2;
        const distance = Math.hypot(x2 - x1, y2 - y1);
        if (!distance) return;
        const normalX = -(y2 - y1) / distance;
        const normalY = (x2 - x1) / distance;
        const context = this.context;
        context.strokeStyle = '#000';
        context.lineWidth = 1;
        for (const side of [-1, 1]) {
            context.beginPath();
            context.moveTo(
                x1 + (normalX * first.beltWidth * side) / 2,
                y1 + (normalY * first.beltWidth * side) / 2,
            );
            context.lineTo(
                x2 + (normalX * second.beltWidth * side) / 2,
                y2 + (normalY * second.beltWidth * side) / 2,
            );
            context.stroke();
        }
    }

    hit(world, x, y) {
        for (const part of world.orderedParts.toReversed()) {
            if (part.appearance & Appearance.HIDDEN) continue;
            if (part.type === PartType.BELT || part.type === PartType.ROPE) continue;
            const bounds = this.bounds(part);
            if (
                x >= bounds.x &&
                y >= bounds.y &&
                x < bounds.x + bounds.width &&
                y < bounds.y + bounds.height
            )
                return part;
        }
        return null;
    }
}
