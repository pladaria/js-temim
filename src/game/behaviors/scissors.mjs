import { Appearance, PartType } from '../parts.mjs';

// 10a0:00be / 01a9 / 024a, blade lines at DS:249c / 24a4.
export const scissors = {
    contact(_runtime, mover, target) {
        const edge = mover.contact.borderIndex;
        if (target.part.appearance & Appearance.FLIP_X) {
            if ([1, 2, 4, 5].includes(edge)) target.part.secondaryState = 1;
            else if (edge === 7 && mover.part.type === PartType.BALLOON)
                mover.part.secondaryState = 1;
        } else {
            if ([0, 1, 5, 6].includes(edge)) target.part.secondaryState = 1;
            else if (edge === 3 && mover.part.type === PartType.BALLOON)
                mover.part.secondaryState = 1;
        }
        return true;
    },
    update(runtime, body) {
        if (!body.part.secondaryState || body.part.state !== 0) return;
        const flipped = !!(body.part.appearance & Appearance.FLIP_X);
        runtime.ropes.cut(body, { x1: flipped ? 0 : 22, y1: 15, x2: flipped ? 16 : 39, y2: 15 });
        runtime.setState(body, 1);
        runtime.sound(16);
    },
};
