import { configuration } from './configuration.mjs';
import { Resources } from './resources.mjs';
import { World } from './game/world.mjs';
import { Editor, PLAYFIELD } from './game/editor.mjs';
import { PART_NAMES, PartType, partDefinition } from './game/parts.mjs';
import { Simulation, PendingMechanicError } from './game/simulation.mjs';
import { SpriteRenderer } from './graphics/sprites.mjs';
import { InterfaceRenderer } from './graphics/interface.mjs';
import { SaveStore } from './storage.mjs';
import { AudioBackend } from './audio.mjs';
import { decodePuzzle } from './io/puzzle.mjs';
import { encodeMachine } from './io/write-puzzle.mjs';

export const Screen = Object.freeze({
    LOADING: 'loading',
    TITLE: 'title',
    PUZZLES: 'puzzles',
    BRIEFING: 'briefing',
    MACHINE: 'machine',
    CREDITS: 'credits',
    FAILED: 'failed',
});

export const Playback = Object.freeze({ STOPPED: 'stopped', RUNNING: 'running', PAUSED: 'paused' });

export class TemimApp {
    constructor(canvas, options = {}) {
        this.options = { ...configuration, ...options };
        this.canvas = canvas;
        this.context = canvas.getContext('2d', { alpha: false });
        if (!this.context) throw new Error('Canvas 2D is not available');
        canvas.width = this.options.width;
        canvas.height = this.options.height;
        this.resources = new Resources(this.options.assetsUrl);
        this.sprites = new SpriteRenderer(this.context, this.resources);
        this.ui = new InterfaceRenderer(this.context, this.sprites);
        this.save = new SaveStore();
        this.audio = new AudioBackend();
        this.screen = Screen.LOADING;
        this.playback = Playback.STOPPED;
        this.world = null;
        this.editor = null;
        this.dialog = null;
        this.page = 0;
        this.inventoryPage = 0;
        this.pointer = { x: 0, y: 0, inside: false };
        this.pendingPart = null;
        this.simulation = null;
        this.lastFrame = null;
        this.accumulator = 0;
        this.animationFrame = null;
        this.abort = new AbortController();
        this.frame = this.frame.bind(this);
        this.installInput();
    }

    async start() {
        this.draw();
        try {
            await this.resources.load();
            this.sceneWorld = new World(this.resources.scene(200));
            this.screen = Screen.TITLE;
            this.animationFrame = requestAnimationFrame(this.frame);
        } catch (error) {
            console.error('Could not start TEMIM:', error);
            this.screen = Screen.FAILED;
            this.dialog = { title: 'Unable to load the original game', text: error.message };
            this.draw();
        }
        return this;
    }

    installInput() {
        const options = { signal: this.abort.signal };
        this.canvas.addEventListener('pointerdown', (event) => this.pointerDown(event), options);
        this.canvas.addEventListener(
            'pointermove',
            (event) => {
                Object.assign(this.pointer, this.coordinates(event), { inside: true });
                if (this.editor?.drag) this.editor.move(this.pointer.x, this.pointer.y);
            },
            options,
        );
        this.canvas.addEventListener(
            'pointerleave',
            () => {
                this.pointer.inside = false;
            },
            options,
        );
        const release = () => {
            if (this.editor?.drag) {
                this.editor.drag = null;
                this.persistMachine();
            }
        };
        this.canvas.addEventListener('pointerup', release, options);
        this.canvas.addEventListener('pointercancel', release, options);
        this.canvas.addEventListener('lostpointercapture', release, options);
        this.canvas.addEventListener('contextmenu', (event) => event.preventDefault(), options);
        this.canvas.addEventListener(
            'wheel',
            (event) => {
                if (this.screen !== Screen.MACHINE || this.pointer.x < 568) return;
                event.preventDefault();
                this.inventoryPage = Math.max(
                    0,
                    Math.min(
                        this.inventoryPage + Math.sign(event.deltaY),
                        Math.max(0, Math.ceil(this.inventory().length / 6) - 1),
                    ),
                );
            },
            { ...options, passive: false },
        );
        window.addEventListener('keydown', (event) => this.keyDown(event), options);
        window.addEventListener(
            'blur',
            () => {
                release();
                if (this.playback === Playback.RUNNING) this.playback = Playback.PAUSED;
            },
            options,
        );
        document.addEventListener(
            'visibilitychange',
            () => {
                this.accumulator = 0;
                this.lastFrame = null;
                if (document.hidden && this.playback === Playback.RUNNING)
                    this.playback = Playback.PAUSED;
            },
            options,
        );
    }

    coordinates(event) {
        const bounds = this.canvas.getBoundingClientRect();
        return {
            x: ((event.clientX - bounds.left) * this.canvas.width) / bounds.width,
            y: ((event.clientY - bounds.top) * this.canvas.height) / bounds.height,
        };
    }

    pointerDown(event) {
        Object.assign(this.pointer, this.coordinates(event), { inside: true });
        this.canvas.focus();
        if (event.button === 2) {
            this.pendingPart = null;
            if (this.playback === Playback.STOPPED) this.editor?.flip();
            return;
        }
        if (event.button !== 0) return;
        const { x, y } = this.pointer;
        const region = this.ui.hit(x, y);
        if (region) {
            this.command(region.action);
            return;
        }
        if (this.dialog) return;
        if (this.screen === Screen.TITLE) {
            this.command('continue');
            return;
        }
        if (this.screen === Screen.CREDITS) {
            this.command('title');
            return;
        }
        if (this.screen !== Screen.MACHINE || this.playback !== Playback.STOPPED) return;
        if (
            x < PLAYFIELD.left ||
            x >= PLAYFIELD.right ||
            y < PLAYFIELD.top ||
            y >= PLAYFIELD.bottom
        )
            return;
        if (this.pendingPart) {
            const part = this.pendingPart.freeform
                ? this.editor.add(this.pendingPart.type, x, y)
                : this.editor.place(this.pendingPart.id, x, y);
            this.pendingPart = null;
            if (part) this.persistMachine();
            return;
        }
        const part = this.sprites.hit(this.world, x, y);
        if (part && this.editor.beginDrag(part.id, x, y)) {
            this.canvas.setPointerCapture(event.pointerId);
        } else if (!part) this.editor.selection = null;
    }

    keyDown(event) {
        if (
            event.target instanceof HTMLInputElement ||
            event.target instanceof HTMLTextAreaElement
        ) {
            return;
        }
        const key = event.key.toLowerCase();
        if ((event.ctrlKey || event.metaKey) && key === 's') {
            event.preventDefault();
            this.command('save');
            return;
        }
        if ((event.ctrlKey || event.metaKey) && key === 'o') {
            event.preventDefault();
            this.command('load');
            return;
        }
        if ((event.ctrlKey || event.metaKey) && key === 'z' && this.playback === Playback.STOPPED) {
            event.preventDefault();
            if (event.shiftKey) this.editor?.redo();
            else this.editor?.undo();
            this.persistMachine();
            return;
        }
        if (key === 'escape') {
            event.preventDefault();
            if (this.dialog) this.dialog = null;
            else if (this.pendingPart) this.pendingPart = null;
            else if (this.playback !== Playback.STOPPED) this.stop();
            else if (this.screen === Screen.MACHINE) this.command('puzzles');
            else this.command('title');
        } else if (key === 'enter' && this.screen === Screen.TITLE) this.command('continue');
        else if (key === 'enter' && this.screen === Screen.BRIEFING) this.command('edit');
        else if (key === ' ' && this.screen === Screen.MACHINE) {
            event.preventDefault();
            this.command('run');
        } else if (key === 'p') this.command('pause');
        else if (key === 'f1') {
            event.preventDefault();
            this.command('help');
        } else if (this.playback === Playback.STOPPED && this.screen === Screen.MACHINE) {
            if (key === 'delete' || key === 'backspace') {
                event.preventDefault();
                this.editor.remove();
            } else if (key === 'h') this.editor.flip();
            else if (key === 'v') this.editor.flip(true);
            else if (key === '+' || key === '=') this.editor.resize(1);
            else if (key === '-') this.editor.resize(-1);
            this.persistMachine();
        }
    }

    command(action) {
        if (this.screen === Screen.LOADING || this.screen === Screen.FAILED) return;
        if (action.startsWith('puzzle:')) {
            this.openPuzzle(Number(action.split(':')[1]));
            return;
        }
        if (action.startsWith('part:')) {
            const id = Number(action.split(':')[1]);
            if (this.playback !== Playback.STOPPED) return;
            const part = this.world.part(id);
            if (part && [PartType.BELT, PartType.ROPE].includes(part.type)) {
                this.showDialog(
                    'Connection editing',
                    'Existing belts and ropes are loaded from the original machine. ' +
                        'Creating new connections is still being ported.',
                );
            } else this.pendingPart = part ? { id } : null;
            return;
        }
        if (action.startsWith('create:')) {
            if (this.playback === Playback.STOPPED) {
                this.pendingPart = { type: Number(action.split(':')[1]), freeform: true };
            }
            return;
        }
        switch (action) {
            case 'close':
                this.dialog = null;
                break;
            case 'continue':
                this.openPuzzle(this.save.data.currentPuzzle);
                break;
            case 'title':
                this.stop();
                this.sceneWorld = new World(this.resources.scene(200));
                this.screen = Screen.TITLE;
                this.dialog = null;
                break;
            case 'puzzles':
                this.stop();
                this.screen = Screen.PUZZLES;
                this.dialog = null;
                this.pendingPart = null;
                break;
            case 'previous':
                this.page = Math.max(0, this.page - 1);
                break;
            case 'next':
                this.page = Math.min(7, this.page + 1);
                break;
            case 'edit':
                this.screen = Screen.MACHINE;
                this.dialog = null;
                break;
            case 'objective':
                if (this.world)
                    this.showDialog(
                        this.world.puzzle.title || 'Machine',
                        this.world.puzzle.objective || 'Build a machine of your own.',
                    );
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
                    this.playback = Playback.PAUSED;
                }
                break;
            case 'reset':
                if (this.world) {
                    this.stop();
                    const puzzle = this.world.puzzle;
                    this.world = new World(puzzle);
                    this.editor = new Editor(this.world);
                    this.persistMachine();
                }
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
                if (this.playback === Playback.STOPPED) this.editor?.flip();
                this.persistMachine();
                break;
            case 'remove':
                if (this.playback === Playback.STOPPED) this.editor?.remove();
                this.persistMachine();
                break;
            case 'inventory-up':
                this.inventoryPage = Math.max(0, this.inventoryPage - 1);
                break;
            case 'inventory-down':
                this.inventoryPage = Math.min(
                    Math.ceil(this.inventory().length / 6) - 1,
                    this.inventoryPage + 1,
                );
                break;
            case 'credits':
                this.stop();
                this.sceneWorld = new World(this.resources.scene(201));
                this.screen = Screen.CREDITS;
                break;
            case 'help':
                this.showDialog(
                    'Controls',
                    'Click a part in the bin, then click the machine area to place it. ' +
                        'Drag placed parts to move them. H / V: flip. + / -: resize. ' +
                        'Delete: return to bin. Ctrl+Z: undo. Space: run/stop. P: pause. ' +
                        'Ctrl+S: export a TIM machine. Ctrl+O: import. Escape: back.',
                );
                break;
            case 'about':
                this.showDialog(
                    'The Even More Incredible Machine',
                    'Native JavaScript port of the Windows 1.02 edition. ' +
                        'Original VGA graphics and puzzles. This is a work in progress: ' +
                        'part behaviors, collisions, puzzle completion, audio and opening animation ' +
                        'are not yet fully ported.',
                );
                break;
            default:
                console.warn('Unhandled TEMIM command:', action);
        }
    }

    openPuzzle(id) {
        this.stop();
        this.world = new World(this.resources.puzzle(id));
        this.editor = new Editor(this.world);
        this.restoreMachine(`puzzle:${id}`);
        this.inventoryPage = 0;
        this.pendingPart = null;
        this.screen = Screen.BRIEFING;
        this.dialog = null;
        this.save.data.currentPuzzle = id;
        this.save.write();
        this.audio.playMusic(this.world.puzzle.musicId);
    }

    openFreeform() {
        this.stop();
        const puzzle = {
            id: null,
            version: 0x105,
            title: 'Freeform machine',
            objective: '',
            bonus: null,
            airPressure: 67,
            gravity: 272,
            musicId: 1001,
            parts: [],
            freeform: true,
            explicitInventory: false,
            inventoryCount: 0,
        };
        this.world = new World(puzzle);
        this.editor = new Editor(this.world);
        this.restoreMachine('freeform');
        this.inventoryPage = 0;
        this.pendingPart = null;
        this.dialog = null;
        this.screen = Screen.MACHINE;
    }

    beginSimulation() {
        if (this.screen !== Screen.MACHINE || !this.world) return false;
        if (this.simulation) return true;
        try {
            this.simulation = new Simulation(this.world);
            this.pendingPart = null;
            this.accumulator = 0;
            return true;
        } catch (error) {
            if (!(error instanceof PendingMechanicError)) console.error(error);
            this.showDialog('Simulation port in progress', error.message);
            return false;
        }
    }

    toggleRun() {
        if (this.playback !== Playback.STOPPED) {
            this.stop();
        } else if (this.beginSimulation()) this.playback = Playback.RUNNING;
    }

    advanceSimulation() {
        try {
            this.simulation.update();
        } catch (error) {
            this.playback = Playback.PAUSED;
            if (!(error instanceof PendingMechanicError)) console.error(error);
            this.showDialog('Simulation port in progress', error.message);
        }
    }

    stop() {
        this.simulation?.stop();
        this.simulation = null;
        this.playback = Playback.STOPPED;
        this.accumulator = 0;
        this.audio.stopEffects();
    }

    showDialog(title, text) {
        this.dialog = { title, text };
        if (this.playback === Playback.RUNNING) this.playback = Playback.PAUSED;
    }

    machineKey() {
        return this.world?.puzzle.freeform ? 'freeform' : `puzzle:${this.world?.puzzle.id}`;
    }

    persistMachine() {
        if (this.world && this.playback === Playback.STOPPED) {
            this.save.saveMachine(this.machineKey(), this.world.snapshot());
        }
    }

    restoreMachine(key) {
        const saved = this.save.data.machines[key];
        if (!Array.isArray(saved)) return;
        try {
            const puzzle = this.world.puzzle;
            const verified = decodePuzzle(encodeMachine(puzzle, saved), { freeform: true });
            if (verified.parts.length === saved.length) this.world.restore(saved);
        } catch (error) {
            console.warn('Ignoring an invalid saved machine:', error);
        }
    }

    exportMachine() {
        if (!this.world) return;
        const parts = this.simulation?.design ?? this.world.parts;
        try {
            const bytes = encodeMachine(this.world.puzzle, parts);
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
            this.showDialog('Save machine', error.message);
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
                    puzzle.title = file.name;
                    this.stop();
                    this.world = new World(puzzle);
                    this.editor = new Editor(this.world);
                    this.inventoryPage = 0;
                    this.pendingPart = null;
                    this.dialog = null;
                    this.screen = Screen.MACHINE;
                    this.persistMachine();
                } catch (error) {
                    console.error('Could not import the machine:', error);
                    this.showDialog('Load machine', error.message);
                }
            },
            { once: true },
        );
        input.click();
    }

    inventory() {
        if (this.world?.puzzle.freeform) return PART_NAMES.map((name, type) => ({ name, type }));
        const byType = new Map();
        for (const part of this.world?.inventory ?? []) {
            if (!byType.has(part.type)) byType.set(part.type, { ...part, count: 0 });
            byType.get(part.type).count++;
        }
        return [...byType.values()].sort(
            (a, b) => partDefinition(a.type).order - partDefinition(b.type).order,
        );
    }

    frame(timestamp) {
        if (this.lastFrame !== null && this.playback === Playback.RUNNING && !this.dialog) {
            this.accumulator += Math.min(250, timestamp - this.lastFrame);
            const interval = 1000 / this.options.updatesPerSecond;
            while (this.accumulator >= interval && this.playback === Playback.RUNNING) {
                this.advanceSimulation();
                this.accumulator -= interval;
            }
        }
        this.lastFrame = timestamp;
        this.draw();
        this.animationFrame = requestAnimationFrame(this.frame);
    }

    draw() {
        this.ui.begin();
        const context = this.context;
        context.fillStyle = '#00a3a3';
        context.fillRect(0, 0, this.canvas.width, this.canvas.height);
        if (this.screen === Screen.LOADING) {
            this.ui.text('Loading original resources...', 320, 200, { align: 'center' });
            return;
        }
        if (this.screen === Screen.TITLE || this.screen === Screen.CREDITS) {
            this.sprites.world(this.sceneWorld);
            if (this.screen === Screen.TITLE) {
                this.ui.button('Play', 200, 364, 74, 25, 'continue');
                this.ui.button('Puzzles', 283, 364, 74, 25, 'puzzles');
                this.ui.button('Freeform', 366, 364, 74, 25, 'freeform');
            } else this.ui.button('Back', 8, 366, 64, 25, 'title');
        } else if (this.screen === Screen.PUZZLES) this.drawPuzzles();
        else if (this.world) {
            this.drawMachine();
            if (this.screen === Screen.BRIEFING) {
                this.ui.regions.length = 0;
                this.ui.dialog(this.world.puzzle.title, this.world.puzzle.objective, [
                    { label: 'Start', action: 'edit' },
                    { label: 'Puzzles', action: 'puzzles' },
                ]);
            }
        }
        if (this.dialog) {
            this.ui.regions.length = 0;
            this.ui.dialog(this.dialog.title, this.dialog.text);
        }
        this.canvas.style.cursor = this.editor?.drag
            ? 'grabbing'
            : this.ui.hit(this.pointer.x, this.pointer.y) || this.pendingPart
              ? 'pointer'
              : 'default';
    }

    drawPuzzles() {
        this.ui.text('The Even More Incredible Machine', 320, 25, {
            align: 'center',
            font: 'bold 18px Arial, sans-serif',
        });
        this.ui.text('Choose a puzzle', 320, 47, { align: 'center' });
        const puzzles = this.resources.puzzles.slice(this.page * 20, this.page * 20 + 20);
        for (const [index, puzzle] of puzzles.entries()) {
            const column = index >= 10 ? 1 : 0;
            const x = 14 + column * 312;
            const y = 60 + (index % 10) * 28;
            const done = this.save.data.completed.includes(puzzle.id) ? '* ' : '';
            const title = `${done}${puzzle.id}. ${puzzle.title.replace(/^TUTORIAL:\s*/, '')}`;
            this.ui.button(
                title.length > 39 ? `${title.slice(0, 36)}...` : title,
                x,
                y,
                300,
                24,
                `puzzle:${puzzle.id}`,
            );
        }
        this.ui.button('Back', 14, 363, 74, 25, 'title');
        this.ui.button('Previous', 200, 363, 85, 25, 'previous', { disabled: this.page === 0 });
        this.ui.text(`${this.page + 1} / 8`, 320, 380, { align: 'center' });
        this.ui.button('Next', 354, 363, 85, 25, 'next', { disabled: this.page === 7 });
        this.ui.text(`Levels completed: ${this.save.data.completed.length}/160`, 620, 350, {
            align: 'right',
        });
    }

    drawMachine() {
        const context = this.context;
        context.strokeStyle = '#006363';
        context.strokeRect(7.5, 7.5, 560, 352);
        this.sprites.world(this.world, { clip: PLAYFIELD });
        if (this.editor.selection !== null && this.playback === Playback.STOPPED) {
            const part = this.world.part(this.editor.selection);
            if (part && part.group !== 'inventory') {
                const bounds = this.sprites.bounds(part);
                context.setLineDash([3, 3]);
                context.strokeStyle = '#fff';
                context.strokeRect(
                    bounds.x - 1.5,
                    bounds.y - 1.5,
                    bounds.width + 3,
                    bounds.height + 3,
                );
                context.setLineDash([]);
            }
        }
        this.drawInventory();
        this.ui.panel(0, 365, 640, 35, '#00a3a3');
        this.ui.spriteButton(
            this.playback === Playback.STOPPED ? 16 : 18,
            12,
            370,
            'run',
            this.playback === Playback.STOPPED ? 'Run' : 'Stop',
        );
        this.ui.button('Pause', 44, 370, 48, 23, 'pause');
        this.ui.button('Step', 98, 370, 42, 23, 'step');
        this.ui.button('Reset', 146, 370, 48, 23, 'reset');
        this.ui.button('Flip', 200, 370, 38, 23, 'flip');
        this.ui.button('Bin', 244, 370, 36, 23, 'remove');
        this.ui.button('Undo', 286, 370, 45, 23, 'undo');
        this.ui.button('Goal', 337, 370, 42, 23, 'objective');
        this.ui.button('Puzzles', 385, 370, 57, 23, 'puzzles');
        this.ui.text(
            this.playback === Playback.STOPPED
                ? 'Design mode'
                : `${this.playback} · Tick ${this.world.ticks}`,
            452,
            386,
        );
        if (this.pendingPart && this.pointer.inside) {
            const type = this.pendingPart.type ?? this.world.part(this.pendingPart.id)?.type;
            if (type !== undefined) {
                const frame = this.resources.shape(90).frames[type];
                context.globalAlpha = 0.6;
                this.sprites.frame(
                    90,
                    type,
                    this.pointer.x - frame.width / 2,
                    this.pointer.y - frame.height / 2,
                );
                context.globalAlpha = 1;
            }
        }
    }

    drawInventory() {
        const inventory = this.inventory();
        const pageCount = Math.max(1, Math.ceil(inventory.length / 6));
        this.inventoryPage = Math.max(0, Math.min(this.inventoryPage, pageCount - 1));
        this.ui.spriteButton(37, 594, 7, 'inventory-up', 'Previous parts');
        for (const [index, item] of inventory
            .slice(this.inventoryPage * 6, this.inventoryPage * 6 + 6)
            .entries()) {
            const y = 31 + index * 48;
            const frame = this.resources.shape(90).frames[item.type];
            if (!frame) continue;
            const scale = Math.min(1, 58 / frame.width, 36 / frame.height);
            this.sprites.frame(90, item.type, 572 + (60 - frame.width * scale) / 2, y, { scale });
            if (item.count) this.ui.text(String(item.count), 631, y + 39, { align: 'right' });
            this.ui.regions.push({
                x: 570,
                y,
                width: 66,
                height: 45,
                action: this.world.puzzle.freeform ? `create:${item.type}` : `part:${item.id}`,
                label: PART_NAMES[item.type],
            });
        }
        this.ui.spriteButton(39, 594, 330, 'inventory-down', 'More parts');
        this.ui.text(`${this.inventoryPage + 1}/${pageCount}`, 602, 359, { align: 'center' });
        const hit = this.ui.hit(this.pointer.x, this.pointer.y);
        if (hit?.label) this.canvas.title = hit.label;
        else this.canvas.removeAttribute('title');
    }

    dispose() {
        this.abort.abort();
        cancelAnimationFrame(this.animationFrame);
        this.audio.dispose();
    }
}
