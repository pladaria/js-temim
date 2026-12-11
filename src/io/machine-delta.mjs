// A design patch is relative to the original level after its connections are bound.
// Keep IDs and array order: both can affect connection ownership and simulation order.
export function encodeMachineDelta(parts, original) {
    const baseline = new Map(original.map((part) => [part.id, part]));
    const changes = [];
    for (const part of parts) {
        const initial = baseline.get(part.id) ?? {};
        const fields = Object.fromEntries(
            Object.entries(part).filter(
                ([key, value]) => key !== 'id' && !equal(value, initial[key]),
            ),
        );
        const removed = Object.keys(initial).filter(
            (key) => key !== 'id' && !Object.hasOwn(part, key),
        );
        if (Object.keys(fields).length || removed.length || !baseline.has(part.id)) {
            const change = { id: part.id, fields: structuredClone(fields) };
            if (removed.length) change.removed = removed;
            changes.push(change);
        }
    }
    const delta = { changes };
    const order = parts.map((part) => part.id);
    if (
        !equal(
            order,
            original.map((part) => part.id),
        )
    )
        delta.order = order;
    return delta;
}

export function decodeMachineDelta(delta, original) {
    if (!isMachineDelta(delta)) throw new Error('Invalid machine delta');
    const baseline = new Map(original.map((part) => [part.id, part]));
    const changes = new Map(delta.changes.map((change) => [change.id, change]));
    if (changes.size !== delta.changes.length) throw new Error('Duplicate machine delta ID');
    const order = delta.order ?? original.map((part) => part.id);
    if (
        new Set(order).size !== order.length ||
        [...changes.keys()].some((id) => !order.includes(id))
    )
        throw new Error('Invalid machine delta order');
    return order.map((id) => {
        const initial = baseline.get(id);
        const change = changes.get(id);
        if (!initial && !change) throw new Error('Unknown machine delta ID');
        const part = { ...structuredClone(initial), ...structuredClone(change?.fields), id };
        for (const key of change?.removed ?? []) delete part[key];
        if (!Number.isInteger(part.type) || part.type < 0 || part.type >= 66)
            throw new Error('Invalid machine delta part type');
        return part;
    });
}

export function isMachineDelta(value) {
    return (
        record(value) &&
        Array.isArray(value.changes) &&
        value.changes.every(
            (change) =>
                record(change) &&
                validId(change.id) &&
                record(change.fields) &&
                !Object.hasOwn(change.fields, 'id') &&
                (change.removed === undefined ||
                    (Array.isArray(change.removed) &&
                        change.removed.every(
                            (key) =>
                                typeof key === 'string' &&
                                key !== 'id' &&
                                !Object.hasOwn(change.fields, key),
                        ))),
        ) &&
        (value.order === undefined || (Array.isArray(value.order) && value.order.every(validId)))
    );
}

function validId(id) {
    return Number.isSafeInteger(id) && id >= 0;
}

function record(value) {
    return value !== null && typeof value === 'object' && !Array.isArray(value);
}

function equal(first, second) {
    if (first === second) return true;
    if (Array.isArray(first))
        return (
            Array.isArray(second) &&
            first.length === second.length &&
            first.every((value, index) => equal(value, second[index]))
        );
    if (!record(first) || !record(second)) return false;
    const keys = Object.keys(first);
    return (
        keys.length === Object.keys(second).length &&
        keys.every((key) => Object.hasOwn(second, key) && equal(first[key], second[key]))
    );
}
