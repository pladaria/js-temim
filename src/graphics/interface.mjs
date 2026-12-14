import { ORIGINAL_INTERFACE } from '../data/interface.mjs';
import { MachinePreview } from './machine-preview.mjs';
import { PUZZLE_LIST } from '../input/puzzle-list.mjs';
import {
    texts as TEXT,
    formatText,
    puzzleText,
    puzzleHeading,
    language,
} from '../localization.mjs';
import { ORIGINAL_CURSORS } from '../data/cursors.mjs';
import { PartType, partDefinition } from '../game/parts.mjs';
import { PLAYFIELD } from '../game/editor.mjs';
import { INTERFACE_FONT, PANEL_LABEL_FONT, layoutParagraph } from './text.mjs';

const ASSET = Object.freeze({
    PANEL: 74,
    BORDERS: 100,
    SCORE: 70,
    DIGITS: 71,
    PARTS: 90,
    RUNNER: 101,
    HANDLES: 80,
});
const COLOR = ORIGINAL_INTERFACE.palette;
const PLAQUE_TEXT_OFFSET_Y = 0.5;
const PANEL_LABEL_BASELINE = 14;
// Glyph rectangles inside the three original, prelettered control-panel plaques.
const PANEL_LABEL_GLYPHS = Object.freeze({
    3: { left: 26, top: 7, width: 81, height: 7 },
    4: { left: 16, top: 7, width: 77, height: 7 },
    5: { left: 24, top: 7, width: 48, height: 9 },
});

// Draw calls, resource IDs and coordinates come from TEMIM 1.02, not OpenTIM.
// See docs/interface-reference.md for the original function addresses.
export class InterfaceRenderer {
    constructor(context, sprites, { renderScale = 1 } = {}) {
        this.context = context;
        this.sprites = sprites;
        this.renderScale = renderScale;
        this.width = context.canvas.width / renderScale;
        this.height = context.canvas.height / renderScale;
        this.regions = [];
        this.cursorImages = new Map();
        this.panelLabels = new Map();
        this.waveImages = new Map();
        this.paragraphLayouts = new Map();
        this.preview = new MachinePreview(sprites, renderScale);
    }

    begin() {
        this.regions.length = 0;
        this.context.setTransform(this.renderScale, 0, 0, this.renderScale, 0, 0);
        this.context.imageSmoothingEnabled = false;
        this.context.font = INTERFACE_FONT;
        this.context.fontKerning = 'none';
        this.context.textAlign = 'left';
        this.context.textBaseline = 'alphabetic';
        // 1040:0ac5: paragraph advance is TEXTMETRIC.tmAscent + 1.
        const metrics = this.context.measureText('Mg');
        this.lineHeight = Math.round(metrics.fontBoundingBoxAscent) + 1;
        this.context.textBaseline = 'top';
    }

    text(text, x, y, { color = COLOR[0], align = 'left', font = INTERFACE_FONT, maxWidth } = {}) {
        this.context.font = font;
        this.context.fillStyle = color;
        this.context.textAlign = align;
        this.context.textBaseline = 'top';
        // 1040:0b3c removes GDI's internal leading to address the character box.
        // Canvas 'top' already addresses the em box: do not subtract a GDI offset.
        // Snap to backing pixels so high-resolution text can use fractional game coordinates.
        const pixelY = Math.round(y * this.renderScale) / this.renderScale;
        this.context.fillText(text, Math.round(x), pixelY, maxWidth);
    }

    clip(x, y, width, height, draw) {
        this.context.save();
        this.context.beginPath();
        this.context.rect(x, y, width, height);
        this.context.clip();
        draw();
        this.context.restore();
    }

    region(x, y, right, bottom, action, cursor = 0) {
        this.regions.push({ x, y, width: right - x + 1, height: bottom - y + 1, action, cursor });
    }

    image(frame, x, y, asset = ASSET.PANEL) {
        this.sprites.frame(asset, frame, x, y);
    }

    line(x1, y1, x2, y2, color) {
        this.context.strokeStyle = color;
        this.context.lineWidth = 1;
        this.context.beginPath();
        this.context.moveTo(x1 + 0.5, y1 + 0.5);
        this.context.lineTo(x2 + 0.5, y2 + 0.5);
        this.context.stroke();
    }

    fill(x, y, width, height, color) {
        this.context.fillStyle = color;
        this.context.fillRect(x, y, width, height);
    }

    tile(frame, x, y, width, height, asset = ASSET.PANEL, stepX = 8, stepY = 8) {
        this.clip(x, y, width, height, () => {
            for (let row = y; row < y + height; row += stepY) {
                for (let column = x; column < x + width; column += stepX) {
                    this.image(frame, column, row, asset);
                }
            }
        });
    }

    // 1060:0000: wood-filled frame, including the original lower-left drop shadow.
    woodenPanel(left, top, right, bottom, shadow = false) {
        const border = ASSET.BORDERS;
        if (shadow) {
            this.fill(left - 12, top + 12, right - left, bottom - top, COLOR[0]);
            this.image(37, left - 15, top + 7, border);
            this.image(38, left - 15, bottom - 9, border);
            this.image(39, right - 32, bottom - 9, border);
        }
        this.tile(42, left, top, right - left, bottom - top, border, 128, 32);
        for (let x = left; x < right; x += 8) {
            this.image(18, x, top - 4, border);
            this.image(19, x, bottom, border);
        }
        for (let y = top; y < bottom; y += 8) {
            this.image(16, left - 4, y, border);
            this.image(17, right, y, border);
        }
        this.image(12, left - 7, top - 7, border);
        this.image(13, right - 17, top - 7, border);
        this.image(14, left - 7, bottom - 17, border);
        this.image(15, right - 17, bottom - 17, border);
    }

    // 1060:042c: the pale paper inset and its four distinct corner sprites.
    paper(left, top, width, height) {
        this.tile(58, left, top, width, height, ASSET.PANEL, 32, 32);
        this.line(left, top + 1, left + width, top + 1, COLOR[15]);
        this.line(left + width - 1, top, left + width - 1, top + height, COLOR[15]);
        this.line(left, top, left + width, top, COLOR[14]);
        this.line(left, top, left, top + height, COLOR[6]);
        for (let y = top + 19; y < top + height; y += 8) this.image(14, left - 2, y);
        for (let x = left + 16; x < left + width; x += 8) {
            this.image(15, x, top + height - 4);
        }
        this.image(10, left - 7, top - 4);
        this.image(11, left + width - 16, top - 4);
        this.image(12, left - 7, top + height - 16);
        this.image(13, left + width - 19, top + height - 14);
    }

    // 1060:07ed: inset used by the preview, puzzle list and password field.
    inset(x, y, width, height, color = COLOR[3]) {
        const border = ASSET.BORDERS;
        this.fill(x, y, width, height, color);
        for (let column = x; column < x + width; column += 8) {
            this.image(26, column, y - 8, border);
            this.image(27, column, y + height, border);
        }
        for (let row = y; row < y + height; row += 8) {
            this.image(24, x - 8, row, border);
            this.image(25, x + width, row, border);
        }
        this.image(20, x - 8, y - 8, border);
        this.image(21, x + width - 8, y - 8, border);
        this.image(22, x - 8, y + height - 5, border);
        this.image(23, x + width - 8, y + height - 8, border);
    }

    // 1060:0661: tiled, raised surround used for the selector arrow controls.
    raised(x, y, width, height) {
        this.tile(43, x + 8, y + 8, width - 16, height - 16);
        for (let row = y + 8; row < y + height - 8; row += 8) {
            this.image(54, x, row);
            this.image(55, x + width - 8, row);
        }
        for (let column = x + 8; column < x + width - 8; column += 8) {
            this.image(56, column, y);
            this.image(57, column, y + height - 8);
        }
        this.image(50, x, y);
        this.image(51, x + width - 16, y);
        this.image(52, x, y + height - 16);
        this.image(53, x + width - 16, y + height - 16);
        if (height > 32) {
            // Repair the shipped middle tile's yellow stripe using the clean corner edge.
            const shape = this.sprites.resources.shape(ASSET.PANEL);
            const corner = shape.frames[50];
            this.sprites.frameRegion(
                ASSET.PANEL,
                50,
                { x: 0, y: corner.height - 1, width: 8, height: 1 },
                x,
                y + 16,
                8,
                height - 32,
            );
        }
    }

    // 1060:025a: size is supplied by the caller, not by a redesigned button layout.
    plaque(text, x, y, width) {
        this.image(0, x, y);
        for (let column = x + 24; column < x + width - 24; column += 8) {
            this.image(1, column, y + 2);
        }
        this.image(2, x + width - 24, y);
        const maxWidth = width - 32;
        const extent = Math.min(maxWidth, this.context.measureText(text).width);
        const left = x + ((width - extent) >> 1);
        this.text(text, left - 1, y + 6 + PLAQUE_TEXT_OFFSET_Y, { color: COLOR[15], maxWidth });
        this.text(text, left, y + 5 + PLAQUE_TEXT_OFFSET_Y, { color: COLOR[5], maxWidth });
    }

    panelLabelImage(frameIndex) {
        let plate = this.panelLabels.get(frameIndex);
        if (!plate) {
            const shape = this.sprites.resources.shape(ASSET.PANEL);
            const frame = shape.frames[frameIndex];
            const glyphs = PANEL_LABEL_GLYPHS[frameIndex];
            plate = document.createElement('canvas');
            plate.width = frame.width;
            plate.height = frame.height;
            const context = plate.getContext('2d');
            const atlas = this.sprites.surface(shape);
            context.imageSmoothingEnabled = false;
            context.drawImage(
                atlas,
                frame.x,
                frame.y,
                frame.width,
                frame.height,
                0,
                0,
                frame.width,
                frame.height,
            );
            // Restore the gradient under the lettering from a clean original column.
            // Keep the surrounding rivets, border and ornaments byte-for-byte intact.
            context.drawImage(
                atlas,
                frame.x + 14,
                frame.y + glyphs.top,
                1,
                glyphs.height,
                glyphs.left,
                glyphs.top,
                glyphs.width,
                glyphs.height,
            );
            this.panelLabels.set(frameIndex, plate);
        }
        return plate;
    }

    panelLabel(frameIndex, text, x, y) {
        const plate = this.panelLabelImage(frameIndex);
        this.sprites.image(plate, x, y);
        this.context.save();
        this.context.font = PANEL_LABEL_FONT;
        this.context.textAlign = 'center';
        this.context.textBaseline = 'alphabetic';
        this.context.fillStyle = COLOR[5];
        const metrics = this.context.measureText(text);
        const height = metrics.actualBoundingBoxAscent + metrics.actualBoundingBoxDescent;
        if (height > 10) this.context.font = `bold ${(11 * 10) / height}px serif`;
        this.context.fillText(
            text,
            x + plate.width / 2,
            y + PANEL_LABEL_BASELINE,
            plate.width - 28,
        );
        this.context.restore();
    }

    // 1060:033b: original CONTINUE/YES/NO buttons use these cap and stem images.
    labelButton(text, x, y, action, pressed = false) {
        const measured = Math.ceil(this.context.measureText(text).width);
        const rounded = (measured + 7) & ~7;
        const state = Number(pressed);
        this.image(44 + state, x, y);
        for (let column = x + 8; column < x + rounded + 8; column += 8) {
            this.image(46 + state, column, y);
        }
        this.image(48 + state, x + rounded + 8, y);
        this.text(text, x + ((rounded - measured) >> 1) + 8 - state, y + 4 + state * 2, {
            color: COLOR[5],
        });
        this.region(x, y, x + rounded + 23, y + 16, action);
    }

    // 10b0:0676/0795: center the wrapped block, not each individual line.
    paragraph(text, x, y, width, height, { lineSpacing = 0 } = {}) {
        const key = JSON.stringify([language, text, width, height, lineSpacing]);
        let cached = this.paragraphLayouts.get(key);
        if (!cached) {
            let font = INTERFACE_FONT;
            let lineHeight = this.lineHeight + lineSpacing;
            let layout;
            for (let size = 9; size >= 6; size -= 0.5) {
                if (size < 9) {
                    font = `${ORIGINAL_INTERFACE.font.weight} ${size}px sans-serif`;
                    this.context.font = font;
                    this.context.textBaseline = 'alphabetic';
                    const metrics = this.context.measureText(
                        /^(zh|ja)/.test(language) ? '国Mg' : 'Mg',
                    );
                    lineHeight = Math.round(metrics.fontBoundingBoxAscent) + 1 + lineSpacing;
                    this.context.textBaseline = 'top';
                }
                layout = layoutParagraph(
                    text,
                    width,
                    height,
                    lineHeight,
                    (value) => Math.round(this.context.measureText(value).width),
                    language,
                );
                const visible = layout.lines.join('').replace(/\s/g, '');
                if (language === 'en' || visible === text.replace(/\s/g, '')) break;
            }
            this.context.font = INTERFACE_FONT;
            cached = { layout, font, lineHeight };
            if (this.paragraphLayouts.size >= 128)
                this.paragraphLayouts.delete(this.paragraphLayouts.keys().next().value);
            this.paragraphLayouts.set(key, cached);
        }
        const { layout, font, lineHeight } = cached;
        this.clip(x, y, width, height, () => {
            for (const [index, line] of layout.lines.entries()) {
                this.text(line, x + layout.x, y + layout.y + index * lineHeight, {
                    color: COLOR[5],
                    font,
                });
            }
        });
    }

    // 1078:14b6, 1060:0ef9/0f71/0fde/1044, and 1060:119c (ASM reviewed).
    gameFrame(app) {
        const { left, top, right, bottom } = PLAYFIELD;
        // 1030:11dc selects BLACK_BRUSH, also behind the transparent runner/bin borders.
        this.fill(0, 0, this.width, bottom + top, COLOR[0]);
        this.fill(left, top, right - left, bottom - top, COLOR[3]);
        const border = ASSET.BORDERS;
        for (let x = 16; x < 559; x += 8) {
            this.image(6, x, 0, border);
            this.image(7, x, 360, border);
        }
        for (let y = 8; y < 354; y += 8) {
            this.image(4, 0, y, border);
            this.image(5, 568, y, border);
        }
        for (let y = 0; y < 367; y += 8) this.image(8, 632, y, border);
        this.image(0, 0, 0, border);
        this.image(1, 560, 0, border);
        this.image(2, 0, 352, border);
        this.image(3, 560, 352, border);
        this.line(568, 63, 639, 63, COLOR[0]);
        for (const y of [0, 59, 89]) this.image(10, 568, y, border);
        this.image(11, 575, 66, border);
        if (app.pressedAction === 'inventory-up') this.image(40, 584, 69, border);
        else if (app.pressedAction === 'inventory-down') this.image(41, 605, 69, border);
        this.image(9, 576, 360, border);
        this.image(0, 576, 10, ASSET.RUNNER);
        this.region(576, 0, 632, 63, 'run', 27);
        this.region(576, 67, 603, 90, 'inventory-up');
        this.region(608, 67, 639, 90, 'inventory-down');
        this.inventory(app);
        this.score(app);
    }

    connectionTargets(connection, targets, hovered, camera) {
        if (!connection) return;
        this.clip(PLAYFIELD.left, PLAYFIELD.top, 560, 352, () => {
            for (const target of targets) {
                const active = target === hovered;
                if (connection.first && !connection.reconnecting && !active) continue;
                const x = target.x - camera.x;
                const y = target.y - camera.y;
                this.context.beginPath();
                this.context.arc(x, y, active ? 5 : 3, 0, Math.PI * 2);
                this.context.strokeStyle = COLOR[0];
                this.context.lineWidth = 3;
                this.context.stroke();
                this.context.strokeStyle = COLOR[active ? 10 : 14];
                this.context.lineWidth = 1;
                this.context.stroke();
                if (active) this.fill(x - 1, y - 1, 2, 2, COLOR[10]);
            }
        });
    }

    connectionTool(connection, pointer) {
        if (!connection || connection.last || !pointer.inside) return;
        // Connection records have no body sprite; carry their original drawer icon instead.
        this.sprites.frame(
            ASSET.PARTS,
            connection.kind,
            Math.round(pointer.x) + 8,
            Math.round(pointer.y) + 8,
        );
    }

    inventory(app) {
        // 1060:119c: five groups, icons centered in a 56x42 box, 52-pixel pitch.
        this.fill(577, 99, 55, 2, COLOR[11]);
        this.fill(576, 101, 56, 259, COLOR[11]);
        const inventory = app.inventory();
        const pageCount = Math.max(1, Math.ceil(inventory.length / 5));
        app.inventoryPage = Math.max(0, Math.min(app.inventoryPage, pageCount - 1));
        inventory.slice(app.inventoryPage * 5, app.inventoryPage * 5 + 5).forEach((part, index) => {
            const frame = this.sprites.resources.shape(ASSET.PARTS).frames[part.type];
            const top = 100 + index * 52;
            const x = 576 + ((56 - frame.width) >> 1);
            const y = top + ((42 - frame.height) >> 1);
            this.clip(576, 100, 57, 260, () => {
                this.sprites.frame(ASSET.PARTS, part.type, x, y);
                const baseline = Math.min(top + frame.height + ((42 - frame.height) >> 1) + 1, 353);
                const text = String(part.count);
                const left = 576 + ((56 - this.context.measureText(text).width) >> 1);
                this.text(text, left - 2, baseline + 1, { color: COLOR[0] });
                this.text(text, left - 1, baseline, { color: COLOR[14] });
            });
            const bounds = [
                [100, 144],
                [145, 196],
                [197, 248],
                [249, 300],
                [301, 352],
            ][index];
            this.region(576, bounds[0], 632, bounds[1], `part:${part.id}`, 2);
        });
    }

    // 1078:14b6 and 10a0:06ef. Original number strips are animated odometer reels.
    score(app) {
        this.fill(0, 367, 640, this.height - 367, COLOR[0]);
        this.image(0, 3, 367, ASSET.SCORE);
        this.image(1, 263, 367, ASSET.SCORE);
        this.image(2, 443, 367, ASSET.SCORE);
        const bonus = app.score
            ? [app.score.designBonus, app.score.runBonus]
            : (app.world?.puzzle.bonus ?? [0, 0]);
        this.clip(0, 394, 640, 43, () => {
            this.numberReels(app.score?.total ?? app.save.data.score ?? 0, 6, 208);
            this.numberReels(bonus[0], 4, 388, app.score?.designPhase ?? 0);
            this.numberReels(bonus[1], 4, 568, app.score?.runPhase ?? 0);
        });
    }

    numberReels(value, digits, right, phase = 0) {
        const text = String(Math.max(0, Math.trunc(value)))
            .padStart(digits, '0')
            .slice(-digits);
        let carry = true;
        [...text].reverse().forEach((char, index) => {
            const offset = carry ? Math.max(0, phase) : 0;
            carry &&= char === '0';
            const digit = Number(char);
            this.image(
                digit < 5 ? 0 : 1,
                right - index * 32,
                373 - (digit < 5 ? digit : digit - 5) * 21 + offset,
                ASSET.DIGITS,
            );
        });
    }

    speakerWaveImage(volume) {
        let source = this.waveImages.get(volume);
        if (!source) {
            source = document.createElement('canvas');
            source.width = 48;
            source.height = 28;
            const context = source.getContext('2d');
            context.imageSmoothingEnabled = false;
            const shape = this.sprites.resources.shape(ASSET.PANEL);
            const atlas = this.sprites.surface(shape);
            const positions = [133, 136, 142, 148, 155, 163];
            // 1058:1308: assemble all visible waves in their original order and coordinates.
            for (let index = 1; index <= volume; index++) {
                const frame = shape.frames[20 + index];
                context.drawImage(
                    atlas,
                    frame.x,
                    frame.y,
                    frame.width,
                    frame.height,
                    positions[index - 1] - 132,
                    10 - (index - 1) * 2,
                    frame.width,
                    frame.height,
                );
            }
            this.waveImages.set(volume, source);
        }
        return source;
    }

    *preparedImages() {
        for (const frame of Object.keys(PANEL_LABEL_GLYPHS))
            yield this.panelLabelImage(Number(frame));
        for (let volume = 1; volume <= 6; volume++) yield this.speakerWaveImage(volume);
    }

    speakerWaves(volume) {
        if (!volume) return;
        const source = this.speakerWaveImage(volume);
        // Scale the complete native wave group first; mirror only that scaled result.
        const scaled = this.sprites.rasters.get(source);
        const image =
            this.sprites.rasters.algorithm === 'original'
                ? scaled
                : this.sprites.mirrorUpperHalf(scaled);
        this.context.drawImage(image, 132, 95, 48, 28);
    }

    // 1058:0bc8/0dd0/0d30 and 1058:10c7..14a2.
    controlPanel(app) {
        const puzzle = app.world.puzzle;
        const pressed = (action) => (app.pressedAction === action ? 1 : 0);
        this.woodenPanel(32, 32, 544, 344, true);
        this.inset(272, 72, 256, 160, COLOR[3]);
        const title = puzzle.freeform ? TEXT.freeform : puzzleHeading(puzzle);
        this.plaque(title, 60, 39, 444);
        this.paper(272, 255, 256, 76);
        this.paragraph(
            puzzleText(puzzle).objective || (puzzle.freeform ? TEXT.descriptionPlaceholder : ''),
            280,
            260,
            240,
            68,
            { lineSpacing: 2 },
        );
        this.preview.draw(this.context, app.world, { x: 272, y: 72, width: 256, height: 160 });
        this.paper(44, 66, 208, 265);
        this.panelLabel(3, TEXT.controlPanel, 83, 66);
        this.panelLabel(5, TEXT.gravity, 100, 178);
        this.panelLabel(4, TEXT.airPressure, 91, 254);
        this.image(16 + pressed('edit'), 58, 91);
        this.image(18 + pressed('quit'), 216, 96);
        // 1058:1148: the bomb's spark starts at y=92; keep the original sprite alignment.
        this.image(31 + pressed('confirm-reset'), 188, 92);
        this.image(41 + pressed('puzzles'), 109, 133);
        if (puzzle.freeform) {
            this.image(33 + pressed('load'), 150, 140);
            this.image(29 + pressed('load'), 166, 139);
            this.image(35 + pressed('save'), 200, 140);
            this.image(29 + pressed('save'), 216, 139);
        } else this.image(27 + pressed('confirm-freeform'), 57, 134);
        // Volume control layers, 1058:1308. Initial Windows setting is four.
        this.tile(43, 132, 95, 48, 32);
        this.image(app.pressedAction === 'volume-up' ? 38 : 37, 88, 93);
        this.image(app.pressedAction === 'volume-down' ? 40 : 39, 88, 111);
        this.image(20, 110, 96);
        const volume = app.save.data.preferences.volume ?? 4;
        this.speakerWaves(volume);
        this.image(7, 65, 200);
        this.image(9, 61, 229);
        this.image(6, 61 + Math.trunc((puzzle.gravity * 160) / 512), 224);
        this.image(8, 65, 276);
        this.image(9, 61, 305);
        this.image(6, 61 + Math.trunc((puzzle.airPressure * 160) / 128), 300);
        // 1080:05ca, list DS:3c09; inclusive original hit rectangles.
        this.region(272, 72, 528, 232, 'edit', 17);
        this.region(58, 91, 79, 126, 'edit', 17);
        this.region(216, 96, 240, 119, 'quit', 22);
        this.region(188, 92, 206, 123, 'confirm-reset', 19);
        this.region(109, 133, 140, 163, 'puzzles', 20);
        if (!puzzle.freeform) this.region(57, 134, 95, 171, 'confirm-freeform');
        else {
            this.region(150, 140, 191, 164, 'load');
            this.region(200, 140, 241, 164, 'save');
        }
        this.region(88, 93, 109, 109, 'volume-up', 18);
        this.region(88, 111, 109, 126, 'volume-down', 18);
        this.region(65, 200, 225, 248, 'gravity');
        this.region(65, 276, 225, 324, 'pressure');
        this.region(276, 260, 524, 328, 'description');
        this.region(576, 100, 632, 352, puzzle.freeform ? 'catalog' : 'noop');
    }

    // 1088:055a/07c1: 21 rows, not a grid of newly designed buttons.
    puzzleSelection(app) {
        const pressed = (action) => (app.pressedAction === action ? 1 : 0);
        this.woodenPanel(32, 32, 544, 344);
        this.plaque(TEXT.selectPuzzle, 168, 39, 192);
        this.plaque(TEXT.password, 32, 316, 96);
        this.raised(460, 66, 32, 32);
        this.raised(460, 264, 32, 32);
        this.raised(496, 300, 40, 40);
        this.image(37 + pressed('previous'), 468, 70);
        this.image(39 + pressed('next'), 468, 272);
        this.image(16 + pressed('choose-puzzle'), 512, 302);
        const list = PUZZLE_LIST;
        this.inset(list.left, list.top, list.width, list.height, COLOR[0]);
        const current = app.selectionId ?? app.world?.puzzle.id ?? 1;
        const bottom = list.textTop + app.puzzleList.pageHeight;
        for (const { id, y } of app.puzzleList.visibleRows) {
            const puzzle = app.resources.puzzles[id - 1];
            const color =
                id === current
                    ? COLOR[15]
                    : id <= app.save.data.highestUnlocked
                      ? COLOR[10]
                      : COLOR[12];
            this.clip(list.left, list.textTop, list.width, app.puzzleList.pageHeight, () => {
                this.text(puzzleHeading(puzzle), list.textLeft, y, { color });
            });
            this.region(
                list.left,
                Math.max(list.textTop, y),
                list.left + list.width - 1,
                Math.min(bottom, y + list.rowHeight) - 1,
                `select:${id}`,
            );
        }
        this.inset(144, 316, 304, 16, COLOR[0]);
        const caret =
            app.passwordFocus && (Math.trunc(performance.now() / 400) & 1) === 0 ? '_' : '';
        let password = app.passwordText ?? '';
        while (this.context.measureText(password + caret).width > 291) password = password.slice(1);
        this.text(password + caret, 148, 320, { color: COLOR[15] });
        this.region(460, 66, 492, 98, 'previous');
        this.region(460, 264, 492, 296, 'next');
        this.region(496, 300, 536, 340, 'choose-puzzle');
        this.region(144, 316, 448, 332, 'password');
    }

    // 1088:1b1b/1bc6/1c07: original freeform parts chooser, seven columns by four rows.
    catalog(app) {
        const pressed = (action) => (app.pressedAction === action ? 1 : 0);
        this.woodenPanel(32, 32, 544, 344, true);
        this.plaque(TEXT.adjustBin, 100, 39, 364);
        this.paper(56, 64, 460, 200);
        const start = app.catalogPage * 28;
        for (let index = 0; index < 28 && start + index < 60; index++) {
            const type = ORIGINAL_INTERFACE.catalog[start + index];
            const frame = this.sprites.resources.shape(ASSET.PARTS).frames[type];
            const x = 64 + (index % 7) * 64;
            const y = 64 + Math.trunc(index / 7) * 50;
            this.sprites.frame(
                ASSET.PARTS,
                type,
                x + ((64 - frame.width) >> 1),
                y + ((50 - frame.height) >> 1),
            );
            this.region(x, y, x + 63, y + 49, `catalog-part:${type}`, 2);
        }
        this.paper(384, 284, 128, 48);
        this.image(16 + pressed('edit'), 400, 292);
        this.image(39 + pressed('catalog-next'), 436, 304);
        this.image(31 + pressed('confirm-clear-bin'), 476, 292);
        this.region(400, 292, 432, 327, 'edit', 17);
        this.region(436, 292, 468, 327, 'catalog-next', 38);
        this.region(476, 292, 508, 327, 'confirm-clear-bin', 39);
    }

    // 1060:0c04: the original four plaques show completion, bonus and the next score password.
    completion(app) {
        this.woodenPanel(176, 112, 400, 248, true);
        this.plaque(
            formatText(TEXT.puzzleCompleted, { number: app.world.puzzle.id }),
            184,
            128,
            208,
        );
        this.plaque(formatText(TEXT.totalBonus, { points: app.victory.bonus }), 184, 156, 208);
        if (app.victory.password) {
            this.plaque(TEXT.newPassword, 184, 196, 208);
            this.plaque(app.victory.password, 184, 216, 208);
        }
        this.text(TEXT.clickToContinue, 287, 238, {
            color: COLOR[0],
            align: 'center',
            maxWidth: 208,
        });
        this.text(TEXT.clickToContinue, 288, 237, {
            color: COLOR[15],
            align: 'center',
            maxWidth: 208,
        });
    }

    // 1060:0991. Original timber/paper message box, without Windows title chrome.
    dialog(
        title,
        text,
        buttons = [{ label: TEXT.continue, action: 'close' }],
        pressedAction = null,
    ) {
        this.woodenPanel(176, 112, 400, 248, true);
        this.plaque(title, 184, 116, 208);
        this.paper(184, 144, 208, 90);
        this.paragraph(text, 188, 148, 200, 60);
        this.labelButton(
            buttons[0].label,
            200,
            212,
            buttons[0].action,
            pressedAction === buttons[0].action,
        );
        if (buttons[1]) {
            const width = (Math.ceil(this.context.measureText(buttons[1].label).width) + 7) & ~7;
            this.labelButton(
                buttons[1].label,
                360 - width,
                212,
                buttons[1].action,
                pressedAction === buttons[1].action,
            );
        }
    }

    handles(app, part) {
        if (!app.editor.canInspect(part)) return;
        const box = this.sprites.selectionBounds(app.world, part, app.hoveredEnd);
        const left = Math.max(8, box.x - app.camera.x);
        const top = Math.max(8, box.y - app.camera.y);
        const right = Math.min(566, box.x - app.camera.x + box.width - 1);
        const bottom = Math.min(358, box.y - app.camera.y + box.height - 1);
        const definition = partDefinition(part.type);
        this.clip(8, 8, 559, 351, () => {
            this.context.setLineDash([1, 1]);
            this.context.lineDashOffset = Math.trunc(performance.now() / 55) % 8;
            this.line(left, top, right, top, COLOR[15]);
            this.line(left, bottom, right, bottom, COLOR[15]);
            this.line(left, top, left, bottom, COLOR[15]);
            this.line(right, top, right, bottom, COLOR[15]);
            this.context.setLineDash([]);
        });
        const x = box.x - app.camera.x - 12;
        const y = box.y - app.camera.y - 11;
        const midX = x + (box.width >> 1) + 6;
        const midY = y + (box.height >> 1) + 6;
        const farX = x + box.width + 12;
        const farY = y + box.height + 12;
        if (app.world.puzzle.freeform) {
            this.image(part.properties & 0x40 ? 5 : 6, farX, y, ASSET.HANDLES);
            this.region(farX, y, farX + 10, y + 10, 'toggle-lock');
        }
        if (!app.editor.editable(part)) return;
        this.image(0, x, y, ASSET.HANDLES);
        this.region(x, y, x + 15, y + 11, 'remove');
        if ([PartType.BELT, PartType.ROPE].includes(part.type)) return;
        if (part.appearance & 0x80) {
            for (const [at, action] of [
                [x, 'shrink-x'],
                [farX, 'grow-x'],
            ]) {
                this.image(1, at, midY, ASSET.HANDLES);
                this.region(at, midY, at + 15, midY + 8, action);
            }
        }
        if (part.appearance & 0x100) {
            for (const [at, action] of [
                [y, 'shrink-y'],
                [farY, 'grow-y'],
            ]) {
                this.image(2, midX, at, ASSET.HANDLES);
                this.region(midX, at, midX + 15, at + 11, action);
            }
        }
        if (part.flags & 0x400) {
            this.image(3, x, farY, ASSET.HANDLES);
            this.region(x, farY, x + 15, farY + 11, 'flip');
        }
        if (part.flags & 0x200) {
            this.image(4, farX, farY, ASSET.HANDLES);
            this.region(farX, farY, farX + 15, farY + 11, 'flip-vertical');
        }
    }

    cursorImage(cursor) {
        if (this.cursorImages.has(cursor.id)) return this.cursorImages.get(cursor.id);
        const canvas = document.createElement('canvas');
        canvas.width = cursor.width;
        canvas.height = cursor.height;
        const context = canvas.getContext('2d');
        const image = context.createImageData(cursor.width, cursor.height);
        const inverted = context.createImageData(cursor.width, cursor.height);
        let hasInversion = false;
        for (let y = 0; y < cursor.height; y++) {
            for (let x = 0; x < cursor.width; x++) {
                const kind = Number(cursor.rows[y][x]);
                const pixel = (y * cursor.width + x) * 4;
                if (kind < 2) image.data.set([kind * 255, kind * 255, kind * 255, 255], pixel);
                if (kind === 3) {
                    inverted.data.set([255, 255, 255, 255], pixel);
                    hasInversion = true;
                }
            }
        }
        let inversion = null;
        if (hasInversion) {
            inversion = document.createElement('canvas');
            inversion.width = cursor.width;
            inversion.height = cursor.height;
            inversion.getContext('2d').putImageData(inverted, 0, 0);
        }
        context.putImageData(image, 0, 0);
        const result = { canvas, inversion };
        this.cursorImages.set(cursor.id, result);
        return result;
    }

    cursor(pointer) {
        if (!pointer.inside) return false;
        const id = this.hit(pointer.x, pointer.y)?.cursor || 100;
        const cursor = ORIGINAL_CURSORS.find((item) => item.id === id);
        if (!cursor) return false;
        const x = Math.round(pointer.x) - cursor.hotspot[0];
        const y = Math.round(pointer.y) - cursor.hotspot[1];
        const image = this.cursorImage(cursor);
        this.context.save();
        if (image.inversion) {
            // White difference implements the XOR mask over the opaque game frame.
            this.context.globalCompositeOperation = 'difference';
            this.sprites.image(image.inversion, x, y);
        }
        // All supplied cursors contain only black, white and transparent pixels.
        // Cached bitmaps avoid a GPU readback and ImageData allocation every frame.
        this.context.globalCompositeOperation = 'source-over';
        this.sprites.image(image.canvas, x, y);
        this.context.restore();
        return true;
    }

    hit(x, y) {
        return (
            this.regions
                .toReversed()
                .find(
                    (region) =>
                        x >= region.x &&
                        y >= region.y &&
                        x < region.x + region.width &&
                        y < region.y + region.height,
                ) ?? null
        );
    }
}
