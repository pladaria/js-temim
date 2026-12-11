import { resistPull } from './containers.mjs';

// 1058:1591 is called on creation. These collision outlines do not follow later sprite changes.
export const title = {
    reset(_runtime, body) {
        body.part.ropes[0].position = [body.part.width >> 1, 0];
        body.borderFrozen = true;
    },
};
export const credits = {
    ...title,
    pull: resistPull,
    update(runtime, body) {
        if (body.part.state === 1 && body.velocityX !== 0) {
            runtime.setState(body, 3);
            runtime.sound(3);
        }
    },
};
