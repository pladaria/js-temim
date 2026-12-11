import { Appearance, Properties, PartType, createPart, partDefinition } from './parts.mjs';

export const PLAYFIELD = Object.freeze({ left: 8, top: 8, right: 568, bottom: 360 });
const HISTORY_LIMIT = 100;

export class Editor {
    constructor(world) {
        this.world = world;
        this.selection = null;
        this.history = [];
        this.future = [];
        this.drag = null;
        this.connection = null;
    }

    editable(part) {
        return (
            part &&
            !(part.properties & Properties.LOCKED) &&
            (this.world.puzzle.freeform || part.group === 'placed')
        );
    }

    checkpoint() {
        this.history.push(this.world.snapshot());
        if (this.history.length > HISTORY_LIMIT) this.history.shift();
        this.future.length = 0;
    }

    undo() {
        if (!this.history.length) return false;
        this.future.push(this.world.snapshot());
        this.world.restore(this.history.pop());
        this.selection = null;
        return true;
    }

    redo() {
        if (!this.future.length) return false;
        this.history.push(this.world.snapshot());
        this.world.restore(this.future.pop());
        this.selection = null;
        return true;
    }

    place(inventoryId, x, y) {
        const part = this.world.part(inventoryId);
        if (part?.group !== 'inventory') return null;
        this.checkpoint();
        part.group = 'placed';
        part.x = x;
        part.y = y;
        this.constrain(part);
        this.selection = part.id;
        return part;
    }

    add(type, x, y) {
        if (!this.world.puzzle.freeform) return null;
        this.checkpoint();
        const id = Math.max(-1, ...this.world.parts.map((part) => part.id)) + 1;
        const part = createPart(type, id, x, y);
        this.world.parts.push(part);
        this.constrain(part);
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
    }

    constrain(part) {
        part.x = Math.min(
            PLAYFIELD.right - part.width,
            Math.max(PLAYFIELD.left, Math.round(part.x / 8) * 8),
        );
        part.y = Math.min(
            PLAYFIELD.bottom - part.height,
            Math.max(PLAYFIELD.top, Math.round(part.y / 8) * 8),
        );
    }

    flip(vertical = false) {
        const part = this.world.part(this.selection);
        if (!this.editable(part)) return false;
        this.checkpoint();
        part.appearance ^= vertical ? Appearance.FLIP_Y : Appearance.FLIP_X;
        return true;
    }

    resize(delta) {
        const part = this.world.part(this.selection);
        if (!this.editable(part)) return false;
        const definition = partDefinition(part.type);
        if (!definition.maximumWidth && !definition.maximumHeight) return false;
        this.checkpoint();
        if (definition.maximumWidth) {
            part.width = Math.max(
                definition.minimumWidth,
                Math.min(definition.maximumWidth, part.width + delta * 16),
            );
            part.designWidth = part.width;
        } else {
            part.height = Math.max(
                definition.minimumHeight,
                Math.min(definition.maximumHeight, part.height + delta * 16),
            );
            part.designHeight = part.height;
        }
        if (part.type === PartType.INCLINE) part.state = part.width / 16 - 1;
        this.constrain(part);
        return true;
    }

    remove() {
        const part = this.world.part(this.selection);
        if (!this.editable(part)) return false;
        this.checkpoint();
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
        this.selection = null;
        return true;
    }
}
