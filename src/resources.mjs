import { EXTRA_EFFECT_FILES } from './data/extra-audio.mjs';
import { PrsArchive } from './io/prs.mjs';
import { decodeBitmap, decodeShapeTable } from './io/bitmap.mjs';
import { decodePuzzle } from './io/puzzle.mjs';
import { decodeText } from './io/binary.mjs';
import { vgaShapeId } from './game/parts.mjs';

export class Resources {
    constructor(baseUrl, fetchResource = globalThis.fetch.bind(globalThis)) {
        this.baseUrl = baseUrl;
        this.fetch = fetchResource;
        this.shapes = new Map();
        this.encodedEffects = new Map();
    }

    async bytes(name) {
        const response = await this.fetch(new URL(name, this.baseUrl));
        if (!response.ok)
            throw new Error(`Could not load original asset ${name}: ${response.status}`);
        return new Uint8Array(await response.arrayBuffer());
    }

    async load() {
        const [gameBytes, graphicsBytes, ...extraSounds] = await Promise.all([
            this.bytes('TIMWIN.PRS'),
            this.bytes('TIM256.PRS'),
            ...Object.values(EXTRA_EFFECT_FILES).map((url) => this.bytes(url)),
        ]);
        Object.keys(EXTRA_EFFECT_FILES).forEach((id, index) => {
            this.encodedEffects.set(id, extraSounds[index]);
        });
        this.game = new PrsArchive(gameBytes, 'TIMWIN.PRS');
        this.graphics = new PrsArchive(graphicsBytes, 'TIM256.PRS');
        this.puzzles = this.game.entries
            .filter((entry) => entry.type === 'LEV' && entry.id <= 160)
            .map((entry) => decodePuzzle(entry.data, { id: entry.id }));
        if (this.puzzles.length !== 160) throw new Error('The original 160 puzzles are required');
        this.passwords = decodeText(this.game.get('TXT', 10).data).trim().split(/\r?\n/);
        for (const entry of this.graphics.entries) {
            if (entry.type !== 'BMP') continue;
            const bitmap = decodeBitmap(entry.data);
            const frames = decodeShapeTable(this.graphics.get('Pak', entry.id).data, bitmap);
            this.shapes.set(entry.id, { bitmap, frames, canvas: null });
        }
        return this;
    }

    puzzle(id) {
        const puzzle = this.puzzles.find((item) => item.id === id);
        if (!puzzle) throw new RangeError(`Unknown puzzle ${id}`);
        return structuredClone(puzzle);
    }

    scene(id) {
        return decodePuzzle(this.game.get('LEV', id).data, { id, freeform: true });
    }

    shape(type) {
        const shape = this.shapes.get(vgaShapeId(type));
        if (!shape) throw new RangeError(`Missing original VGA shape for type ${type}`);
        return shape;
    }

    async machine(name) {
        return decodePuzzle(await this.bytes(name), { freeform: true });
    }
}
