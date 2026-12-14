import { ConnectionEditor } from './connection-editor.mjs';
import {
    resetDesignPart,
    validPlacement,
    connectAppliance,
    unplugPart,
    updatePulleys,
} from './design.mjs';
import { Appearance, Properties, PartType, createPart, partDefinition } from './parts.mjs';

export const PLAYFIELD = Object.freeze({ left: 8, top: 8, right: 568, bottom: 360 });
const HISTORY_LIMIT = 100;

export class Editor {
    constructor(world, options = {}) {
        this.world = world;
        this.options = options;
        this.selection = null;
        this.history = [];
        this.future = [];
        this.drag = null;
        this.resizing = null;
        this.connection = null;
    }

    canInspect(part) {
        return !!part && (this.world.puzzle.freeform || part.group === 'placed');
    }

    toggleLock() {
        const part = this.world.part(this.selection);
        if (!this.world.puzzle.freeform || !part) return false;
        this.checkpoint();
        part.properties ^= Properties.LOCKED;
        return true;
    }

    editable(part) {
        return (
            part &&
            !(part.properties & Properties.LOCKED) &&
            (this.world.puzzle.freeform || part.group === 'placed')
        );
    }

    checkpoint(snapshot = this.world.snapshot()) {
        this.history.push(snapshot);
        if (this.history.length > HISTORY_LIMIT) this.history.shift();
        this.future.length = 0;
    }

    undo() {
        if (this.connection) {
            this.cancelConnection();
            return true;
        }
        this.drag = null;
        this.resizing = null;
        if (!this.history.length) return false;
        this.future.push(this.world.snapshot());
        this.world.restore(this.history.pop());
        this.selection = null;
        return true;
    }

    redo() {
        if (this.connection) {
            this.cancelConnection();
            return true;
        }
        this.drag = null;
        this.resizing = null;
        if (!this.future.length) return false;
        this.history.push(this.world.snapshot());
        this.world.restore(this.future.pop());
        this.selection = null;
        return true;
    }

    previewPlacement(source, x, y) {
        const part = structuredClone(source);
        Object.assign(part, { x, y, group: 'placed' });
        resetDesignPart(part, this.options.frameSize);
        this.constrain(part);
        const visibleParts = [...this.world.visibleParts, part];
        return { part, valid: validPlacement({ visibleParts }, part) };
    }

    place(inventoryId, x, y) {
        const part = this.world.part(inventoryId);
        if (part?.group !== 'inventory') return null;
        const before = structuredClone(part);
        part.group = 'placed';
        part.x = x;
        part.y = y;
        resetDesignPart(part, this.options.frameSize);
        this.constrain(part);
        if (!validPlacement(this.world, part)) {
            Object.assign(part, before);
            return null;
        }
        Object.assign(part, before);
        this.checkpoint();
        part.group = 'placed';
        part.x = x;
        part.y = y;
        resetDesignPart(part, this.options.frameSize);
        this.constrain(part);
        this.selection = part.id;
        connectAppliance(this.world, part, this.options.frameSize);
        return part;
    }

    add(type, x, y) {
        if (!this.world.puzzle.freeform) return null;
        const id = Math.max(-1, ...this.world.parts.map((part) => part.id)) + 1;
        const part = createPart(type, id, x, y);
        this.world.parts.push(part);
        resetDesignPart(part, this.options.frameSize);
        this.constrain(part);
        const valid = validPlacement(this.world, part);
        this.world.parts.pop();
        if (!valid) return null;
        this.checkpoint();
        this.world.parts.push(part);
        connectAppliance(this.world, part, this.options.frameSize);
        this.selection = id;
        return part;
    }

    beginDrag(id, x, y) {
        const part = this.world.part(id);
        this.selection = id;
        if (!this.editable(part)) return false;
        this.checkpoint();
        this.drag = { id, offsetX: x - part.x, offsetY: y - part.y };
        return true;
    }

    move(x, y) {
        if (!this.drag) return;
        const part = this.world.part(this.drag.id);
        part.x = x - this.drag.offsetX;
        part.y = y - this.drag.offsetY;
        this.constrain(part);
        updatePulleys(this.world, part);
        if (part.properties & 2) unplugPart(this.world, part, this.options.frameSize);
        else connectAppliance(this.world, part, this.options.frameSize);
    }

    endDrag() {
        if (!this.drag) return true;
        const part = this.world.part(this.drag.id);
        if (!validPlacement(this.world, part)) return false;
        for (const owner of [...this.world.visibleParts]) {
            if (owner.type !== PartType.BELT || !owner.belt?.includes(part.id)) continue;
            const [first, last] = owner.belt.map((id) => this.world.part(id));
            if (
                first &&
                last &&
                (Math.abs(first.x - last.x) > 140 || Math.abs(first.y - last.y) > 140)
            )
                this.disconnect(owner);
        }
        this.drag = null;
        return true;
    }

    beginResize(axis, near) {
        const part = this.world.part(this.selection);
        if (!this.editable(part) || !(part.appearance & (axis === 'x' ? 0x80 : 0x100)))
            return false;
        this.checkpoint();
        this.resizing = {
            id: part.id,
            axis,
            near,
            before: structuredClone(part),
            opposite: part[axis] + (axis === 'x' ? part.designWidth : part.designHeight),
        };
        return true;
    }

    // 1068:1477 / 15f0 / 1746 / 18bf: hold the opposite edge fixed and retreat
    // one grid step at a time until the enlarged part fits the existing machine.
    resizeTo(x, y) {
        if (!this.resizing) return false;
        const { axis, near, opposite } = this.resizing;
        const part = this.world.part(this.resizing.id);
        const previous = structuredClone(part);
        const definition = partDefinition(part.type);
        const camera = this.options.camera?.() ?? { x: -8, y: -8 };
        const coordinate = axis === 'x' ? x : y;
        const base = !near && axis === 'y' ? camera.x : camera[axis];
        const grid = Math.floor((coordinate - camera[axis]) / 16) * 16 + base;
        const min = axis === 'x' ? definition.minimumWidth : definition.minimumHeight;
        const max = axis === 'x' ? definition.maximumWidth : definition.maximumHeight;
        let size = Math.max(min, Math.min(max, near ? opposite - grid : grid + 16 - part[axis]));
        while (size >= min) {
            if (near) part[axis] = opposite - size;
            if (axis === 'x') {
                part.width = part.designWidth = size;
                if ([1, 46, 48, 60].includes(part.type)) part.height = part.designHeight = 16;
            } else {
                part.height = part.designHeight = size;
                if ([1, 46, 48, 60].includes(part.type)) part.width = part.designWidth = 16;
            }
            if (part.type === PartType.INCLINE) part.state = size / 16 - 1;
            if (part.type === PartType.CONVEYOR) {
                const group = (part.width - 32) / 16;
                part.state = group * 7;
                part.beltPosition[0] = [9, 23, 38, 44, 59][group];
            }
            resetDesignPart(part, this.options.frameSize);
            if (validPlacement(this.world, part)) {
                updatePulleys(this.world, part);
                return true;
            }
            size -= 16;
        }
        Object.assign(part, previous);
        return false;
    }

    endResize(cancel = false) {
        if (!this.resizing) return;
        if (cancel) {
            this.world.restore(this.history.pop());
        }
        this.resizing = null;
    }

    beginConnection(id, end = 1) {
        this.connection?.cancel();
        const part = this.world.part(id);
        if (!part || ![PartType.BELT, PartType.ROPE].includes(part.type)) return false;
        if (part.group !== 'inventory' && !this.editable(part)) return false;
        this.connection = new ConnectionEditor(this, part, end);
        this.selection = part.id;
        return true;
    }

    cancelConnection() {
        this.connection?.cancel();
    }

    // 1068:0dbd: most mechanisms use the screen-relative 16-pixel grid;
    // movable pieces with property 8 retain individual pixel positions.
    constrain(part) {
        const camera = this.options.camera?.() ?? { x: -8, y: -8 };
        if (!(part.properties & 8)) {
            part.x = Math.floor((part.x - camera.x) / 16) * 16 + camera.x;
            part.y = Math.floor((part.y - camera.y) / 16) * 16 + camera.y;
            if (part.x + part.width <= camera.x) part.x += 16;
            if (part.y + part.height <= camera.y) part.y += 16;
        } else {
            part.x = Math.max(
                camera.x - part.width + 12,
                Math.min(camera.x + 565, Math.round(part.x)),
            );
            part.y = Math.max(
                camera.y - part.height + 12,
                Math.min(camera.y + 357, Math.round(part.y)),
            );
        }
    }

    flip(vertical = false) {
        const part = this.world.part(this.selection);
        if (!this.editable(part)) return false;
        if (!(part.flags & (vertical ? 0x200 : 0x400))) return false;
        this.checkpoint();
        if ([PartType.TEETER_TOTTER, PartType.LIGHT_BULB].includes(part.type))
            part.state = part.state === 0 ? 2 : 0;
        // 1080:1427: both incline handles invoke the same horizontal flip callback.
        else if (part.type === PartType.INCLINE) part.appearance ^= Appearance.FLIP_X;
        else if (part.type === PartType.CURVED_PIPE) part.state ^= vertical ? 2 : 1;
        else part.appearance ^= vertical ? Appearance.FLIP_Y : Appearance.FLIP_X;
        resetDesignPart(part, this.options.frameSize);
        if (!validPlacement(this.world, part)) {
            this.world.restore(this.history.pop());
            return false;
        }
        connectAppliance(this.world, part, this.options.frameSize);
        return true;
    }

    resize(delta, axis = 'x') {
        const part = this.world.part(this.selection);
        if (!this.editable(part)) return false;
        const definition = partDefinition(part.type);
        if (!definition.maximumWidth && !definition.maximumHeight) return false;
        this.checkpoint();
        if (definition.maximumWidth && (axis === 'x' || !definition.maximumHeight)) {
            part.width = Math.max(
                definition.minimumWidth,
                Math.min(definition.maximumWidth, part.width + delta * 16),
            );
            part.designWidth = part.width;
            if ([1, 46, 48, 60].includes(part.type)) part.height = part.designHeight = 16;
        } else {
            part.height = Math.max(
                definition.minimumHeight,
                Math.min(definition.maximumHeight, part.height + delta * 16),
            );
            part.designHeight = part.height;
            if ([1, 46, 48, 60].includes(part.type)) part.width = part.designWidth = 16;
        }
        if (part.type === PartType.INCLINE) part.state = part.width / 16 - 1;
        if (part.type === PartType.CONVEYOR) {
            const group = (part.width - 32) / 16;
            part.state = group * 7;
            part.beltPosition[0] = [9, 23, 38, 44, 59][group];
        }
        resetDesignPart(part, this.options.frameSize);
        this.constrain(part);
        if (!validPlacement(this.world, part)) {
            this.world.restore(this.history.pop());
            return false;
        }
        return true;
    }

    disconnect(owner) {
        if (owner.type === PartType.BELT) {
            for (const id of owner.belt ?? []) {
                const end = this.world.part(id);
                if (end) {
                    end.belt = null;
                    end.appearance &= ~2;
                }
            }
            owner.belt = [0xffff, 0xffff];
        } else if (owner.type === PartType.ROPE) {
            const connection = owner.ropes[0].connection;
            if (connection) {
                let part = this.world.part(connection.parts[0]);
                let slot = connection.slots[0];
                const visited = new Set();
                while (part && !visited.has(part.id)) {
                    visited.add(part.id);
                    const next = this.world.part(part.links[slot]);
                    if (part.type === PartType.PULLEY) {
                        part.links = [0xffff, 0xffff];
                        part.ropes[1].connection = null;
                        part.pulley = null;
                    } else {
                        part.links[slot] = 0xffff;
                        part.ropes[slot].connection = null;
                    }
                    if (part.id === connection.parts[1]) break;
                    part = next;
                    slot = part?.type === PartType.PULLEY ? 0 : connection.slots[1];
                }
            }
            owner.ropes[0].connection = { parts: [0xffff, 0xffff], slots: [0, 0] };
        }
        if (this.world.puzzle.freeform)
            this.world.parts = this.world.parts.filter((part) => part !== owner);
        else owner.group = 'inventory';
    }

    remove() {
        const part = this.world.part(this.selection);
        if (!this.editable(part)) return false;
        this.checkpoint();
        for (const owner of [...this.world.visibleParts]) {
            if (
                (owner === part && [PartType.BELT, PartType.ROPE].includes(part.type)) ||
                (owner.type === PartType.BELT && owner.belt?.includes(part.id)) ||
                (owner.type === PartType.ROPE &&
                    owner.ropes[0].connection?.parts.includes(part.id)) ||
                (part.type === PartType.PULLEY && part.pulley === owner.id)
            )
                this.disconnect(owner);
        }
        if (this.world.puzzle.freeform) {
            this.world.parts = this.world.parts.filter((item) => item !== part);
        } else {
            part.group = 'inventory';
        }
        for (const other of this.world.parts) {
            if (other.belt?.includes(part.id)) other.belt = null;
            other.links = other.links.map((id) => (id === part.id ? 0xffff : id));
            other.plugs = other.plugs.map((id) => (id === part.id ? 0xffff : id));
            for (const rope of other.ropes) {
                if (rope.connection?.parts.includes(part.id)) rope.connection = null;
            }
        }
        for (const candidate of this.world.visibleParts)
            resetDesignPart(candidate, this.options.frameSize);
        this.selection = null;
        return true;
    }
}
