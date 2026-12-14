import { PLAYFIELD } from '../game/editor.mjs';
import { ORIGINAL_INTERFACE } from '../data/interface.mjs';
import { SpriteRenderer } from './sprites.mjs';

// Compose at the game scale before resizing, so tiled parts and their connections
// share one coordinate system and cannot acquire gaps from independent rounding.
export class MachinePreview {
    constructor(sprites, renderScale = 1) {
        this.source = sprites;
        this.renderScale = renderScale;
        this.width = PLAYFIELD.right - PLAYFIELD.left;
        this.height = PLAYFIELD.bottom - PLAYFIELD.top;
    }

    image(world) {
        const signature = JSON.stringify([
            this.source.rasters.algorithm,
            this.source.ropeAntialiasing,
            world.visibleParts,
            world.beltAnchors ? [...world.beltAnchors] : null,
        ]);
        if (this.world === world && this.signature === signature) return this.canvas;
        if (!this.canvas) {
            this.canvas = document.createElement('canvas');
            this.canvas.width = this.width * this.renderScale;
            this.canvas.height = this.height * this.renderScale;
            this.context = this.canvas.getContext('2d', { alpha: false });
            this.renderer = new SpriteRenderer(this.context, this.source.resources, {
                rasterCache: this.source.rasters,
            });
        }
        const context = this.context;
        context.setTransform(this.renderScale, 0, 0, this.renderScale, 0, 0);
        context.imageSmoothingEnabled = false;
        context.fillStyle = ORIGINAL_INTERFACE.palette[3];
        context.fillRect(0, 0, this.width, this.height);
        this.renderer.ropeAntialiasing = this.source.ropeAntialiasing;
        // The playable world begins at (0, 0); the eight-pixel game border is UI.
        this.renderer.world(world);
        this.world = world;
        this.signature = signature;
        return this.canvas;
    }

    draw(context, world, { x, y, width, height, padding = 2 }) {
        const image = this.image(world);
        const scale = Math.min(
            (width - padding * 2) / this.width,
            (height - padding * 2) / this.height,
        );
        const drawWidth = this.width * scale;
        const drawHeight = this.height * scale;
        context.save();
        context.beginPath();
        context.rect(x, y, width, height);
        context.clip();
        context.imageSmoothingEnabled = true;
        context.imageSmoothingQuality = 'high';
        context.drawImage(
            image,
            x + (width - drawWidth) / 2,
            y + (height - drawHeight) / 2,
            drawWidth,
            drawHeight,
        );
        context.restore();
    }
}
