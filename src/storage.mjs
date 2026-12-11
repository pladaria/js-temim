const STORAGE_KEY = 'js-temim:save:v1';

export class SaveStore {
    constructor(storage = globalThis.localStorage) {
        this.storage = storage;
        this.data = { version: 1, completed: [], currentPuzzle: 1, machines: {}, preferences: {} };
        try {
            const saved = JSON.parse(storage?.getItem(STORAGE_KEY) ?? 'null');
            if (saved?.version === 1) {
                this.data.completed = [...new Set((saved.completed ?? []).filter(validPuzzleId))];
                if (validPuzzleId(saved.currentPuzzle))
                    this.data.currentPuzzle = saved.currentPuzzle;
                if (saved.machines && typeof saved.machines === 'object') {
                    this.data.machines = saved.machines;
                }
                if (saved.preferences && typeof saved.preferences === 'object') {
                    this.data.preferences = saved.preferences;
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

    complete(id) {
        if (!validPuzzleId(id)) return false;
        if (!this.data.completed.includes(id)) this.data.completed.push(id);
        this.data.currentPuzzle = Math.min(160, id + 1);
        return this.write();
    }

    saveMachine(key, parts) {
        this.data.machines[key] = structuredClone(parts);
        return this.write();
    }
}

function validPuzzleId(id) {
    return Number.isInteger(id) && id >= 1 && id <= 160;
}
