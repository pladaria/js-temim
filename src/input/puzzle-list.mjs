export const PUZZLE_LIST = Object.freeze({
    left: 48,
    top: 72,
    width: 400,
    height: 216,
    textLeft: 52,
    textTop: 76,
    rowHeight: 10,
    visibleRows: 21,
});

export class PuzzleList {
    constructor(count = 0) {
        this.count = count;
        this.offset = 0;
    }

    get pageHeight() {
        return PUZZLE_LIST.visibleRows * PUZZLE_LIST.rowHeight;
    }

    get maximumOffset() {
        return Math.max(0, this.count - PUZZLE_LIST.visibleRows) * PUZZLE_LIST.rowHeight;
    }

    contains(x, y) {
        const { left, top, width, height } = PUZZLE_LIST;
        return x >= left && x < left + width && y >= top && y < top + height;
    }

    scrollTo(offset) {
        this.offset = Math.max(0, Math.min(this.maximumOffset, offset));
    }

    scrollBy(delta) {
        this.scrollTo(this.offset + delta);
    }

    scrollPage(direction) {
        this.scrollBy(direction * this.pageHeight);
    }

    show(id) {
        this.scrollTo(Math.floor((id - 1) / PUZZLE_LIST.visibleRows) * this.pageHeight);
    }

    wheel(delta, mode, pixelsPerGamePixel) {
        const unit =
            mode === 1
                ? PUZZLE_LIST.rowHeight
                : mode === 2
                  ? this.pageHeight
                  : 1 / pixelsPerGamePixel;
        this.scrollBy(delta * unit);
    }

    get visibleRows() {
        const { textTop, rowHeight } = PUZZLE_LIST;
        const first = Math.floor(this.offset / rowHeight);
        const rows = [];
        for (let index = first; index < this.count; index++) {
            const y = textTop + index * rowHeight - this.offset;
            if (y >= textTop + this.pageHeight) break;
            rows.push({ id: index + 1, y });
        }
        return rows;
    }

    idAt(x, y) {
        if (!this.contains(x, y)) return null;
        const { textTop, rowHeight } = PUZZLE_LIST;
        if (y < textTop || y >= textTop + this.pageHeight) return null;
        const id = Math.floor((y - textTop + this.offset) / rowHeight) + 1;
        return id <= this.count ? id : null;
    }
}
