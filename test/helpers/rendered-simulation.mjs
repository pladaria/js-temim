import { Simulation } from '../../src/game/simulation.mjs';
import { MotionInterpolation } from '../../src/graphics/motion-interpolation.mjs';

export const RenderMode = Object.freeze({ ORIGINAL: 'original', SMOOTH: 'smooth' });

// Exercise the presentation boundary between native updates in the existing behavior tests.
// Both cases execute the same physics; smooth rendering additionally consumes multiple views.
export class RenderedSimulation extends Simulation {
    constructor(world, { renderMode = RenderMode.ORIGINAL, ...options } = {}) {
        super(world, options);
        this.renderMode = renderMode;
        this.interpolation = new MotionInterpolation();
    }

    update(options) {
        if (this.renderMode === RenderMode.SMOOTH) this.interpolation.capture(this.world);
        super.update(options);
        if (this.renderMode === RenderMode.SMOOTH)
            for (const alpha of [0, 0.3, 0.6, 0.9]) this.interpolation.view(this.world, alpha);
    }
}
