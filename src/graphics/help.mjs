// WinHelp was a separate application. Show its original document in an HTML dialog,
// keeping Windows window decorations out of the game's Canvas 2D client area.
export class HelpViewer {
    constructor(archive, onToggle = () => {}) {
        this.archive = archive;
        this.onToggle = onToggle;
        this.images = new Map();
        this.dialog = document.createElement('dialog');
        this.dialog.className = 'help-viewer';
        this.dialog.setAttribute('aria-label', archive.title);
        const controls = document.createElement('div');
        controls.className = 'help-controls';
        this.select = document.createElement('select');
        this.select.setAttribute('aria-label', 'Help topic');
        for (const topic of archive.topics.values()) {
            const option = document.createElement('option');
            option.value = topic.id;
            option.textContent = topic.title;
            this.select.append(option);
        }
        this.select.addEventListener('change', () => this.topic(Number(this.select.value)));
        const close = document.createElement('button');
        close.type = 'button';
        close.textContent = '×';
        close.setAttribute('aria-label', 'Close help');
        close.addEventListener('click', () => this.dialog.close());
        controls.append(this.select, close);
        this.content = document.createElement('article');
        this.dialog.append(controls, this.content);
        this.dialog.addEventListener('close', () => this.onToggle(false));
        document.body.append(this.dialog);
    }

    get open() {
        return this.dialog.open;
    }

    show() {
        this.topic(16);
        if (!this.open) this.dialog.showModal();
        this.onToggle(true);
    }

    image(id) {
        if (!this.images.has(id)) {
            const bitmap = this.archive.bitmap(id);
            const canvas = document.createElement('canvas');
            canvas.width = bitmap.width;
            canvas.height = bitmap.height;
            canvas
                .getContext('2d')
                .putImageData(new ImageData(bitmap.rgba, bitmap.width, bitmap.height), 0, 0);
            this.images.set(id, canvas.toDataURL());
        }
        const image = document.createElement('img');
        image.src = this.images.get(id);
        image.alt = '';
        return image;
    }

    topic(id) {
        const topic = this.archive.topics.get(id);
        if (!topic) return;
        this.select.value = id;
        this.content.replaceChildren();
        for (const block of topic.blocks) {
            const paragraph = document.createElement('div');
            paragraph.className = 'help-paragraph';
            paragraph.style.textAlign = block.centered
                ? 'center'
                : block.rightAligned
                  ? 'right'
                  : 'left';
            paragraph.style.marginTop = `${block.spacing[1] / 2}pt`;
            paragraph.style.marginBottom = `${block.spacing[2] / 2}pt`;
            paragraph.style.marginLeft = `${block.spacing[4] / 2}pt`;
            paragraph.style.marginRight = `${block.spacing[5] / 2}pt`;
            paragraph.style.textIndent = `${block.spacing[6] / 2}pt`;
            for (const run of block.runs) {
                if (run.break) {
                    paragraph.append(document.createElement('br'));
                    continue;
                }
                const node =
                    run.image !== undefined
                        ? this.image(run.image)
                        : document.createElement('span');
                if (run.text !== undefined) {
                    const font = this.archive.fonts[run.font];
                    node.textContent = run.text;
                    if (font) {
                        node.style.fontFamily = font.face;
                        node.style.fontSize = `${font.size}pt`;
                        node.style.fontWeight = font.bold ? 'bold' : 'normal';
                        node.style.fontStyle = font.italic ? 'italic' : 'normal';
                        node.style.color = font.color;
                    }
                }
                if (run.alignment) node.style.float = run.alignment === 1 ? 'left' : 'right';
                if (run.link !== null && run.link !== undefined) {
                    const link = document.createElement('a');
                    link.href = `#help-${run.link}`;
                    link.append(node);
                    link.addEventListener('click', (event) => {
                        event.preventDefault();
                        this.topic(run.link);
                    });
                    paragraph.append(link);
                } else paragraph.append(node);
            }
            this.content.append(paragraph);
        }
        this.content.scrollTop = 0;
    }
}
