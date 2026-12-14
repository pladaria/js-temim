import { STARTUP_FRAMES } from '../data/startup.mjs';
import { World } from './world.mjs';
import { Simulation } from './simulation.mjs';
import { MotionInterpolation } from '../graphics/motion-interpolation.mjs';

// 10c0:0000 alternates two ordinary machines. Their machinery provides the animation;
// there is no replacement motion script. The loop ends after ticks 0x110 and 0x152.
const DEMONSTRATIONS = Object.freeze([
    { id: 200, ticks: 273, camera: { x: -8, y: 0 } },
    { id: 201, ticks: 339, camera: { x: -16, y: 0 } },
]);

export class Demonstration {
    constructor(resources, options = {}, index = 0) {
        this.resources = resources;
        this.options = { ...options };
        this.index = index;
        this.open();
    }

    open() {
        this.definition = DEMONSTRATIONS[this.index];
        this.world = new World(this.resources.scene(this.definition.id));
        this.simulation = new Simulation(this.world, this.options);
        this.interpolation = new MotionInterpolation();
        this.options.audio?.playMusic(this.world.puzzle.musicId);
    }

    get updatesPerSecond() {
        return this.simulation.updatesPerSecond;
    }

    render(alpha) {
        return this.interpolation.view(this.world, alpha);
    }

    update() {
        this.interpolation.capture(this.world);
        this.simulation.update();
        if (this.world.ticks < this.definition.ticks) return false;
        this.options.audio?.stopEffects();
        this.index = (this.index + 1) % DEMONSTRATIONS.length;
        this.open();
        return true;
    }
}

// 10c0:0000: two sprites move beside the centered Dynamix logo, then hold for 1.5 s.
export class PublisherIntro {
    constructor(audio) {
        this.audio = audio;
        this.index = 0;
        this.hold = 0;
        audio?.stopMusic();
    }

    get frame() {
        return STARTUP_FRAMES[this.index];
    }

    update(milliseconds = 55) {
        if (this.index === STARTUP_FRAMES.length - 1) {
            this.hold += milliseconds;
            return this.hold >= 1555;
        }
        this.index++;
        if (this.frame[0][2] === 0) this.audio?.playEffect(20);
        if (this.index === STARTUP_FRAMES.length - 1) this.audio?.playEffect(19);
        return false;
    }
}
