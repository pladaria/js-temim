import { PartType, PART_NAMES, partDefinition } from './parts.mjs';
import { POSITION_SCALE, atmosphere, integrateMotion } from './atmosphere.mjs';

const FREE_FLIGHT_TYPES = new Set([
    PartType.BOWLING_BALL,
    PartType.BASKETBALL,
    PartType.BASEBALL,
    PartType.CANNONBALL,
    PartType.TENNIS_BALL,
    PartType.SUPER_BALL,
    PartType.EIGHT_BALL,
]);
const PASSIVE_TYPES = new Set([
    PartType.BRICK_WALL,
    PartType.WOOD_WALL,
    PartType.DIRT_WALL,
    PartType.INCLINE,
    PartType.CHEESE,
    PartType.NAIL,
]);

export class PendingMechanicError extends Error {
    constructor(message) {
        super(message);
        this.name = 'PendingMechanicError';
    }
}

// A deliberately bounded port: unresolved interactions stop before changing the world.
// They must be implemented from 1080:1464 / 1050:* / the part callbacks, not guessed.
export class Simulation {
    constructor(world) {
        this.world = world;
        this.design = world.snapshot();
        const unsupported = world.visibleParts.filter(
            (part) => !FREE_FLIGHT_TYPES.has(part.type) && !PASSIVE_TYPES.has(part.type),
        );
        if (unsupported.length) {
            const names = [...new Set(unsupported.map((part) => PART_NAMES[part.type]))];
            throw new PendingMechanicError(`Part behaviors still to port: ${names.join(', ')}.`);
        }
        this.bodies = world.visibleParts
            .filter((part) => FREE_FLIGHT_TYPES.has(part.type))
            .map((part) => ({
                part,
                x: part.x,
                y: part.y,
                positionX: part.x * POSITION_SCALE,
                positionY: part.y * POSITION_SCALE,
                velocityX: 0,
                velocityY: 0,
                force: 0,
                mass: partDefinition(part.type).mass,
                environment: atmosphere(world.puzzle.gravity, world.puzzle.airPressure, part.type),
            }));
    }

    update() {
        const proposals = this.bodies.map((body) => {
            const next = { ...body };
            integrateMotion(next, body.environment);
            return next;
        });
        for (const body of proposals) {
            for (const other of this.world.visibleParts) {
                if (other.id === body.part.id) continue;
                const proposed = proposals.find((item) => item.part.id === other.id);
                const x = proposed?.x ?? other.x;
                const y = proposed?.y ?? other.y;
                const left = Math.min(body.x, body.part.x);
                const top = Math.min(body.y, body.part.y);
                const right = Math.max(body.x, body.part.x) + body.part.width;
                const bottom = Math.max(body.y, body.part.y) + body.part.height;
                if (left < x + other.width && right > x && top < y + other.height && bottom > y) {
                    throw new PendingMechanicError(
                        'Collision response is not ported yet (1050:02db and 1090:0644). ' +
                            'The simulation stopped before resolving this contact.',
                    );
                }
            }
        }
        this.bodies = proposals;
        for (const body of this.bodies) {
            body.part.x = body.x;
            body.part.y = body.y;
        }
        this.world.ticks++;
    }

    stop() {
        this.world.restore(this.design);
    }
}
