import { Appearance, PartType, partDefinition } from './parts.mjs';
import { BEHAVIORS } from './behaviors/index.mjs';
import { collisionBorder } from './collisions.mjs';
import { overlapsAnother } from './placement.mjs';
import { direction, word } from './math.mjs';

// Reset callbacks also set attachment positions. Their runtime-only fields are discarded here.
export function resetDesignPart(part, frameSize) {
    BEHAVIORS.get(part.type)?.reset?.({ targets: [] }, { part });
    const size =
        partDefinition(part.type).sizes?.[part.state] ?? frameSize?.(part.type, part.state);
    if (size && !(part.flags & 0x40)) [part.width, part.height] = size;
}

export function validPlacement(world, part) {
    const bodies = world.visibleParts.map((candidate) => ({
        part: candidate,
        x: candidate.x,
        y: candidate.y,
        border: collisionBorder(candidate),
    }));
    return !overlapsAnother(
        bodies.find((body) => body.part === part),
        bodies,
    );
}

// 10a8:1543 bisects the incoming and outgoing directions, retaining word wrap.
export function orientPulley(world, part, pointer = null) {
    const previous = world.part(part.links[1]);
    const next = world.part(part.links[0]);
    if (!previous || (!next && !pointer)) return;
    const angle = (target) => {
        if (target.type === PartType.PULLEY || target === pointer)
            return word(direction(part.x - target.x, part.y - target.y) + 8192);
        const slot = Math.max(0, target.links.indexOf(part.id));
        return word(
            direction(
                part.x - target.x - target.ropes[slot].position[0],
                part.y - target.y - target.ropes[slot].position[1],
            ) + 8192,
        );
    };
    const first = angle(previous);
    const last = angle(next ?? pointer);
    const difference = word(last - first);
    const short = difference < 32768;
    const middle = short ? first + (difference >> 1) : last + (word(-difference) >> 1);
    const orientation = word(middle) >> 14;
    part.state = orientation;
    const lowFirst = orientation < 2 === short;
    const firstEnd = lowFirst ? 0 : 15;
    const lastEnd = lowFirst ? 15 : 0;
    if (orientation === 0 || orientation === 2) {
        const y = orientation === 0 ? 10 : 6;
        part.ropes[0].position = [firstEnd, y];
        part.ropes[1].position = [lastEnd, y];
    } else {
        const x = orientation === 1 ? 6 : 10;
        part.ropes[0].position = [x, firstEnd];
        part.ropes[1].position = [x, lastEnd];
    }
}

// 10a8:188f: dragging an appliance within an eight-pixel edge gap plugs it into a free socket.
export function connectAppliance(world, part, frameSize) {
    if (!(part.properties & 1)) return;
    const previous = world.part(part.plugs[0]);
    let target = null;
    let slot = 0;
    const nearby = world.orderedParts
        .filter(
            (candidate) =>
                candidate !== part &&
                candidate.properties & 2 &&
                !(candidate.appearance & Appearance.HIDDEN) &&
                candidate.x + candidate.width - part.x >= -8 &&
                candidate.x - part.x - part.width <= 8 &&
                candidate.y + candidate.height - part.y >= -8 &&
                candidate.y - part.y - part.height <= 8,
        )
        .reverse();
    for (const candidate of nearby) {
        if (candidate === previous) {
            target = candidate;
            slot = candidate.plugs.indexOf(part.id);
            break;
        }
        const free = candidate.plugs.indexOf(0xffff);
        if (free >= 0) {
            target = candidate;
            slot = free;
            break;
        }
    }
    if (previous && target !== previous) {
        previous.plugs = previous.plugs.map((id) => (id === part.id ? 0xffff : id));
        resetDesignPart(previous, frameSize);
    }
    part.plugs[0] = target?.id ?? 0xffff;
    if (target) {
        target.plugs[Math.max(0, slot)] = part.id;
        resetDesignPart(target, frameSize);
    }
}

// 10a8:19b6. Moving a source unplugs its consumers; moving an appliance searches again.
export function unplugPart(world, part, frameSize) {
    if (part.properties & 2) {
        for (const id of part.plugs) {
            const consumer = world.part(id);
            if (!consumer) continue;
            consumer.plugs[0] = 0xffff;
            resetDesignPart(consumer, frameSize);
        }
        part.plugs = [0xffff, 0xffff];
    } else {
        const source = world.part(part.plugs[0]);
        if (source) {
            source.plugs = source.plugs.map((id) => (id === part.id ? 0xffff : id));
            resetDesignPart(source, frameSize);
        }
        part.plugs[0] = 0xffff;
    }
    resetDesignPart(part, frameSize);
}

// 10a8:14b0 updates only the moved pulley and its immediately adjacent pulleys.
export function updatePulleys(world, part) {
    if (part.type === PartType.PULLEY) orientPulley(world, part);
    for (const id of part.links) {
        const adjacent = world.part(id);
        if (adjacent?.type === PartType.PULLEY) orientPulley(world, adjacent);
    }
}
