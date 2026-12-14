import { PartType } from './parts.mjs';
import { reverseRope } from './connection-order.mjs';
import { orientPulley } from './design.mjs';

const NO_LINK = 0xffff;

// Original 1068:09f1 / 0b2a. A rope may visit pulleys; a belt connects exactly two shafts.
export class ConnectionEditor {
    constructor(editor, part, end) {
        this.editor = editor;
        this.world = editor.world;
        this.before = this.world.snapshot();
        this.part = part;
        this.kind = part.type;
        this.first = null;
        this.last = null;
        this.firstSlot = 0;
        this.pulleys = [];
        // The routing code extends the last end. Restore the original order when committing.
        this.reconnecting = part.group !== 'inventory';
        this.reversed = this.reconnecting && end === 0;
        if (this.reversed) {
            if (this.kind === PartType.BELT) part.belt.reverse();
            else reverseRope(this.world, part);
        }
        part.group = 'placed';
        if (part.type === PartType.ROPE && !part.ropes[0].connection)
            part.ropes[0].connection = { parts: [NO_LINK, NO_LINK], slots: [0, 0] };
        if (part.type === PartType.BELT && part.belt?.every((id) => this.world.part(id))) {
            this.first = this.last = this.world.part(part.belt[0]);
            for (const id of part.belt) {
                const end = this.world.part(id);
                end.belt = null;
                end.appearance &= ~2;
            }
            part.belt[1] = NO_LINK;
        } else if (part.type === PartType.ROPE) {
            const connection = part.ropes[0].connection;
            const last = this.world.part(connection.parts[1]);
            if (!last) return;
            this.first = this.world.part(connection.parts[0]);
            this.firstSlot = connection.slots[0];
            this.last = this.world.part(last.links[connection.slots[1]]);
            last.links[connection.slots[1]] = NO_LINK;
            last.ropes[connection.slots[1]].connection = null;
            const slot = this.last.type === PartType.PULLEY ? 0 : this.firstSlot;
            this.last.links[slot] = NO_LINK;
            let current = this.world.part(this.first.links[this.firstSlot]);
            const visited = new Set();
            while (current?.type === PartType.PULLEY && !visited.has(current.id)) {
                visited.add(current.id);
                this.pulleys.push(current);
                current = this.world.part(current.links[0]);
            }
            connection.parts[1] = NO_LINK;
            connection.slots[1] = 0;
        }
    }

    shaftAvailable(part) {
        return (
            part.appearance & 1 &&
            !(part.appearance & 2) &&
            !this.world.visibleParts.some(
                (other) =>
                    other.type === PartType.BELT &&
                    other !== this.part &&
                    other.belt?.includes(part.id),
            )
        );
    }

    ropeSlot(part, x) {
        if (!(part.appearance & 4)) return -1;
        if (part.type === PartType.PULLEY) return part.links[0] === NO_LINK ? 0 : -1;
        let slot = 0;
        if (part.appearance & 8)
            slot =
                Math.abs(x - part.x - part.ropes[0].position[0]) <
                Math.abs(x - part.x - part.ropes[1].position[0])
                    ? 0
                    : 1;
        return part.ropes[slot].connection ? -1 : slot;
    }

    accepts(part, x) {
        if (
            !part ||
            part === this.part ||
            part === this.first ||
            part === this.last ||
            this.pulleys.includes(part)
        )
            return false;
        if (this.kind === PartType.BELT)
            return (
                this.shaftAvailable(part) &&
                (!this.first ||
                    (Math.abs(part.x - this.first.x) <= 140 &&
                        Math.abs(part.y - this.first.y) <= 140))
            );
        return this.ropeSlot(part, x) >= 0 && (this.first || part.type !== PartType.PULLEY);
    }

    attach(part, x) {
        if (!this.accepts(part, x)) return false;
        if (this.kind === PartType.BELT) {
            if (!this.first) {
                this.first = this.last = part;
                this.part.belt = [part.id, NO_LINK];
            } else {
                const ends = this.reversed ? [part.id, this.first.id] : [this.first.id, part.id];
                this.part.belt = ends;
                this.first.belt = [...ends];
                part.belt = [...ends];
                this.first.appearance |= 2;
                part.appearance |= 2;
                this.finish();
            }
            return true;
        }
        const slot = this.ropeSlot(part, x);
        const connection = this.part.ropes[0].connection;
        if (!this.first) {
            this.first = this.last = part;
            this.firstSlot = slot;
            connection.parts[0] = part.id;
            connection.slots[0] = slot;
            part.ropes[slot].connection = connection;
            return true;
        }
        const from = this.last.type === PartType.PULLEY ? 0 : this.firstSlot;
        this.last.links[from] = part.id;
        if (part.type === PartType.PULLEY) {
            part.links[1] = this.last.id;
            part.ropes[1].connection = connection;
            part.pulley = this.part.id;
            this.pulleys.push(part);
            this.last = part;
            for (const pulley of this.pulleys) orientPulley(this.world, pulley, part);
        } else {
            part.links[slot] = this.last.id;
            part.ropes[slot].connection = connection;
            connection.parts[1] = part.id;
            connection.slots[1] = slot;
            if (this.reversed) reverseRope(this.world, this.part);
            for (const pulley of this.pulleys) orientPulley(this.world, pulley);
            this.finish();
        }
        return true;
    }

    preview(pointer) {
        for (const pulley of this.pulleys) orientPulley(this.world, pulley, pointer);
    }

    finish() {
        // A cancelled gesture must leave both undo and redo stacks intact.
        this.editor.checkpoint(this.before);
        this.editor.connection = null;
    }

    cancel() {
        this.world.restore(this.before);
        this.editor.connection = null;
    }
}
