import assert from 'node:assert/strict';
import test from 'node:test';
import { encodeMachineDelta, decodeMachineDelta } from '../src/io/machine-delta.mjs';
import { PartType, createPart } from '../src/game/parts.mjs';

test('patches retain changed fields, nested connections and additions without mutating sources', () => {
    const original = [createPart(PartType.GEAR, 0, 20, 30), createPart(PartType.GEAR, 1, 100, 30)];
    const before = structuredClone(original);
    const parts = structuredClone(original);
    parts[0].x = -10;
    parts[0].plugs[0] = 2;
    parts.push(createPart(PartType.BELT, 2, 0, 0));
    parts[2].belt = [0, 1];
    const delta = encodeMachineDelta(parts, original);
    assert.deepEqual(delta.order, [0, 1, 2]);
    assert.deepEqual(
        delta.changes.map((change) => change.id),
        [0, 2],
    );
    assert.deepEqual(delta.changes[0].fields, { x: -10, plugs: [2, 0xffff] });
    assert.deepEqual(decodeMachineDelta(JSON.parse(JSON.stringify(delta)), original), parts);
    assert.deepEqual(original, before);
});

test('explicit order preserves removals and reordering; removed fields are not resurrected', () => {
    const original = [0, 1, 2].map((id) => createPart(PartType.BASEBALL, id, id * 20, 30));
    const parts = [structuredClone(original[2]), structuredClone(original[0])];
    delete parts[0].pulley;
    const delta = encodeMachineDelta(parts, original);
    assert.deepEqual(delta.order, [2, 0]);
    assert.deepEqual(delta.changes, [{ id: 2, fields: {}, removed: ['pulley'] }]);
    assert.deepEqual(decodeMachineDelta(delta, original), parts);
    assert.deepEqual(decodeMachineDelta(encodeMachineDelta([], original), original), []);
});

test('object property order does not create changes and unchanged part order is omitted', () => {
    const original = [createPart(PartType.BALLOON, 0, 20, 30)];
    const parts = [Object.fromEntries(Object.entries(original[0]).reverse())];
    const delta = encodeMachineDelta(parts, original);
    assert.deepEqual(delta, { changes: [] });
    assert.deepEqual(decodeMachineDelta(delta, original), original);
});
