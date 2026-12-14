import { ExtraEffect } from '../../data/extra-audio.mjs';
import { Appearance, PartType } from '../parts.mjs';
import { signed, word } from '../math.mjs';

const opposite = (part) => (part.appearance & Appearance.FLIP_X ? -1 : 1);

// 1088:0f4b. A collision, nearby cat or a mechanical impact restarts the full countdown.
export function startMouseMotor(runtime, body) {
    if (!body.part.secondaryState) runtime.sound(13);
    body.part.secondaryState = opposite(body.part);
    body.timer = 100;
}

function drivePartner(runtime, body, direction) {
    const partner = runtime.beltPartner(body);
    if (partner && !(partner.part.appearance & Appearance.PRIORITY_UPDATE))
        partner.part.secondaryState = direction;
}

export const mouseMotor = {
    update(runtime, body) {
        if (
            !body.part.secondaryState &&
            runtime
                .nearby(body, {
                    left: -16,
                    right: 16,
                    top: 0,
                    bottom: 0,
                    moving: true,
                    fixed: false,
                })
                .some(({ body: other }) => other.part.type === PartType.POKEY_THE_CAT)
        )
            startMouseMotor(runtime, body);
        drivePartner(runtime, body, body.part.secondaryState);
        if (body.part.secondaryState) {
            body.part.state ^= 1;
            if (--body.timer === 0) body.part.secondaryState = 0;
        }
    },
    contact(runtime, _mover, target) {
        startMouseMotor(runtime, target);
        return true;
    },
};

// 1068:01ca. Electrical motors animate backwards and transmit the opposite default direction.
export const electricMotor = {
    reset(_runtime, body) {
        body.part.beltPosition = [body.part.appearance & Appearance.FLIP_X ? 37 : 0, 13];
        body.part.beltWidth = 18;
    },
    update(runtime, body) {
        drivePartner(runtime, body, body.part.secondaryState ? -opposite(body.part) : 0);
        if (body.part.secondaryState) {
            runtime.loopSample(ExtraEffect.ELECTRIC_MOTOR_LOOP);
            body.part.state = body.part.state === 0 ? 2 : body.part.state - 1;
        }
    },
};

// 10d0:0f9e. Incoming wind leaves a twenty-tick countdown; decrement precedes transmission.
export const windmill = {
    update(runtime, body) {
        body.part.secondaryState = body.secondaryTimer && --body.secondaryTimer ? 1 : 0;
        drivePartner(runtime, body, body.part.secondaryState ? opposite(body.part) : 0);
        if (body.part.secondaryState) runtime.setState(body, (body.part.state + 1) % 4);
    },
};

function gearNeighbors(runtime, body) {
    return [
        ...body.gearNeighbors.map((id) => [runtime.body(id), -1]),
        [runtime.beltPartner(body), 1],
    ];
}

// 1078:187e. Contacting teeth reverse direction; a belt preserves direction.
function transmitGear(runtime, sender, receiver, polarity, jammed) {
    const expected = sender.part.secondaryState * polarity;
    if (!receiver.part.secondaryState) receiver.part.secondaryState = expected;
    else if (receiver.part.secondaryState !== expected) jammed = true;
    if (receiver.part.type === PartType.GEAR && !(receiver.part.appearance & Appearance.HANDLED)) {
        receiver.part.appearance |= Appearance.HANDLED;
        for (const [next, sign] of gearNeighbors(runtime, receiver))
            if (next && !(next.part.appearance & Appearance.PRIORITY_UPDATE))
                jammed = transmitGear(runtime, receiver, next, sign, jammed);
    }
    return jammed;
}

// 1078:1950. Clear a gear's pending rotation before visiting its neighbors, breaking cycles.
function turnGear(runtime, body, jammed) {
    runtime.setState(body, (body.part.state + body.part.secondaryState + 4) % 4);
    body.part.secondaryState = 0;
    for (const [next] of gearNeighbors(runtime, body)) {
        if (!next || !next.part.secondaryState || next.part.appearance & Appearance.PRIORITY_UPDATE)
            continue;
        if (jammed) next.part.secondaryState = 0;
        if (next.part.type === PartType.GEAR) turnGear(runtime, next, jammed);
    }
}

export const gear = {
    // 1078:177b uses design coordinates and four exact 32-pixel neighbor offsets.
    reset(runtime, body) {
        body.gearNeighbors = [null, null, null, null];
        for (const other of runtime.targets) {
            if (other === body || other.part.type !== PartType.GEAR) continue;
            const dx = body.initialX - other.initialX;
            const dy = body.initialY - other.initialY;
            if (dy === 0 && dx === 32) body.gearNeighbors[0] = other.part.id;
            else if (dy === 0 && dx === -32) body.gearNeighbors[1] = other.part.id;
            else if (dx === 0 && dy === 32) body.gearNeighbors[2] = other.part.id;
            else if (dx === 0 && dy === -32) body.gearNeighbors[3] = other.part.id;
        }
    },
    update(runtime, body) {
        if (!body.part.secondaryState) return;
        body.part.appearance |= Appearance.HANDLED;
        let jammed = false;
        for (const id of body.gearNeighbors) {
            const other = runtime.body(id);
            if (other) jammed = transmitGear(runtime, body, other, -1, jammed);
        }
        if (jammed) body.part.secondaryState = 0;
        turnGear(runtime, body, jammed);
    },
    // 1078:1668 / 15b8..163a. Preserve wraparound direction and negative saturation quirks.
    contact(_runtime, mover, target) {
        let delta = target.part.state - target.previousState;
        if (delta >= 2) delta = -1;
        else if (delta < -1) delta = 1;
        if (!delta) return true;
        if (mover.part.type === PartType.BALLOON) {
            mover.part.secondaryState = 1;
            return true;
        }
        const edge = (mover.contact.borderIndex + (delta < 0 ? 4 : 0)) & 7;
        const vectors = [
            [1, 0],
            [1, 1],
            [0, 1],
            [-1, 1],
            [-1, 0],
            [-1, -1],
            [0, -1],
            [1, -1],
        ];
        const speed = edge & 1 ? 2048 : 4096;
        for (const [axis, sign] of vectors[edge].entries()) {
            if (!sign) continue;
            const field = axis === 0 ? 'velocityX' : 'velocityY';
            mover[field] = signed(mover[field] + sign * speed);
            if (sign > 0) mover[field] = Math.min(speed, mover[field]);
            else if (mover[field] < speed) mover[field] = -speed;
        }
        return true;
    },
};

function outputPower(runtime, body) {
    for (const id of body.part.plugs) {
        const consumer = runtime.body(id);
        if (consumer) consumer.part.secondaryState = body.part.secondaryState;
    }
}

// 1078:1a0a / 1a7d. Plug presence occupies the high two bits of the generator's sprite state.
export const generator = {
    reset(runtime, body) {
        body.part.beltPosition = [56, 18];
        body.part.beltWidth = 12;
        body.part.state =
            (body.part.state & 3) |
            (body.part.plugs[0] !== 0xffff ? 4 : 0) |
            (body.part.plugs[1] !== 0xffff ? 8 : 0);
    },
    update(runtime, body) {
        const partner = runtime.beltPartner(body);
        if (
            body.part.secondaryState &&
            partner?.part.type === PartType.GEAR &&
            partner.previousState === partner.olderState
        )
            body.part.secondaryState = 0;
        if (body.part.secondaryState) {
            runtime.loopSample(ExtraEffect.GENERATOR_LOOP);
            const frame = body.part.state & 3;
            runtime.setState(
                body,
                (body.part.state & ~3) | ((frame + Math.sign(body.part.secondaryState) + 4) & 3),
            );
        }
        outputPower(runtime, body);
    },
};

// 1070:008c / 0103 / 0000. The switch supplies both sockets while displaced from its design state.
export const lightSwitch = {
    reset(runtime, body) {
        body.part.state =
            (body.part.state & 4) |
            (body.part.plugs[0] !== 0xffff ? 1 : 0) |
            (body.part.plugs[1] !== 0xffff ? 2 : 0);
    },
    update(runtime, body) {
        body.part.appearance |= Appearance.HANDLED;
        outputPower(runtime, body);
    },
    contact(runtime, mover, target) {
        const positive = !(word(mover.contact.angle + 0x4000) & 0x8000);
        if ((target.part.state < 4 && positive) || (target.part.state >= 4 && !positive)) {
            target.part.state ^= 4;
            runtime.refreshShape(target);
            runtime.sound(17);
        }
        target.part.secondaryState = target.part.state === target.initialState ? 0 : 1;
        if (mover.part.type === PartType.BULLET) mover.velocityX--;
        return false;
    },
};
