import { bindConnections } from './game/connections.mjs';
import { encodeMachineDelta, decodeMachineDelta, isMachineDelta } from './io/machine-delta.mjs';

// Keep the existing key so earlier saves are discovered and migrated in place.
const STORAGE_KEY = 'js-temim:save:v1';
const STATE_VERSION = 2;

function migratePreferences(preferences) {
    const result = { ...preferences };
    if (typeof result.smoothAnimations !== 'boolean') {
        if (result.physicsMode === 'original') result.smoothAnimations = false;
        else if (result.physicsMode === 'enhanced') result.smoothAnimations = true;
    }
    delete result.physicsMode;
    delete result.fasterRopeUpdate;
    return result;
}

export class SaveStore {
    constructor(storage = globalThis.localStorage) {
        this.storage = storage;
        this.originalPuzzles = new Map();
        this.originalParts = new Map();
        this.needsMigration = false;
        this.data = {
            version: STATE_VERSION,
            completed: [],
            currentPuzzle: 1,
            highestUnlocked: 1,
            score: 0,
            machines: {},
            machineSettings: {},
            preferences: {},
        };
        try {
            const saved = JSON.parse(storage?.getItem(STORAGE_KEY) ?? 'null');
            if (saved?.version === 1 || saved?.version === STATE_VERSION) {
                this.needsMigration = saved.version !== STATE_VERSION;
                this.data.completed = [...new Set((saved.completed ?? []).filter(validPuzzleId))];
                if (validPuzzleId(saved.currentPuzzle))
                    this.data.currentPuzzle = saved.currentPuzzle;
                this.data.highestUnlocked = Math.min(
                    160,
                    Math.max(
                        1,
                        ...this.data.completed.map((id) => id + 1),
                        validPuzzleId(saved.highestUnlocked) ? saved.highestUnlocked : 1,
                    ),
                );
                if (
                    Number.isSafeInteger(saved.score) &&
                    saved.score >= 0 &&
                    saved.score <= 0xffffffff
                )
                    this.data.score = saved.score;
                if (saved.machines && typeof saved.machines === 'object') {
                    this.data.machines = saved.machines;
                }
                if (saved.machineSettings && typeof saved.machineSettings === 'object')
                    this.data.machineSettings = saved.machineSettings;
                if (saved.preferences && typeof saved.preferences === 'object') {
                    this.data.preferences = migratePreferences(saved.preferences);
                    this.needsMigration ||= Object.hasOwn(saved.preferences, 'physicsMode');
                }
            }
        } catch (error) {
            console.warn('Could not read TEMIM preferences:', error);
        }
    }

    write() {
        try {
            const state = this.compactState(this.data);
            this.storage?.setItem(STORAGE_KEY, JSON.stringify(state));
            this.data = state;
            this.needsMigration = false;
            return true;
        } catch (error) {
            console.warn('Could not save TEMIM progress:', error);
            return false;
        }
    }

    exportState() {
        return JSON.stringify(this.compactState(this.data));
    }

    importState(text) {
        const imported = JSON.parse(text);
        if (!validState(imported)) throw new Error('Invalid TEMIM game state file');
        const state = this.compactState(imported);
        for (const [key, machine] of Object.entries(state.machines)) {
            if (Array.isArray(machine)) continue;
            const original = this.baseline(key);
            if (!original) throw new Error('Original level is unavailable for game state import');
            decodeMachineDelta(machine, original);
        }
        // Commit first: a failed storage write must leave the current state intact.
        this.storage.setItem(STORAGE_KEY, JSON.stringify(state));
        this.data = state;
        this.needsMigration = false;
    }

    setOriginalPuzzles(puzzles) {
        this.originalPuzzles = new Map(puzzles.map((puzzle) => [`puzzle:${puzzle.id}`, puzzle]));
        this.originalParts.clear();
        if (
            this.needsMigration ||
            Object.entries(this.data.machines).some(
                ([key, parts]) => Array.isArray(parts) && this.originalPuzzles.has(key),
            )
        )
            this.write();
    }

    baseline(key) {
        if (!this.originalParts.has(key)) {
            const puzzle = this.originalPuzzles.get(key);
            if (!puzzle) return null;
            const parts = structuredClone(puzzle.parts);
            bindConnections(parts);
            this.originalParts.set(key, parts);
        }
        return this.originalParts.get(key);
    }

    compactState(state) {
        const machines = Object.fromEntries(
            Object.entries(state.machines).map(([key, machine]) => {
                const original = Array.isArray(machine) ? this.baseline(key) : null;
                return [key, original ? encodeMachineDelta(machine, original) : machine];
            }),
        );
        return {
            ...state,
            version: STATE_VERSION,
            machines,
            preferences: migratePreferences(state.preferences),
        };
    }

    loadMachine(key) {
        const machine = this.data.machines[key];
        if (machine === undefined) return null;
        if (Array.isArray(machine)) return structuredClone(machine);
        const original = this.baseline(key);
        if (!original) throw new Error('Original level is unavailable for the saved design');
        return decodeMachineDelta(machine, original);
    }

    complete(id, score = this.data.score) {
        if (!validPuzzleId(id)) return false;
        if (!this.data.completed.includes(id)) this.data.completed.push(id);
        this.data.currentPuzzle = Math.min(160, id + 1);
        this.data.highestUnlocked = Math.max(this.data.highestUnlocked, this.data.currentPuzzle);
        this.data.score = score;
        return this.write();
    }

    saveMachine(key, parts, puzzle = null) {
        if (!this.originalPuzzles.has(key) && puzzle && !puzzle.freeform)
            this.originalPuzzles.set(key, puzzle);
        const original = this.baseline(key);
        this.data.machines[key] = original
            ? encodeMachineDelta(parts, original)
            : structuredClone(parts);
        if (puzzle?.freeform)
            this.data.machineSettings[key] = {
                gravity: puzzle.gravity,
                airPressure: puzzle.airPressure,
                objective: puzzle.objective,
                musicId: puzzle.musicId,
            };
        return this.write();
    }
}

function validPuzzleId(id) {
    return Number.isInteger(id) && id >= 1 && id <= 160;
}

function isRecord(value) {
    return value !== null && typeof value === 'object' && !Array.isArray(value);
}

function validState(state) {
    return (
        isRecord(state) &&
        (state.version === 1 || state.version === STATE_VERSION) &&
        Array.isArray(state.completed) &&
        state.completed.every(validPuzzleId) &&
        validPuzzleId(state.currentPuzzle) &&
        validPuzzleId(state.highestUnlocked) &&
        Number.isSafeInteger(state.score) &&
        state.score >= 0 &&
        state.score <= 0xffffffff &&
        isRecord(state.machines) &&
        Object.values(state.machines).every(
            (machine) =>
                Array.isArray(machine) ||
                (state.version === STATE_VERSION && isMachineDelta(machine)),
        ) &&
        isRecord(state.machineSettings) &&
        Object.values(state.machineSettings).every(isRecord) &&
        isRecord(state.preferences)
    );
}
