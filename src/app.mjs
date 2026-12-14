import { Demonstration, PublisherIntro } from './game/scenes.mjs';
import { Score } from './game/score.mjs';
import { decodePassword, encodePassword } from './game/password.mjs';
import { configuration } from './configuration.mjs';
import { PuzzleList } from './input/puzzle-list.mjs';
import { connectionTargets, nearestConnectionTarget } from './input/connection-targets.mjs';
import { Resources } from './resources.mjs';
import { World } from './game/world.mjs';
import { Editor, PLAYFIELD } from './game/editor.mjs';
import { Appearance, PartType, createPart, partDefinition } from './game/parts.mjs';
import { Simulation, UnsupportedPartError } from './game/simulation.mjs';
import { UPDATE_INTERVAL_MS, UPDATES_PER_SECOND } from './game/timing.mjs';
import { SpriteAnimations } from './graphics/sprite-animations.mjs';
import { MotionInterpolation } from './graphics/motion-interpolation.mjs';
import { SpriteRenderer } from './graphics/sprites.mjs';
import { resolveScalingAlgorithm } from './graphics/scaling/algorithms.mjs';
import { InterfaceRenderer } from './graphics/interface.mjs';
import { ORIGINAL_INTERFACE } from './data/interface.mjs';
import { texts as TEXT } from './localization.mjs';
import { SaveStore } from './storage.mjs';
import { AudioBackend } from './audio.mjs';
import { decodePuzzle } from './io/puzzle.mjs';
import { encodeMachine } from './io/write-puzzle.mjs';

const PANEL_BUTTONS = new Set([
    'edit',
    'quit',
    'confirm-reset',
    'puzzles',
    'confirm-freeform',
    'load',
    'save',
]);
const SELECTOR_BUTTONS = new Set(['previous', 'next', 'choose-puzzle']);
const CATALOG_BUTTONS = new Set(['edit', 'catalog-next', 'confirm-clear-bin']);
// Original update counts: 1088:00dd, 1068:1a15/1a92, and 1058:0000.
const BUTTON_REPEAT_TICKS = new Map([
    ['previous', 4],
    ['next', 4],
    ['inventory-up', 3],
    ['inventory-down', 3],
    ['volume-up', 8],
    ['volume-down', 8],
]);
export const Screen = Object.freeze({
    LOADING: 'loading',
    STARTUP: 'startup',
    TITLE: 'title',
    PUZZLES: 'puzzles',
    CONTROL_PANEL: 'control-panel',
    MACHINE: 'machine',
    CATALOG: 'catalog',
    CREDITS: 'credits',
    FAILED: 'failed',
});
export const Playback = Object.freeze({ STOPPED: 'stopped', RUNNING: 'running', PAUSED: 'paused' });

export class TemimApp {
    constructor(canvas, options = {}) {
        this.options = { ...configuration, ...options };
        const { simulationSpeed } = this.options;
        if (!Number.isFinite(simulationSpeed) || simulationSpeed <= 0 || simulationSpeed > 10) {
            throw new RangeError('simulationSpeed must be greater than zero and at most 10');
        }
        if (
            !Number.isFinite(this.options.completionDelaySeconds) ||
            this.options.completionDelaySeconds < 0
        ) {
            throw new RangeError('completionDelaySeconds must be a non-negative number');
        }
        this.spriteAnimations = new SpriteAnimations(this.options.spriteAnimationFps);
        this.canvas = canvas;
        canvas.style.imageRendering = this.options.smoothing ? 'auto' : 'pixelated';
        // An alpha-capable canvas keeps text antialiasing grayscale instead of LCD subpixel RGB.
        this.context = canvas.getContext('2d', { alpha: true });
        if (!this.context) throw new Error('Canvas 2D is not available');
        const { width, height, renderScale } = this.options;
        if (!Number.isInteger(renderScale) || renderScale < 1) {
            throw new RangeError('renderScale must be a positive integer');
        }
        canvas.width = width * renderScale;
        canvas.height = height * renderScale;
        this.resources = new Resources(this.options.assetsUrl);
        this.save = new SaveStore();
        this.sprites = new SpriteRenderer(this.context, this.resources, {
            scalingAlgorithm: this.scalingAlgorithm,
            ropeAntialiasing: this.ropeAntialiasing,
        });
        this.ui = new InterfaceRenderer(this.context, this.sprites, this.options);
        this.audio = new AudioBackend(this.resources, this.save.data.preferences);
        this.screen = Screen.LOADING;
        this.playback = Playback.STOPPED;
        this.world = null;
        this.editor = null;
        this.dialog = null;
        this.puzzleList = new PuzzleList();
        this.puzzleListTouch = null;
        this.selectionId = this.save.data.currentPuzzle;
        this.inventoryPage = 0;
        this.catalogPage = 0;
        this.catalogSecret = 0;
        this.passwordText = '';
        this.passwordFocus = false;
        this.descriptionFocus = false;
        this.pointer = { x: 0, y: 0, inside: false };
        this.camera = { x: -8, y: -8 };
        this.pendingPart = null;
        this.placementDrag = null;
        this.hoveredPart = null;
        this.slider = null;
        this.heldButton = null;
        this.pressedAction = null;
        this.simulation = null;
        this.interpolation = new MotionInterpolation();
        this.completionElapsedSeconds = null;
        this.lastFrame = null;
        this.accumulator = 0;
        this.bonusAccumulator = 0;
        this.score = null;
        this.victory = null;
        this.suspended = false;
        this.graphicsLoading = false;
        this.graphicsGeneration = 0;
        this.graphicsReady = Promise.resolve(true);
        this.abort = new AbortController();
        this.frame = this.frame.bind(this);
        this.installInput();
    }

    async start() {
        this.draw();
        try {
            await this.resources.load();
            await this.prepareGraphics();
            if (this.abort.signal.aborted) return this;
            this.save.setOriginalPuzzles(this.resources.puzzles);
            this.puzzleList = new PuzzleList(this.resources.puzzles.length);
            this.publisherIntro = new PublisherIntro(this.audio);
            this.sceneAccumulator = 0;
            this.screen = Screen.STARTUP;
            this.draw();
            this.animationFrame = requestAnimationFrame(this.frame);
        } catch (error) {
            console.error('Could not start TEMIM:', error);
            this.screen = Screen.FAILED;
        }
        return this;
    }

    installInput() {
        const options = { signal: this.abort.signal };
        this.canvas.addEventListener('pointerdown', (event) => this.pointerDown(event), options);
        this.canvas.addEventListener('pointermove', (event) => this.pointerMove(event), options);
        this.canvas.addEventListener(
            'pointerleave',
            () => {
                this.pointer.inside = false;
            },
            options,
        );
        for (const name of ['pointerup', 'pointercancel', 'lostpointercapture']) {
            this.canvas.addEventListener(name, (event) => this.pointerUp(event), options);
        }
        this.canvas.addEventListener('contextmenu', (event) => event.preventDefault(), options);
        this.canvas.addEventListener('dblclick', (event) => this.doubleClick(event), options);
        this.canvas.addEventListener(
            'wheel',
            (event) => {
                const point = this.coordinates(event);
                if (this.screen === Screen.PUZZLES && !this.dialog && !this.suspended) {
                    if (!this.puzzleList.contains(point.x, point.y) || event.ctrlKey) return;
                    event.preventDefault();
                    const scale = this.canvas.getBoundingClientRect().height / this.options.height;
                    this.puzzleList.wheel(event.deltaY, event.deltaMode, scale);
                    return;
                }
                if (!this.world || this.screen !== Screen.MACHINE || point.x < 568) return;
                event.preventDefault();
                this.changeInventory(Math.sign(event.deltaY));
            },
            { ...options, passive: false },
        );
        window.addEventListener('keydown', (event) => this.keyDown(event), options);
        window.addEventListener(
            'blur',
            () => {
                this.pointerUp();
                if (this.playback === Playback.RUNNING) this.playback = Playback.PAUSED;
            },
            options,
        );
        document.addEventListener(
            'visibilitychange',
            () => {
                this.accumulator = 0;
                this.lastFrame = null;
                if (this.world) this.interpolation.capture(this.world);
                if (this.demonstration)
                    this.demonstration.interpolation.capture(this.demonstration.world);
                if (document.hidden) {
                    this.audio.stopLoopEffects?.();
                    if (this.playback === Playback.RUNNING) this.playback = Playback.PAUSED;
                }
            },
            options,
        );
    }

    coordinates(event) {
        const bounds = this.canvas.getBoundingClientRect();
        return {
            x: ((event.clientX - bounds.left) * this.options.width) / bounds.width,
            y: ((event.clientY - bounds.top) * this.options.height) / bounds.height,
        };
    }

    updatePointer(event) {
        const point = this.coordinates(event);
        Object.assign(this.pointer, point, {
            inside:
                point.x >= 0 &&
                point.x < this.options.width &&
                point.y >= 0 &&
                point.y < this.options.height,
        });
    }

    pointerInPlayfield() {
        const { x, y, inside } = this.pointer;
        return (
            inside &&
            x >= PLAYFIELD.left &&
            x < PLAYFIELD.right &&
            y >= PLAYFIELD.top &&
            y < PLAYFIELD.bottom
        );
    }

    pointerMove(event) {
        if (this.puzzleListTouch) {
            this.movePuzzleListTouch(event);
            return;
        }
        if (this.placementDrag && event.pointerId !== this.placementDrag.pointerId) return;
        this.updatePointer(event);
        if (this.placementDrag) {
            const drag = this.placementDrag;
            if (Math.hypot(event.clientX - drag.startX, event.clientY - drag.startY) >= 6)
                drag.moved = true;
            return;
        }
        if (this.slider) this.updateSlider(this.slider);
        const x = this.pointer.x + this.camera.x;
        const y = this.pointer.y + this.camera.y;
        if (this.editor?.resizing) this.editor.resizeTo(x, y);
        if (this.editor?.drag) this.editor.move(x, y);
    }

    pointerUp(event) {
        if (this.puzzleListTouch) {
            this.endPuzzleListTouch(event);
            return;
        }
        if (this.placementDrag) {
            this.endPlacementDrag(event);
            return;
        }
        if (event && event.type !== 'lostpointercapture') this.updatePointer(event);
        const button = this.heldButton;
        this.heldButton = null;
        this.pressedAction = null;
        if (
            button &&
            event?.type === 'pointerup' &&
            event.button === 0 &&
            button.screen === this.screen &&
            button.dialog === this.dialog &&
            !button.repeatTicks &&
            this.pointer.inside &&
            this.ui.hit(this.pointer.x, this.pointer.y)?.action === button.action
        )
            this.command(button.action);
        this.slider = null;
        const cancel = event?.type !== 'pointerup';
        if (this.editor?.resizing) {
            this.editor.endResize(cancel);
            if (!cancel) this.persistMachine();
        }
        if (this.editor?.drag) {
            if (cancel) this.editor.undo();
            else if (this.editor.endDrag()) this.persistMachine();
        }
    }

    beginDrawerDrag(action, event) {
        if (this.editor.drag) this.editor.undo();
        this.command(action);
        if (this.pendingPart || this.editor.connection) this.beginPlacementDrag(event);
    }

    beginPlacementDrag(event) {
        this.placementDrag = {
            pointerId: event.pointerId,
            startX: event.clientX,
            startY: event.clientY,
            moved: false,
            editor: this.editor,
            connection: this.editor.connection,
        };
        event.preventDefault();
        this.canvas.setPointerCapture(event.pointerId);
    }

    cancelPlacementDrag() {
        if (!this.placementDrag) return;
        const { editor, connection } = this.placementDrag;
        if (connection && connection === editor.connection) editor.cancelConnection();
        this.placementDrag = null;
        this.pendingPart = null;
    }

    endPlacementDrag(event) {
        const drag = this.placementDrag;
        if (event && event.pointerId !== drag.pointerId) return;
        if (
            event?.type !== 'pointerup' ||
            event.button !== 0 ||
            this.screen !== Screen.MACHINE ||
            this.playback !== Playback.STOPPED ||
            this.dialog ||
            this.suspended ||
            this.editor !== drag.editor
        ) {
            this.cancelPlacementDrag();
            return;
        }
        this.pointerMove(event);
        if (!drag.moved) {
            this.placementDrag = null;
            return;
        }
        if (this.pointerInPlayfield()) {
            if (this.pendingPart) {
                const preview = this.pendingPlacement();
                if (preview?.valid) this.placePendingPart(preview.part.x, preview.part.y);
            } else if (drag.connection && this.editor.connection === drag.connection) {
                const target = this.connectionTarget();
                if (target && this.editor.connection.attach(target.part, target.attachX)) {
                    this.placementDrag = null;
                    if (!this.editor.connection) this.persistMachine();
                    return;
                }
            }
        }
        this.cancelPlacementDrag();
    }

    pendingPlacement() {
        if (!this.pendingPart) return null;
        const source = this.pendingPart.freeform
            ? createPart(this.pendingPart.type, -1, 0, 0)
            : this.world.part(this.pendingPart.id);
        if (!source) return null;
        const centered = this.placementDrag?.moved;
        return this.editor.previewPlacement(
            source,
            this.pointer.x + this.camera.x - (centered ? source.width / 2 : 0),
            this.pointer.y + this.camera.y - (centered ? source.height / 2 : 0),
        );
    }

    placePendingPart(x, y) {
        const part = this.pendingPart.freeform
            ? this.editor.add(this.pendingPart.type, x, y)
            : this.editor.place(this.pendingPart.id, x, y);
        if (!part) return false;
        this.pendingPart = null;
        this.persistMachine();
        return true;
    }

    // Test knots and shafts directly. A knot can extend beyond its parent sprite.
    connectionEndpoint(x, y, touch = false) {
        let nearest = null;
        let distance = Infinity;
        for (const owner of this.world.visibleParts) {
            if (owner.type !== PartType.ROPE && owner.type !== PartType.BELT) continue;
            if (!this.editor.canInspect(owner) || owner.appearance & Appearance.HIDDEN) continue;
            const ends =
                owner.type === PartType.BELT ? owner.belt : owner.ropes[0].connection?.parts;
            if (!ends) continue;
            for (const [end, id] of ends.entries()) {
                const part = this.world.part(id);
                if (!part || part.appearance & Appearance.HIDDEN) continue;
                const box = this.sprites.selectionBounds(this.world, owner, end);
                const dx = x - box.x - box.width / 2;
                const dy = y - box.y - box.height / 2;
                const padding = touch ? 6 : 1;
                if (
                    Math.abs(dx) > box.width / 2 + padding ||
                    Math.abs(dy) > box.height / 2 + padding
                )
                    continue;
                const d = Math.hypot(dx, dy);
                if (d >= distance) continue;
                nearest = { owner, end };
                distance = d;
            }
        }
        return nearest;
    }

    connectionTarget(targets = this.connectionTargets()) {
        const connection = this.editor?.connection;
        if (!connection || !this.pointerInPlayfield()) return null;
        const x = this.pointer.x + this.camera.x;
        const y = this.pointer.y + this.camera.y;
        const near = nearestConnectionTarget(targets, x, y);
        if (near) return near;
        const part = this.sprites.hit(this.world, x, y);
        if (!connection.accepts(part, x)) return null;
        const slot = connection.kind === PartType.ROPE ? connection.ropeSlot(part, x) : 0;
        return targets.find((target) => target.part === part && target.slot === slot) ?? null;
    }

    connectionTargets() {
        return connectionTargets(this.editor?.connection, (part) =>
            this.sprites.attachmentOrigin(part),
        );
    }

    pointerDown(event) {
        if (this.puzzleListTouch || this.placementDrag) return;
        this.audio.unlock();
        Object.assign(this.pointer, this.coordinates(event), { inside: true });
        this.canvas.focus();
        if (this.screen === Screen.STARTUP) {
            this.openDemonstration();
            return;
        }
        if (this.victory && !this.dialog) {
            if (event.button === 0) this.showVictoryChoices();
            return;
        }
        if (event.button === 2) {
            this.pendingPart = null;
            if (this.editor?.connection) this.editor.cancelConnection();
            else if (this.editor?.resizing) this.editor.endResize(true);
            else if (this.screen === Screen.MACHINE) this.command('control-panel');
            else if (this.screen === Screen.PUZZLES || this.screen === Screen.CATALOG) {
                this.command('control-panel');
            }
            return;
        }
        if (event.button !== 0) return;
        if (this.dialog) {
            const region = this.ui.hit(this.pointer.x, this.pointer.y);
            if (region) this.pressButton(region.action, event);
            return;
        }
        if (this.playback === Playback.RUNNING || this.playback === Playback.PAUSED) {
            this.stop();
            return;
        }
        const { x, y } = this.pointer;
        if (
            event.pointerType === 'touch' &&
            this.screen === Screen.PUZZLES &&
            this.puzzleList.contains(x, y)
        ) {
            event.preventDefault();
            this.puzzleListTouch = {
                pointerId: event.pointerId,
                startClientX: event.clientX,
                startClientY: event.clientY,
                startY: y,
                offset: this.puzzleList.offset,
                id: this.puzzleList.idAt(x, y),
                moved: false,
            };
            this.canvas.setPointerCapture(event.pointerId);
            return;
        }
        if (this.screen === Screen.PUZZLES && this.puzzleList.contains(x, y)) {
            const id = this.puzzleList.idAt(x, y);
            if (id !== null) this.command(`select:${id}`);
            return;
        }
        const region = this.ui.hit(x, y);
        if (region) {
            if (this.screen === Screen.MACHINE && region.action.startsWith('part:')) {
                this.beginDrawerDrag(region.action, event);
                return;
            }
            if (
                (this.screen === Screen.CONTROL_PANEL && PANEL_BUTTONS.has(region.action)) ||
                (this.screen === Screen.PUZZLES && SELECTOR_BUTTONS.has(region.action)) ||
                (this.screen === Screen.CATALOG && CATALOG_BUTTONS.has(region.action)) ||
                BUTTON_REPEAT_TICKS.has(region.action)
            ) {
                this.pressButton(region.action, event);
                return;
            }
            if (/^(grow|shrink)-[xy]$/.test(region.action)) {
                this.editor.beginResize(
                    region.action.endsWith('x') ? 'x' : 'y',
                    region.action.startsWith('shrink'),
                );
                this.canvas.setPointerCapture(event.pointerId);
                return;
            }
            if (region.action === 'gravity' || region.action === 'pressure') {
                if (this.world.puzzle.freeform) {
                    this.slider = region.action;
                    this.updateSlider(region.action);
                    this.canvas.setPointerCapture(event.pointerId);
                } else this.command(region.action);
            } else this.command(region.action);
            return;
        }
        if (this.dialog) return;
        if (this.screen === Screen.TITLE || this.screen === Screen.CREDITS) {
            this.command('continue');
            return;
        }
        if (
            this.screen !== Screen.MACHINE ||
            x < PLAYFIELD.left ||
            x >= PLAYFIELD.right ||
            y < PLAYFIELD.top ||
            y >= PLAYFIELD.bottom
        )
            return;
        const worldX = x + this.camera.x;
        const worldY = y + this.camera.y;
        if (this.pendingPart) {
            this.placePendingPart(worldX, worldY);
            return;
        }
        if (this.editor.drag) {
            this.editor.move(worldX, worldY);
            if (this.editor.endDrag()) this.persistMachine();
            return;
        }
        if (this.editor.connection) {
            const target = this.connectionTarget();
            if (target) this.editor.connection.attach(target.part, target.attachX);
            if (!this.editor.connection) this.persistMachine();
            return;
        }
        const endpoint = this.connectionEndpoint(worldX, worldY, event.pointerType === 'touch');
        if (endpoint) {
            if (this.editor.beginConnection(endpoint.owner.id, endpoint.end)) {
                this.hoveredPart = null;
                this.beginPlacementDrag(event);
            }
            return;
        }
        const part = this.sprites.hit(this.world, worldX, worldY);
        if (part && this.editor.beginDrag(part.id, worldX, worldY)) {
            this.canvas.setPointerCapture(event.pointerId);
        } else if (!part) this.editor.selection = null;
    }

    doubleClick(event) {
        if (event.button !== 0 || this.screen !== Screen.PUZZLES || this.dialog || this.suspended)
            return;
        const { x, y } = this.coordinates(event);
        const id = this.puzzleList.idAt(x, y);
        if (id === null || id > this.save.data.highestUnlocked) return;
        event.preventDefault();
        this.command(`select:${id}`);
        this.command('choose-puzzle');
    }

    movePuzzleListTouch(event) {
        const touch = this.puzzleListTouch;
        if (event.pointerId !== touch.pointerId) return;
        if (this.screen !== Screen.PUZZLES || this.dialog) {
            this.puzzleListTouch = null;
            return;
        }
        const point = this.coordinates(event);
        Object.assign(this.pointer, point, { inside: true });
        if (Math.hypot(event.clientX - touch.startClientX, event.clientY - touch.startClientY) >= 6)
            touch.moved = true;
        if (touch.moved) this.puzzleList.scrollTo(touch.offset + touch.startY - point.y);
    }

    endPuzzleListTouch(event) {
        const touch = this.puzzleListTouch;
        if (event && event.pointerId !== touch.pointerId) return;
        if (event?.type === 'pointerup') this.movePuzzleListTouch(event);
        this.puzzleListTouch = null;
        if (
            event?.type === 'pointerup' &&
            this.screen === Screen.PUZZLES &&
            !this.dialog &&
            !touch.moved &&
            touch.id !== null
        ) {
            const { x, y } = this.coordinates(event);
            if (this.puzzleList.idAt(x, y) === touch.id) this.command(`select:${touch.id}`);
        }
    }

    pressButton(action, event) {
        this.heldButton = {
            action,
            screen: this.screen,
            dialog: this.dialog,
            repeatTicks: this.dialog ? 0 : (BUTTON_REPEAT_TICKS.get(action) ?? 0),
            elapsed: 0,
        };
        this.pressedAction = action;
        this.canvas.setPointerCapture(event.pointerId);
        if (this.heldButton.repeatTicks) this.command(action);
    }

    buttonIsActive() {
        const button = this.heldButton;
        return (
            button &&
            button.screen === this.screen &&
            button.dialog === this.dialog &&
            this.pointer.inside &&
            this.ui.hit(this.pointer.x, this.pointer.y)?.action === button.action
        );
    }

    updateButtonRepeat(elapsed) {
        const button = this.heldButton;
        if (!button?.repeatTicks) return;
        if (!this.buttonIsActive()) {
            button.elapsed = 0;
            return;
        }
        button.elapsed += elapsed;
        const interval = (button.repeatTicks * 1000) / UPDATES_PER_SECOND;
        while (button.elapsed >= interval) {
            button.elapsed -= interval;
            this.command(button.action);
        }
    }

    keyDown(event) {
        this.audio.unlock();
        if (
            event.target instanceof HTMLInputElement ||
            event.target instanceof HTMLTextAreaElement ||
            event.target instanceof HTMLSelectElement ||
            this.suspended
        )
            return;
        const key = event.key.toLowerCase();
        if (this.screen === Screen.STARTUP) {
            event.preventDefault();
            this.openDemonstration();
            return;
        }
        if (this.victory && !this.dialog) return;
        if (this.dialog) {
            const buttons = this.dialog.buttons ?? [{ label: TEXT.continue, action: 'close' }];
            if (key === 'enter') {
                event.preventDefault();
                this.command(buttons[0].action);
            } else if (key === 'escape') {
                event.preventDefault();
                this.command('close');
            } else if (key.length === 1) {
                // 1060:0991 compares the buttons' initial letters, provided they differ.
                const matches = buttons.filter((button) =>
                    button.label.trim().toLowerCase().startsWith(key),
                );
                if (matches.length === 1) {
                    event.preventDefault();
                    this.command(matches[0].action);
                }
            }
            return;
        }
        if ((event.ctrlKey || event.metaKey) && key === 'x') {
            event.preventDefault();
            this.command('quit');
            return;
        }
        if (this.screen === Screen.PUZZLES) {
            if (this.passwordFocus) {
                if (key === 'enter') this.command('accept-password');
                else if (key === 'escape') this.passwordFocus = false;
                else if (key === 'backspace') {
                    event.preventDefault();
                    this.passwordText = this.passwordText.slice(0, -1);
                } else if (event.key.length === 1 && this.passwordText.length < 23) {
                    this.passwordText += event.key.toUpperCase();
                }
                return;
            }
            if (key === 'enter' || key === ' ') {
                event.preventDefault();
                this.command('choose-puzzle');
                return;
            } else if (key === 'arrowup' || key === 'arrowdown') {
                event.preventDefault();
                this.command(key === 'arrowup' ? 'previous' : 'next');
                return;
            }
        }
        if (this.descriptionFocus && this.world?.puzzle.freeform) {
            if (key === 'enter' || key === 'escape') {
                this.descriptionFocus = false;
                this.persistMachine();
            } else if (key === 'backspace') {
                event.preventDefault();
                this.world.puzzle.objective = this.world.puzzle.objective.slice(0, -1);
            } else if (event.key.length === 1 && this.world.puzzle.objective.length < 399) {
                this.world.puzzle.objective += event.key;
            }
            return;
        }
        if (this.screen === Screen.CATALOG) {
            const expected = 'tim'[this.catalogSecret];
            if (key === expected) this.catalogSecret++;
        }
        if (key === 'escape') {
            event.preventDefault();
            if (this.placementDrag) this.cancelPlacementDrag();
            else if (this.pendingPart) this.pendingPart = null;
            else if (
                this.screen === Screen.MACHINE ||
                this.screen === Screen.CATALOG ||
                this.screen === Screen.PUZZLES
            )
                this.command('control-panel');
            else if (this.screen === Screen.CONTROL_PANEL) this.command('quit');
            else this.command('continue');
        } else if (
            (key === 'enter' || key === ' ') &&
            [Screen.TITLE, Screen.CREDITS].includes(this.screen)
        ) {
            event.preventDefault();
            this.command('continue');
        } else if ((key === 'enter' || key === ' ') && this.screen === Screen.CONTROL_PANEL) {
            event.preventDefault();
            this.command('edit');
        } else if (key === ' ' && this.screen === Screen.MACHINE) {
            event.preventDefault();
            this.command('run');
        } else if (key === 'p' && this.playback !== Playback.STOPPED) this.command('pause');
    }

    confirm(title, text, action) {
        this.dialog = {
            title,
            text,
            buttons: [
                { label: TEXT.yes, action },
                { label: TEXT.no, action: 'close' },
            ],
        };
    }

    command(action) {
        if (this.screen === Screen.LOADING || this.screen === Screen.FAILED) return;
        if (this.victory?.summary && !['sound', 'music'].includes(action)) return;
        if (action.startsWith('puzzle:')) {
            this.openPuzzle(Number(action.split(':')[1]));
            return;
        }
        if (action.startsWith('select:')) {
            const id = Number(action.split(':')[1]);
            if (id > this.save.data.highestUnlocked) {
                this.showDialog(TEXT.needPasswordTitle, TEXT.needPassword);
                return;
            }
            this.selectionId = id;
            this.passwordFocus = false;
            return;
        }
        if (action.startsWith('part:')) {
            if (this.screen !== Screen.MACHINE || this.playback !== Playback.STOPPED) return;
            this.editor.cancelConnection();
            const part = this.world.part(Number(action.split(':')[1]));
            if (part && [PartType.BELT, PartType.ROPE].includes(part.type)) {
                this.editor.beginConnection(part.id);
                this.pendingPart = null;
            } else this.pendingPart = part ? { id: part.id } : null;
            return;
        }
        if (action.startsWith('catalog-part:')) {
            const type = Number(action.split(':')[1]);
            this.editor.checkpoint();
            const id = Math.max(-1, ...this.world.parts.map((part) => part.id)) + 1;
            const part = createPart(type, id, -1, -1);
            part.group = 'inventory';
            this.world.parts.push(part);
            this.persistMachine();
            return;
        }
        if (action.startsWith('create:')) {
            const type = Number(action.split(':')[1]);
            if ([PartType.BELT, PartType.ROPE].includes(type)) {
                const id = Math.max(-1, ...this.world.parts.map((part) => part.id)) + 1;
                const part = createPart(type, id, -1, -1);
                part.group = 'inventory';
                this.world.parts.push(part);
                this.editor.beginConnection(id);
                this.pendingPart = null;
            } else this.pendingPart = { type, freeform: true };
            return;
        }
        const reset = () => {
            this.stop();
            this.world = new World(this.world.puzzle);
            this.editor = new Editor(this.world, {
                camera: () => this.camera,
                frameSize: (type, state) => {
                    const frame = this.resources.shape(type).frames[state];
                    return frame ? [frame.width, frame.height] : null;
                },
            });
            this.dialog = null;
            this.persistMachine();
        };
        switch (action) {
            case 'noop':
                break;
            case 'close':
                this.dialog = null;
                if (this.victory) this.showVictoryChoices();
                break;
            case 'replay':
                this.stop();
                this.victory = { replay: true };
                this.dialog = null;
                if (this.beginSimulation()) this.playback = Playback.RUNNING;
                break;
            case 'advance': {
                const id = this.world.puzzle.id;
                this.victory = null;
                if (id === 160) {
                    this.stop();
                    this.world.puzzle.freeform = true;
                    this.world.puzzle.objective = '';
                    this.screen = Screen.CONTROL_PANEL;
                } else this.openPuzzle(id + 1);
                break;
            }
            case 'continue':
                this.openPuzzle(this.save.data.currentPuzzle);
                break;
            case 'control-panel':
            case 'objective':
                this.stop();
                this.pendingPart = null;
                this.dialog = null;
                if (this.world) this.screen = Screen.CONTROL_PANEL;
                else this.openPuzzle(this.save.data.currentPuzzle);
                break;
            case 'puzzles':
                this.stop();
                this.selectionId = this.world?.puzzle.id ?? this.save.data.currentPuzzle;
                this.puzzleList.show(this.selectionId);
                this.passwordFocus = false;
                this.passwordText = '';
                this.screen = Screen.PUZZLES;
                this.dialog = null;
                this.pendingPart = null;
                break;
            case 'previous':
                this.puzzleList.scrollPage(-1);
                break;
            case 'next':
                this.puzzleList.scrollPage(1);
                break;
            case 'choose-puzzle':
                this.openPuzzle(this.selectionId);
                break;
            case 'password':
                this.passwordFocus = true;
                break;
            case 'accept-password':
                this.acceptPassword();
                break;
            case 'edit':
                this.screen = Screen.MACHINE;
                this.dialog = null;
                break;
            case 'confirm-freeform':
                this.confirm(TEXT.freeform, TEXT.freeformQuestion, 'freeform');
                break;
            case 'freeform':
                this.openFreeform();
                break;
            case 'run':
                this.toggleRun();
                break;
            case 'pause':
                if (this.playback === Playback.RUNNING) this.playback = Playback.PAUSED;
                else if (this.playback === Playback.PAUSED) this.playback = Playback.RUNNING;
                break;
            case 'stop':
                this.stop();
                break;
            case 'step':
                if (this.beginSimulation()) {
                    this.advanceSimulation();
                    // A manual step must display its completed state immediately.
                    this.spriteAnimations.reset();
                    this.interpolation.capture(this.world);
                    if (!this.victory) this.playback = Playback.PAUSED;
                }
                break;
            case 'confirm-reset':
                this.confirm(TEXT.restartTitle, TEXT.restartQuestion, 'reset');
                break;
            case 'reset':
                if (this.world) reset();
                break;
            case 'save':
                this.exportMachine();
                break;
            case 'load':
                this.importMachine();
                break;
            case 'undo':
                if (this.playback === Playback.STOPPED) this.editor?.undo();
                this.persistMachine();
                break;
            case 'flip':
            case 'flip-vertical':
                if (this.playback === Playback.STOPPED)
                    this.editor?.flip(action === 'flip-vertical');
                this.persistMachine();
                break;
            case 'grow-x':
            case 'grow-y':
            case 'shrink-x':
            case 'shrink-y':
                this.editor.resize(
                    action.startsWith('grow') ? 1 : -1,
                    action.endsWith('y') ? 'y' : 'x',
                );
                this.persistMachine();
                break;
            case 'toggle-lock':
                this.editor.toggleLock();
                this.persistMachine();
                break;
            case 'remove':
                this.editor?.remove();
                this.persistMachine();
                break;
            case 'inventory-up':
                this.changeInventory(-1);
                break;
            case 'inventory-down':
                this.changeInventory(1);
                break;
            case 'catalog':
                this.catalogPage = 0;
                this.catalogSecret = 0;
                this.screen = Screen.CATALOG;
                break;
            case 'catalog-next':
                this.catalogPage = (this.catalogPage + 1) % (this.catalogSecret === 3 ? 3 : 2);
                break;
            case 'confirm-clear-bin':
                this.confirm(TEXT.clearBinTitle, TEXT.clearBinQuestion, 'clear-bin');
                break;
            case 'clear-bin':
                this.editor.checkpoint();
                this.world.parts = this.world.parts.filter((part) => part.group !== 'inventory');
                this.dialog = null;
                this.persistMachine();
                break;
            case 'volume-up':
                this.changeVolume(1);
                break;
            case 'volume-down':
                this.changeVolume(-1);
                break;
            case 'sound':
                this.togglePreference('soundOn', true);
                break;
            case 'music':
                this.togglePreference('musicOn', true);
                break;
            case 'gravity':
                if (!this.world.puzzle.freeform)
                    this.showDialog(TEXT.gravityTitle, TEXT.gravityWarning);
                break;
            case 'pressure':
                if (!this.world.puzzle.freeform)
                    this.showDialog(TEXT.pressureTitle, TEXT.pressureWarning);
                break;
            case 'description':
                this.descriptionFocus = this.world.puzzle.freeform;
                break;
            case 'quit':
                this.confirm(TEXT.quitTitle, TEXT.quitQuestion, 'exit');
                break;
            case 'exit':
                this.stop();
                this.openDemonstration();
                this.dialog = null;
                break;
            case 'credits':
                this.stop();
                this.openDemonstration(1);
                break;
            default:
                console.warn('Unhandled TEMIM command:', action);
        }
    }

    updateSlider(action) {
        const maximum = action === 'gravity' ? 512 : 128;
        const value = Math.max(
            0,
            Math.min(maximum, Math.trunc(((this.pointer.x - 67) * maximum) / 160)),
        );
        this.world.puzzle[action === 'gravity' ? 'gravity' : 'airPressure'] = value;
        this.persistMachine();
    }

    changeVolume(delta) {
        const preferences = this.save.data.preferences;
        preferences.volume = Math.max(0, Math.min(6, (preferences.volume ?? 4) + delta));
        this.audio.configure(preferences);
        this.save.write();
    }

    togglePreference(name, fallback) {
        this.save.data.preferences[name] = !(this.save.data.preferences[name] ?? fallback);
        this.audio.configure(this.save.data.preferences);
        this.save.write();
    }

    changeInventory(delta) {
        const pages = Math.max(1, Math.ceil(this.inventory().length / 5));
        this.inventoryPage = (this.inventoryPage + delta + pages) % pages;
    }

    acceptPassword() {
        const decoded = decodePassword(this.passwordText, this.resources.passwords);
        if (!decoded) this.showDialog(TEXT.badPasswordTitle, TEXT.badPassword);
        else {
            this.selectionId = decoded.id;
            this.puzzleList.show(decoded.id);
            this.passwordFocus = false;
            this.save.data.highestUnlocked = Math.max(this.save.data.highestUnlocked, decoded.id);
            this.save.data.score = decoded.score;
            this.save.write();
            if (this.score) this.score.total = decoded.score;
            if (!decoded.validScore) this.showDialog(TEXT.invalidScoreTitle, TEXT.invalidScore);
        }
    }

    openPuzzle(id) {
        this.stop();
        this.world = new World(this.resources.puzzle(id));
        this.score = new Score(this.save.data.score, this.world.puzzle.bonus);
        this.victory = null;
        this.editor = new Editor(this.world, {
            camera: () => this.camera,
            frameSize: (type, state) => {
                const frame = this.resources.shape(type).frames[state];
                return frame ? [frame.width, frame.height] : null;
            },
        });
        this.restoreMachine(`puzzle:${id}`);
        this.camera = { x: -8, y: -8 };
        this.inventoryPage = 0;
        this.pendingPart = null;
        this.hoveredPart = null;
        this.dialog = null;
        this.screen = Screen.CONTROL_PANEL;
        this.save.data.currentPuzzle = id;
        this.save.write();
        this.audio.playMusic(this.world.puzzle.musicId);
    }

    openFreeform() {
        this.stop();
        const puzzle = {
            id: null,
            version: 0x105,
            title: '',
            objective: '',
            bonus: [0, 0],
            airPressure: 67,
            gravity: 272,
            musicId: 1001,
            parts: [],
            freeform: true,
            explicitInventory: false,
            inventoryCount: 0,
        };
        this.world = new World(puzzle);
        this.score = new Score(0, [0, 0]);
        this.editor = new Editor(this.world, {
            camera: () => this.camera,
            frameSize: (type, state) => {
                const frame = this.resources.shape(type).frames[state];
                return frame ? [frame.width, frame.height] : null;
            },
        });
        this.restoreMachine('freeform');
        this.camera = { x: -8, y: -8 };
        this.inventoryPage = 0;
        this.pendingPart = null;
        this.hoveredPart = null;
        this.dialog = null;
        this.screen = Screen.CONTROL_PANEL;
    }

    get scalingAlgorithm() {
        return resolveScalingAlgorithm(
            this.save.data.preferences.scalingAlgorithm,
            resolveScalingAlgorithm(this.options.scalingAlgorithm),
        );
    }

    prepareGraphics() {
        if (!this.resources?.shapes?.size) return Promise.resolve(true);
        const generation = ++this.graphicsGeneration;
        this.graphicsLoading = true;
        this.graphicsReady = this.sprites.rasters
            .prewarm(this.resources.shapes.values(), {
                sources: this.ui.preparedImages(),
                signal: this.abort.signal,
            })
            .finally(() => {
                if (generation !== this.graphicsGeneration) return;
                this.graphicsLoading = false;
                // Preparation time must never become simulation catch-up work.
                this.lastFrame = null;
            });
        return this.graphicsReady;
    }

    async setScalingAlgorithm(value) {
        const algorithm = resolveScalingAlgorithm(value);
        this.save.data.preferences.scalingAlgorithm = algorithm;
        this.sprites.rasters.setAlgorithm(algorithm);
        this.save.write();
        await this.prepareGraphics();
        if (!this.graphicsLoading && !this.abort?.signal.aborted) this.draw();
    }

    get ropeAntialiasing() {
        const saved = this.save.data.preferences.ropeAntialiasing;
        return typeof saved === 'boolean' ? saved : this.options.ropeAntialiasing === true;
    }

    setRopeAntialiasing(value) {
        const enabled = value === true;
        this.save.data.preferences.ropeAntialiasing = enabled;
        this.sprites.ropeAntialiasing = enabled;
        this.save.write();
        this.draw();
    }

    // Only the time between complete gameplay updates changes.
    get playbackIntervalMs() {
        return UPDATE_INTERVAL_MS / this.options.simulationSpeed;
    }

    get smoothAnimations() {
        const saved = this.save.data.preferences.smoothAnimations;
        return typeof saved === 'boolean' ? saved : this.options.smoothAnimations === true;
    }

    setSmoothAnimations(value) {
        this.save.data.preferences.smoothAnimations = value === true;
        this.save.write();
        this.draw();
    }

    beginSimulation() {
        this.cancelPlacementDrag();
        this.editor?.cancelConnection();
        if (this.editor?.drag && !this.editor.endDrag()) return false;
        if (this.screen !== Screen.MACHINE || !this.world) return false;
        if (this.simulation) return true;
        try {
            this.simulation = new Simulation(this.world, {
                audio: this.audio,
                playbackIntervalMs: this.playbackIntervalMs,
                frameSize: (type, state) => {
                    const frame = this.resources.shape(type).frames[state];
                    return frame ? [frame.width, frame.height] : null;
                },
            });
            this.pendingPart = null;
            this.completionElapsedSeconds = null;
            this.accumulator = 0;
            return true;
        } catch (error) {
            if (error instanceof UnsupportedPartError) console.warn(error.message);
            else console.error(error);
            return false;
        }
    }

    toggleRun() {
        if (this.playback !== Playback.STOPPED) this.stop();
        else if (this.beginSimulation()) this.playback = Playback.RUNNING;
    }

    advanceSimulation() {
        try {
            this.interpolation.capture(this.world);
            this.simulation.update({ continueAfterCompletion: true });
            if (!this.simulation.completed) return;
            // Start the delay at the winning update, retaining victory as physics continues.
            if (this.completionElapsedSeconds === null) this.completionElapsedSeconds = 0;
            else this.completionElapsedSeconds += this.playbackIntervalMs / 1000;
            if (this.completionElapsedSeconds + 1e-9 >= this.options.completionDelaySeconds)
                this.finishPuzzle();
        } catch (error) {
            this.playback = Playback.PAUSED;
            if (error instanceof UnsupportedPartError) console.warn(error.message);
            else console.error(error);
        }
    }

    // 10a0:0835 shows the original completion summary, then offers replay/advance.
    finishPuzzle() {
        this.playback = Playback.STOPPED;
        this.accumulator = 0;
        this.audio.stopEffects();
        if (this.victory?.replay) {
            this.victory = { replay: false, summary: false };
            this.showVictoryChoices();
            return;
        }
        const bonus = this.score.designBonus + this.score.runBonus;
        const total = this.score.award();
        const id = this.world.puzzle.id;
        this.save.complete(id, total);
        this.audio.playEffect(19);
        this.victory = {
            replay: false,
            summary: true,
            bonus,
            password: id < 160 ? encodePassword(this.resources.passwords[id - 1], total) : '',
        };
    }

    showVictoryChoices() {
        this.victory.summary = false;
        const last = this.world.puzzle.id === 160;
        this.dialog = {
            title: last ? TEXT.solvedAllTitle : TEXT.replayTitle,
            text: last ? TEXT.solvedAllMessage : TEXT.advanceQuestion,
            buttons: [
                { label: TEXT.replay, action: 'replay' },
                { label: TEXT.advance, action: 'advance' },
            ],
        };
    }

    stop() {
        this.cancelPlacementDrag();
        this.editor?.cancelConnection();
        this.editor?.endResize(true);
        if (this.editor?.drag) this.editor.undo();
        this.spriteAnimations.reset();
        this.simulation?.stop();
        this.simulation = null;
        this.interpolation = new MotionInterpolation();
        this.completionElapsedSeconds = null;
        this.playback = Playback.STOPPED;
        this.accumulator = 0;
        this.audio.stopEffects();
        this.victory = null;
    }

    showDialog(title, text) {
        this.dialog = { title, text };
        if (this.playback === Playback.RUNNING) this.playback = Playback.PAUSED;
    }

    machineKey() {
        return this.world?.puzzle.freeform ? 'freeform' : `puzzle:${this.world?.puzzle.id}`;
    }

    persistMachine() {
        if (this.editor?.connection || this.editor?.drag || this.editor?.resizing) return;
        if (this.world && this.playback === Playback.STOPPED) {
            // Victory stops playback while the simulated world still shows the result.
            // Persist the editable design, including when exporting from that screen.
            const design = this.simulation?.design ?? this.world.snapshot();
            this.save.saveMachine(this.machineKey(), design, this.world.puzzle);
        }
    }

    restoreMachine(key) {
        try {
            const saved = this.save.loadMachine(key);
            if (!Array.isArray(saved)) return;
            const settings = this.world.puzzle.freeform
                ? this.save.data.machineSettings[key]
                : null;
            const puzzle = { ...this.world.puzzle };
            if (settings) {
                if (
                    Number.isInteger(settings.gravity) &&
                    settings.gravity >= 0 &&
                    settings.gravity <= 512
                )
                    puzzle.gravity = settings.gravity;
                if (
                    Number.isInteger(settings.airPressure) &&
                    settings.airPressure >= 0 &&
                    settings.airPressure <= 128
                )
                    puzzle.airPressure = settings.airPressure;
                if (typeof settings.objective === 'string')
                    puzzle.objective = settings.objective.slice(0, 399);
                if (Number.isInteger(settings.musicId)) puzzle.musicId = settings.musicId;
            }
            const verified = decodePuzzle(encodeMachine(puzzle, saved), {
                freeform: true,
            });
            if (verified.parts.length === saved.length) {
                Object.assign(this.world.puzzle, puzzle);
                this.world.restore(saved);
            }
        } catch (error) {
            console.warn('Ignoring an invalid saved machine:', error);
        }
    }

    exportMachine() {
        this.editor?.cancelConnection();
        if (!this.world) return;
        try {
            const bytes = encodeMachine(
                this.world.puzzle,
                this.simulation?.design ?? this.world.parts,
            );
            const url = URL.createObjectURL(
                new Blob([bytes], { type: 'application/octet-stream' }),
            );
            const link = document.createElement('a');
            link.href = url;
            link.download = 'MACHINE.TIM';
            link.click();
            setTimeout(() => URL.revokeObjectURL(url), 1000);
            this.persistMachine();
        } catch (error) {
            console.error('Cannot export the machine:', error);
        }
    }

    importMachine() {
        const input = document.createElement('input');
        input.type = 'file';
        input.accept = '.TIM,.tim';
        input.addEventListener(
            'change',
            async () => {
                const file = input.files[0];
                if (!file) return;
                try {
                    const puzzle = decodePuzzle(await file.arrayBuffer(), { freeform: true });
                    this.stop();
                    this.world = new World(puzzle);
                    this.score = new Score(0, [0, 0]);
                    this.editor = new Editor(this.world, {
                        camera: () => this.camera,
                        frameSize: (type, state) => {
                            const frame = this.resources.shape(type).frames[state];
                            return frame ? [frame.width, frame.height] : null;
                        },
                    });
                    this.camera = { x: -8, y: -8 };
                    this.inventoryPage = 0;
                    this.pendingPart = null;
                    this.dialog = null;
                    this.screen = Screen.CONTROL_PANEL;
                    this.persistMachine();
                } catch (error) {
                    console.error('Could not import the machine:', error);
                }
            },
            { once: true },
        );
        input.click();
    }

    inventory() {
        const byType = new Map();
        for (const part of this.world?.inventory ?? []) {
            if (!byType.has(part.type)) byType.set(part.type, { ...part, count: 0 });
            byType.get(part.type).count++;
        }
        return [...byType.values()].sort(
            (a, b) => partDefinition(a.type).order - partDefinition(b.type).order,
        );
    }

    openDemonstration(index = 0) {
        this.spriteAnimations.reset();
        this.demonstration = new Demonstration(
            this.resources,
            {
                audio: this.audio,
                frameSize: (type, state) => {
                    const frame = this.resources.shape(type).frames[state];
                    return frame ? [frame.width, frame.height] : null;
                },
            },
            index,
        );
        this.screen = index ? Screen.CREDITS : Screen.TITLE;
        this.sceneWorld = this.demonstration.world;
        this.sceneAccumulator = 0;
    }

    frame(timestamp) {
        if (this.graphicsLoading) {
            this.audio?.stopLoopEffects?.();
            this.lastFrame = null;
            this.animationFrame = requestAnimationFrame(this.frame);
            return;
        }
        if (this.suspended || this.dialog || document.hidden || this.playback === Playback.PAUSED)
            this.audio.stopLoopEffects?.();
        if (
            this.screen === Screen.STARTUP &&
            this.lastFrame !== null &&
            !this.suspended &&
            !document.hidden
        ) {
            this.sceneAccumulator += Math.min(250, timestamp - this.lastFrame);
            const interval = 1000 / UPDATES_PER_SECOND;
            while (this.sceneAccumulator >= interval) {
                this.sceneAccumulator -= interval;
                if (this.publisherIntro.update(interval)) {
                    this.openDemonstration();
                    break;
                }
            }
        }
        if (this.lastFrame !== null && !this.suspended && !document.hidden) {
            this.updateButtonRepeat(Math.min(250, timestamp - this.lastFrame));
        }
        if (
            this.lastFrame !== null &&
            this.demonstration &&
            [Screen.TITLE, Screen.CREDITS].includes(this.screen) &&
            !this.dialog &&
            !this.suspended &&
            !document.hidden
        ) {
            const elapsed = Math.min(250, timestamp - this.lastFrame);
            this.sceneAccumulator += elapsed;
            const interval = 1000 / this.demonstration.updatesPerSecond;
            while (this.sceneAccumulator >= interval) {
                this.demonstration.update();
                this.sceneWorld = this.demonstration.world;
                this.screen = this.demonstration.index ? Screen.CREDITS : Screen.TITLE;
                this.sceneAccumulator -= interval;
            }
            this.spriteAnimations.advance(this.demonstration.simulation, elapsed);
        }
        if (
            this.lastFrame !== null &&
            this.screen === Screen.MACHINE &&
            !this.dialog &&
            !this.suspended &&
            !document.hidden &&
            !this.victory &&
            this.playback === Playback.STOPPED
        ) {
            this.bonusAccumulator += Math.min(250, timestamp - this.lastFrame);
            const interval = 1000 / UPDATES_PER_SECOND;
            while (this.bonusAccumulator >= interval) {
                // Only the design loop calls 10a0:062b in this Windows build.
                this.score?.update(false);
                this.bonusAccumulator -= interval;
            }
        }
        if (
            this.lastFrame !== null &&
            this.playback === Playback.RUNNING &&
            !this.dialog &&
            !this.suspended &&
            !document.hidden
        ) {
            const elapsed = Math.min(250, timestamp - this.lastFrame);
            this.accumulator += elapsed;
            const interval = this.playbackIntervalMs;
            while (this.accumulator + 1e-9 >= interval && this.playback === Playback.RUNNING) {
                this.accumulator = Math.max(0, this.accumulator - interval);
                this.advanceSimulation();
            }
            this.spriteAnimations.advance(this.simulation, elapsed);
        }
        this.lastFrame = timestamp;
        this.draw();
        this.animationFrame = requestAnimationFrame(this.frame);
    }

    draw() {
        if (this.graphicsLoading) return;
        this.pressedAction = this.buttonIsActive() ? this.heldButton.action : null;
        this.ui.begin();
        this.context.fillStyle = ORIGINAL_INTERFACE.palette[3];
        this.context.fillRect(0, 0, this.options.width, this.options.height);
        if (this.screen === Screen.LOADING || this.screen === Screen.FAILED) return;
        if (this.screen === Screen.STARTUP) {
            this.context.fillStyle = '#000000';
            this.context.fillRect(0, 0, this.options.width, this.options.height);
            const logo = this.resources.shape(120).frames[0];
            this.sprites.frame(120, 0, 320 - (logo.width >> 1), 150);
            for (const [x, y, frame] of this.publisherIntro.frame)
                this.sprites.frame(110, frame, x, 375 + y);
        } else if (this.screen === Screen.TITLE || this.screen === Screen.CREDITS) {
            const world = this.smoothAnimations
                ? this.demonstration.render((this.sceneAccumulator * UPDATES_PER_SECOND) / 1000)
                : this.sceneWorld;
            this.sprites.world(world, {
                clip: { left: 0, top: 0, right: 640, bottom: 400 },
                animations: this.spriteAnimations,
                offsetX: this.demonstration.definition.camera.x,
                offsetY: this.demonstration.definition.camera.y,
            });
        } else if (this.world) {
            this.ui.gameFrame(this);
            if (this.screen === Screen.MACHINE) this.drawMachine();
            else if (this.screen === Screen.CONTROL_PANEL) this.ui.controlPanel(this);
            else if (this.screen === Screen.PUZZLES) this.ui.puzzleSelection(this);
            else if (this.screen === Screen.CATALOG) this.ui.catalog(this);
        }
        if (this.victory?.summary) {
            this.ui.regions.length = 0;
            this.ui.completion(this);
        }
        if (this.dialog) {
            this.ui.regions.length = 0;
            this.ui.dialog(
                this.dialog.title,
                this.dialog.text,
                this.dialog.buttons,
                this.pressedAction,
            );
        }
        this.canvas.style.cursor = this.ui.cursor(this.pointer) ? 'none' : 'default';
    }

    drawMachine() {
        const connection = this.editor.connection;
        if (connection)
            connection.preview({
                x: this.pointer.x + this.camera.x,
                y: this.pointer.y + this.camera.y,
            });
        const world =
            this.smoothAnimations && this.playback !== Playback.STOPPED
                ? this.interpolation.view(this.world, this.accumulator / this.playbackIntervalMs)
                : this.world;
        this.sprites.world(world, {
            animations: this.simulation ? this.spriteAnimations : null,
            clip: PLAYFIELD,
            offsetX: this.camera.x,
            offsetY: this.camera.y,
        });
        const worldX = this.pointer.x + this.camera.x;
        const worldY = this.pointer.y + this.camera.y;
        const endpoint =
            !connection && !this.editor.drag && this.playback === Playback.STOPPED
                ? this.connectionEndpoint(worldX, worldY)
                : null;
        const part = this.editor.drag
            ? this.world.part(this.editor.drag.id)
            : (endpoint?.owner ?? this.sprites.hit(this.world, worldX, worldY));
        const targets = this.connectionTargets();
        const target = this.connectionTarget(targets);
        if (connection?.last && this.pointer.inside) {
            const slot = connection.last.type === PartType.PULLEY ? 1 : connection.firstSlot;
            const point =
                connection.kind === PartType.BELT
                    ? connection.last.beltPosition
                    : connection.last.ropes[slot].position;
            // 1068:0b0c/0d9f and 04d8: green for an accepted target, red otherwise.
            const validTarget = Boolean(target);
            this.context.fillStyle = ORIGINAL_INTERFACE.palette[validTarget ? 10 : 12];
            this.context.save();
            this.context.beginPath();
            this.context.rect(8, 8, 560, 352);
            this.context.clip();
            const origin = this.sprites.attachmentOrigin(connection.last);
            const center = connection.kind === PartType.BELT ? connection.last.beltWidth / 2 : 0;
            const startX = Math.round(origin.x + point[0] + center - this.camera.x);
            const startY = Math.round(origin.y + point[1] + center - this.camera.y);
            const endX = Math.round(target ? target.x - this.camera.x : this.pointer.x);
            const endY = Math.round(target ? target.y - this.camera.y : this.pointer.y);
            this.sprites.connectionLine(startX, startY, endX, endY);
            this.context.restore();
        }
        this.ui.connectionTargets(connection, targets, target, this.camera);
        if (!this.pointer.inside && !this.editor.drag) this.hoveredPart = null;
        if (part && this.editor.canInspect(part)) {
            this.hoveredPart = part.id;
            this.hoveredEnd = endpoint?.end;
        }
        const hovered = this.world.part(this.hoveredPart);
        if (hovered && this.pointer.inside && !this.editor.drag) {
            const box = this.sprites.selectionBounds(this.world, hovered, this.hoveredEnd);
            const x = this.pointer.x + this.camera.x;
            const y = this.pointer.y + this.camera.y;
            if (
                x < box.x - 12 ||
                x > box.x + box.width + 28 ||
                y < box.y - 11 ||
                y > box.y + box.height + 24
            )
                this.hoveredPart = null;
        }
        const selected = this.editor.drag ? part : this.world.part(this.hoveredPart);
        if (selected && this.playback === Playback.STOPPED && !this.pendingPart && !connection) {
            this.editor.selection = selected.id;
            this.ui.handles(this, selected);
        }
        if (this.pendingPart && this.pointerInPlayfield()) {
            const preview = this.pendingPlacement();
            if (preview) {
                const commands = [];
                this.sprites.commands(preview.part, 0, commands);
                this.ui.clip(8, 8, 559, 351, () => {
                    this.context.globalAlpha = preview.valid ? 0.8 : 0.4;
                    for (const command of commands) {
                        if (!command.kind)
                            this.sprites.frame(
                                command.type,
                                command.frame,
                                command.x - this.camera.x,
                                command.y - this.camera.y,
                                command,
                            );
                    }
                    this.context.globalAlpha = 1;
                    if (!preview.valid) {
                        const { x, y, width, height } = preview.part;
                        this.context.strokeStyle = ORIGINAL_INTERFACE.palette[12];
                        this.context.lineWidth = 1;
                        this.context.strokeRect(
                            x - this.camera.x,
                            y - this.camera.y,
                            width,
                            height,
                        );
                    }
                });
            }
        }
        this.ui.connectionTool(connection, this.pointer);
    }

    dispose() {
        this.abort.abort();
        cancelAnimationFrame(this.animationFrame);
        this.audio.dispose();
    }
}
