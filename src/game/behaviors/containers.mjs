import { Appearance, PartType } from '../parts.mjs';
import { RopePull } from '../ropes.mjs';

// 1048:082b, 0e23 and 1080:04b8 share this force threshold.
export function resistPull(runtime, source, target, _slot, flags, _mass, force) {
    if (flags === RopePull.SLACK) {
        const line = runtime.ropes.line(target);
        if (line) line.slackCount = (line.slackCount ?? 0) + 1;
        return 0;
    }
    const threshold = target.force * (source.part.type === PartType.TEETER_TOTTER ? 1 : 2);
    return force < threshold ? 1 : 0;
}

export const cage = {
    pull(runtime, source, target, slot, flags, mass, force) {
        if (resistPull(runtime, source, target, slot, flags, mass, force)) return 1;
        if (flags === RopePull.UP) {
            // 1048:1854 changes the integer position only; integration keeps its own history.
            target.y -= Math.round(20 * (runtime.motionTimeScale ?? 1));
            target.part.y = target.y;
            target.part.secondaryState++;
            runtime.refreshShape(target);
        }
        return 0;
    },
};

export const bucket = {
    pull: resistPull,
    contact(_runtime, mover, target) {
        const center = mover.previousX + (mover.part.width >> 1);
        return (
            mover.velocityY < 1 || center <= target.previousX + 4 || target.previousX + 32 <= center
        );
    },
};

// 1090:1480. Called three times per tick, around mass and movement processing.
export function collectBucketContents(runtime, bucket) {
    const contents = [];
    for (const body of runtime.bodies) {
        if (
            body === bucket ||
            body.part.type === PartType.CAGE ||
            body.part.appearance & Appearance.HIDDEN
        )
            continue;
        const center = body.previousX + (body.part.width >> 1);
        const bottom =
            body.previousY + body.part.height - (body.part.type === PartType.ROCKET ? 12 : 0);
        if (!(bucket.previousX + 4 < center && center < bucket.previousX + 32)) continue;
        if (
            !(body.contact?.target === bucket && body.velocityY > 0) &&
            !(bucket.previousY + 20 < bottom && bottom < bucket.previousY + bucket.part.height + 4)
        )
            continue;
        if (!bucket.contents?.includes(body))
            runtime.playImpactSound(PartType.BUCKET, body.velocityY - bucket.velocityY);
        contents.unshift(body);
        body.part.properties |= 0x10;
        body.velocityX = bucket.velocityX;
        body.velocityY = bucket.velocityY;
        body.timer = bucket.y + 20;
        body.part.clipBottom = body.timer;
    }
    // 1090:1480 / 158b: collision sweeps consult the latest collected load list.
    // Keep ownership directional: a passenger can still strike the bucket's interior.
    bucket.contents = contents;
    return contents;
}

// 1090:15c8 snaps both fixed-point coordinates after carrying the load.
export function carryBucketContents(runtime, bucket, contents) {
    const dx = bucket.x - bucket.previousX;
    const dy = bucket.y - bucket.previousY;
    if (!dx && !dy) return;
    for (const body of contents) {
        runtime.setPosition(body, body.x + dx, body.y + dy);
        runtime.refreshShape(body);
    }
}
