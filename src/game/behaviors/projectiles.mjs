import { Appearance, PartType } from '../parts.mjs';
import { RopePull } from '../ropes.mjs';

function fire(runtime, source, type) {
    const flipped = !!(source.part.appearance & Appearance.FLIP_X);
    const bullet = type === PartType.BULLET;
    const x = source.x + (bullet ? (flipped ? -32 : 36) : flipped ? -48 : 97);
    const y = source.y + (bullet ? 3 : -7);
    const body = runtime.spawn(type, x, y, 'moving');
    body.previousX = body.olderX = x + (flipped ? 24 : -24);
    body.previousY = body.olderY = y + (bullet ? 0 : 8);
    body.velocityX = flipped ? -12288 : 12288;
    body.velocityY = bullet ? 0 : -4096;
    if (bullet && flipped) body.part.appearance |= Appearance.FLIP_X;
    runtime.clampVelocity(body);
    runtime.refreshShape(body);
}

// 1048:125a: the fuse pauses on frame 7 before firing on frame 9.
export const cannon = {
    reset(_runtime, body) {
        body.fuse = [body.part.appearance & Appearance.FLIP_X ? 62 : 1, 3];
    },
    update(runtime, body) {
        const part = body.part;
        if (!part.secondaryState && body.secondaryTimer > 20) part.secondaryState = 1;
        if (!part.secondaryState || part.state === 11) return;
        if (part.state !== 7 || ++body.secondaryTimer > 3) part.state++;
        runtime.refreshShape(body);
        if (part.state === 8) runtime.sound(6);
        if (part.state === 9) fire(runtime, body, PartType.CANNONBALL);
    },
};

// 1078:1b3e / 1cfd. The trigger latches; a gun fires once per machine run.
export const gun = {
    reset(_runtime, body) {
        body.part.ropes[0].position = [body.part.appearance & Appearance.FLIP_X ? 42 : 18, 18];
    },
    update(runtime, body) {
        if (!body.part.secondaryState || body.part.state === 6) return;
        runtime.setState(body, body.part.state + 1);
        if (body.part.state === 2) runtime.sound(11);
        if (body.part.state === 3) fire(runtime, body, PartType.BULLET);
    },
    pull(runtime, _source, target, _slot, flags) {
        if (flags === RopePull.SLACK) {
            const line = runtime.ropes.line(target);
            if (line) line.slackCount = (line.slackCount ?? 0) + 1;
            return 0;
        }
        const direction =
            target.part.appearance & Appearance.FLIP_X ? RopePull.RIGHT : RopePull.LEFT;
        const reverse = direction === RopePull.RIGHT ? RopePull.LEFT : RopePull.RIGHT;
        const horizontal = flags & (RopePull.LEFT | RopePull.RIGHT);
        if (horizontal === reverse || (horizontal === direction && target.part.secondaryState))
            return 1;
        if (!(flags & RopePull.PROBE) && horizontal === direction && !target.part.secondaryState)
            target.part.secondaryState = 1;
        return 0;
    },
};
