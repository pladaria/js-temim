const STORAGE_KEY = 'js-temim:save:v1';

export class SaveStore {
    constructor(storage = globalThis.localStorage) {
        this.storage = storage;
        this.data = {
            version: 1,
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
            if (saved?.version === 1) {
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
                    this.data.preferences = saved.preferences;
                    // Discard the removed rendering preference from older saves.
                    delete this.data.preferences.fasterRopeUpdate;
                }
            }
        } catch (error) {
            console.warn('Could not read TEMIM preferences:', error);
        }
    }

    write() {
        try {
            this.storage?.setItem(STORAGE_KEY, JSON.stringify(this.data));
            return true;
        } catch (error) {
            console.warn('Could not save TEMIM progress:', error);
            return false;
        }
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
        this.data.machines[key] = structuredClone(parts);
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
