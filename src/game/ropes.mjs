// SPDX-License-Identifier: GPL-3.0-or-later
// TEMIM 1.02: 10a8:376e, 396f, 3cc1 and 42e6. OpenTIM's typed reconstruction
// helps identify the original fields; these objects express the rope constraints directly.
import { Appearance, PartType, partDefinition } from './parts.mjs';
import { intersection } from './math.mjs';
import { detectContacts } from './collisions.mjs';
import { POSITION_SCALE } from './atmosphere.mjs';

export const RopePull = Object.freeze({
    SLACK: 1,
    UP: 2,
    DOWN: 4,
    LEFT: 8,
    RIGHT: 16,
    PROBE: 0x8000,
});

export function ropeDistance(first, second) {
    const dx = Math.abs(first.x - second.x);
    const dy = Math.abs(first.y - second.y);
    const small = Math.min(dx, dy);
    return Math.max(dx, dy) + (small >> 2) + (small >> 3);
}

export class Ropes {
    constructor(runtime) {
        this.runtime = runtime;
        this.lines = [];
        for (const owner of runtime.targets) {
            if (owner.part.type !== PartType.ROPE) continue;
            const connection = owner.part.ropes[0].connection;
            if (!connection || connection.parts.some((id) => !runtime.body(id))) continue;
            const line = { owner, connection, lengths: [0, 0] };
            this.lines.push(line);
            line.lengths = [0, 1].map((index) => this.distance(line, index).length);
            owner.part.ropeLengths = line.lengths;
        }
    }

    line(body, slot = 0) {
        return this.lines.find(({ connection }) =>
            connection.parts.some(
                (id, index) => id === body.part.id && connection.slots[index] === slot,
            ),
        );
    }

    endpoint(line, index) {
        return this.runtime.body(line.connection.parts[index]);
    }

    anchor(body, slot) {
        const part = body.part;
        const offsets = partDefinition(part.type).offsets;
        const offset = offsets?.[part.state] ?? [0, 0];
        const x =
            offsets && part.appearance & Appearance.FLIP_X
                ? (part.baseWidth ?? part.width) - offset[0] - part.width
                : offset[0];
        const y =
            offsets && part.appearance & Appearance.FLIP_Y
                ? (part.baseHeight ?? part.height) - offset[1] - part.height
                : offset[1];
        return {
            x: body.x + x + part.ropes[slot].position[0],
            y: body.y + y + part.ropes[slot].position[1],
        };
    }

    distance(line, index) {
        const body = this.endpoint(line, index);
        const slot = line.connection.slots[index];
        const neighbor = this.runtime.body(body.part.links[slot]);
        const start = this.anchor(body, slot);
        // Missing links occur while the user is constructing a rope; they are not constraints.
        if (!neighbor) return { length: 0, dx: 0, dy: 0 };
        const otherSlot =
            neighbor.part.type === PartType.PULLEY
                ? index
                : Math.max(0, neighbor.part.links.indexOf(body.part.id));
        const end = this.anchor(neighbor, otherSlot);
        return { length: ropeDistance(start, end), dx: start.x - end.x, dy: start.y - end.y };
    }

    flags(line, index, down) {
        const first = this.endpoint(line, index);
        const last = this.endpoint(line, 1 - index);
        const firstPoint = this.anchor(first, line.connection.slots[index]);
        const lastPoint = this.anchor(last, line.connection.slots[1 - index]);
        const firstNeighbor = this.runtime.body(first.part.links[line.connection.slots[index]]);
        const lastNeighbor = this.runtime.body(last.part.links[line.connection.slots[1 - index]]);
        const nearFirst =
            firstNeighbor?.part.type === PartType.PULLEY
                ? this.anchor(firstNeighbor, index)
                : lastPoint;
        const nearLast =
            lastNeighbor?.part.type === PartType.PULLEY
                ? this.anchor(lastNeighbor, 1 - index)
                : firstPoint;
        const horizontal = nearLast.x < lastPoint.x ? RopePull.LEFT : RopePull.RIGHT;
        if (down) {
            if (firstPoint.y < nearFirst.y) return RopePull.SLACK;
            return horizontal | (lastPoint.y < nearLast.y ? RopePull.DOWN : RopePull.UP);
        }
        if (firstPoint.y > nearFirst.y) return RopePull.SLACK;
        return horizontal | (lastPoint.y > nearLast.y ? RopePull.UP : RopePull.DOWN);
    }

    // 10a0:024a: the first crossed segment becomes two ropes with falling loose ends.
    cut(source, blade) {
        const runtime = this.runtime;
        for (const line of [...this.lines]) {
            let first = this.endpoint(line, 0);
            const last = this.endpoint(line, 1);
            let slot = line.connection.slots[0];
            let next = runtime.body(first.part.links[slot]);
            const visited = new Set();
            while (first && next && !visited.has(first.part.id)) {
                visited.add(first.part.id);
                const nextSlot = next === last ? line.connection.slots[1] : 0;
                const start = this.anchor(first, slot);
                const end = this.anchor(next, nextSlot);
                const hit = intersection(blade, {
                    x1: start.x - source.x,
                    y1: start.y - source.y,
                    x2: end.x - source.x,
                    y2: end.y - source.y,
                });
                if (hit.intersects) {
                    const left = runtime.spawn(
                        PartType.SEVERED_ROPE,
                        hit.x + source.x,
                        hit.y + source.y,
                        'moving',
                    );
                    const right = runtime.spawn(PartType.SEVERED_ROPE, left.x, left.y, 'moving');
                    const owner = runtime.spawn(PartType.ROPE, 0, 0, 'fixed');
                    const connection = {
                        parts: [right.part.id, last.part.id],
                        slots: [0, line.connection.slots[1]],
                    };
                    owner.part.ropes[0].connection = connection;
                    right.part.ropes[0].connection = connection;
                    right.part.links[0] = next.part.id;
                    if (next.part.type === PartType.PULLEY) {
                        next.part.ropes[1].connection = connection;
                        next.part.links[1] = right.part.id;
                    } else {
                        next.part.ropes[nextSlot].connection = connection;
                        next.part.links[nextSlot] = right.part.id;
                    }
                    last.part.ropes[connection.slots[1]].connection = connection;
                    line.connection.parts[1] = left.part.id;
                    line.connection.slots[1] = 0;
                    left.part.links[0] = first.part.id;
                    left.part.ropes[0].connection = line.connection;
                    first.part.links[first.part.type === PartType.PULLEY ? 0 : slot] = left.part.id;
                    const second = { owner, connection, lengths: [0, 0] };
                    this.lines.push(second);
                    for (const item of [line, second]) {
                        item.lengths = [0, 1].map((index) => this.distance(item, index).length);
                        item.owner.part.ropeLengths = item.lengths;
                        item.transferBudgets = [];
                    }
                    return true;
                }
                if (next === last) break;
                first = next;
                slot = 1;
                next = runtime.body(next.part.links[0]);
            }
        }
        return false;
    }

    pull(
        source,
        target,
        slot,
        flags,
        mass = partDefinition(source.part.type).mass,
        force = source.force,
    ) {
        return target.behavior.pull?.(this.runtime, source, target, slot, flags, mass, force) ?? 0;
    }

    massTransfer(line, index, excess, mass, otherMass) {
        const numerator = Math.abs(excess) * (mass - otherMass);
        if ((this.runtime.motionTimeScale ?? 1) === 1)
            return Math.max(1, Math.trunc((numerator + mass) / mass));
        // 10a8:3cc1 rounds the entire mass-weighted displacement, not just its
        // integer part. Group fine requests in one native window so small loads
        // do not gain extra rounding pixels and heavy loads do not lose fractions
        // at every substep, repeatedly projecting the bucket back and stopping it.
        const tick = this.runtime.world.ticks + (this.runtime.logicStep ? 1 : 0);
        line.transferBudgets ??= [];
        let budget = line.transferBudgets[index];
        if (budget?.tick !== tick)
            budget = line.transferBudgets[index] = { tick, weighted: 0, transferred: 0 };
        budget.weighted += numerator / mass;
        const total = Math.trunc(budget.weighted + 1);
        const transfer = total - budget.transferred;
        budget.transferred = total;
        return transfer;
    }

    constrain(body) {
        const runtime = this.runtime;
        const line = this.line(body);
        if (!line) return false;
        const index = line.connection.parts.indexOf(body.part.id);
        const otherIndex = 1 - index;
        const other = this.endpoint(line, otherIndex);
        if (!other) return false;
        const severed = PartType.SEVERED_ROPE;
        const movedY = Math.sign(body.y - body.previousY);
        const current = this.distance(line, index);
        const opposite = this.distance(line, otherIndex);
        let excess = current.length - line.lengths[index];
        const slack = opposite.length - line.lengths[otherIndex];
        if (body.part.type !== severed && excess > 0 && slack < 0) {
            const remainder = excess + slack;
            excess = Math.max(0, remainder);
            line.lengths[index] = current.length - excess;
            line.lengths[otherIndex] = opposite.length - Math.min(0, remainder);
        }
        if (
            excess > 0 &&
            other.dynamic &&
            other.part.type !== severed &&
            body.part.type !== severed &&
            other.mass < body.mass
        ) {
            let transfer = Math.min(
                Math.abs(line.lengths[otherIndex]),
                this.massTransfer(line, index, excess, body.mass, other.mass),
            );
            if (transfer) {
                line.lengths[otherIndex] -= transfer;
                this.constrain(other);
                other.part.flags &= 0xfff0;
                detectContacts(other, runtime.targets);
                const error = this.distance(line, otherIndex).length - line.lengths[otherIndex];
                line.lengths[otherIndex] += error;
                transfer -= error;
                if (transfer) {
                    line.lengths[index] += transfer;
                    excess = current.length - line.lengths[index];
                }
            }
        }
        if (excess <= 0) return false;
        if (other.part.type === severed && body.part.type !== severed) {
            const neighbor = runtime.body(body.part.links[0]);
            if (neighbor?.part.type === PartType.PULLEY) {
                line.lengths[otherIndex] -= excess;
                if (line.lengths[otherIndex] < 0) {
                    excess += line.lengths[otherIndex];
                    const slot = line.connection.slots[otherIndex];
                    const pulley = runtime.body(other.part.links[slot]);
                    const next = runtime.body(pulley.part.links[otherIndex === 0 ? 0 : 1]);
                    if (next) {
                        const nextSlot = next.part.links.indexOf(pulley.part.id);
                        other.part.links[slot] = next.part.id;
                        if (nextSlot >= 0) next.part.links[nextSlot] = other.part.id;
                        pulley.part.links = [0xffff, 0xffff];
                        line.lengths[otherIndex] = this.distance(line, otherIndex).length;
                    }
                }
                line.lengths[index] += excess;
            }
            return false;
        }
        if (!current.length) return false;
        runtime.setPosition(
            body,
            body.x + Math.trunc((current.dx * line.lengths[index]) / current.length) - current.dx,
            body.y + Math.trunc((current.dy * line.lengths[index]) / current.length) - current.dy,
        );
        runtime.refreshShape(body);
        // 10a8:41dd / 3c6d assigns a quantized velocity after the integer projection.
        // Keep this discrete response in native units: dividing by a fine time step
        // amplifies a one-pixel correction into an artificial sideways impulse.
        body.velocityX = (body.x - body.previousX) * POSITION_SCALE;
        runtime.clampVelocity(body);
        // This is an X comparison in the Windows code, even when the pull is vertical.
        if (body.x === body.previousX) body.velocityY = 0;
        if (body.part.type !== severed && movedY) {
            const flags = this.flags(line, index, movedY > 0);
            const slot = line.connection.slots[otherIndex];
            if (other.part.type === PartType.TEETER_TOTTER) {
                let drive = 0;
                if (!(flags & RopePull.DOWN)) {
                    if (slot === 0 && other.part.state < 2) drive = 1;
                    else if (slot !== 0 && other.part.state > 0) drive = -1;
                } else if (slot === 0 && other.part.state > 0) drive = -1;
                else if (slot !== 0 && other.part.state < 2) drive = 1;
                runtime.requestUpdate(body, other, drive);
            } else this.pull(body, other, 0, flags);
        }
        return true;
    }
}
