// 10a0:062b. Bonus reels have 22 phases; design bonus falls faster at larger values.
export class Score {
    constructor(total, bonus = [0, 0]) {
        this.total = total >>> 0;
        [this.designBonus, this.runBonus] = bonus;
        this.designPhase = -4;
        this.runPhase = 0;
    }

    update(running) {
        if ((!running || this.designPhase) && this.designBonus) {
            this.designPhase +=
                this.designBonus > 4000
                    ? 4
                    : this.designBonus > 3000
                      ? 3
                      : this.designBonus > 1800
                        ? 2
                        : 1;
            if (this.designPhase > 21) {
                this.designPhase = 0;
                this.designBonus--;
            }
        }
        if ((running || this.runPhase) && this.runBonus) {
            if (++this.runPhase > 21) {
                this.runPhase = 0;
                this.runBonus--;
            }
        }
    }

    award() {
        this.total = (this.total + this.designBonus + this.runBonus) >>> 0;
        this.designBonus = this.runBonus = 0;
        this.designPhase = this.runPhase = 0;
        return this.total;
    }
}
