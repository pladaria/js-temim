export class InterfaceRenderer {
    constructor(context, sprites) {
        this.context = context;
        this.sprites = sprites;
        this.regions = [];
    }

    begin() {
        this.regions.length = 0;
        this.context.imageSmoothingEnabled = false;
        this.context.textBaseline = 'alphabetic';
        this.context.font = '12px Arial, sans-serif';
    }

    text(text, x, y, { color = '#000', align = 'left', font = '12px Arial, sans-serif' } = {}) {
        this.context.fillStyle = color;
        this.context.font = font;
        this.context.textAlign = align;
        this.context.fillText(text, x, y);
    }

    wrap(text, x, y, width, lineHeight = 17, color = '#000') {
        this.context.font = '12px Arial, sans-serif';
        for (const paragraph of text.split(/\r?\n/)) {
            let line = '';
            for (const word of paragraph.split(/\s+/)) {
                const candidate = line ? `${line} ${word}` : word;
                if (line && this.context.measureText(candidate).width > width) {
                    this.text(line, x, y, { color });
                    y += lineHeight;
                    line = word;
                } else line = candidate;
            }
            this.text(line, x, y, { color });
            y += lineHeight;
        }
        return y;
    }

    panel(x, y, width, height, color = '#c0c0c0') {
        const context = this.context;
        context.fillStyle = '#000';
        context.fillRect(x - 1, y - 1, width + 2, height + 2);
        context.fillStyle = color;
        context.fillRect(x, y, width, height);
        context.strokeStyle = '#fff';
        context.beginPath();
        context.moveTo(x + 1, y + height - 2);
        context.lineTo(x + 1, y + 1);
        context.lineTo(x + width - 2, y + 1);
        context.stroke();
        context.strokeStyle = '#555';
        context.beginPath();
        context.moveTo(x + width - 2, y + 1);
        context.lineTo(x + width - 2, y + height - 2);
        context.lineTo(x + 1, y + height - 2);
        context.stroke();
    }

    button(label, x, y, width, height, action, { disabled = false, selected = false } = {}) {
        this.panel(x, y, width, height, selected ? '#aaa' : '#c0c0c0');
        this.text(label, x + width / 2, y + height / 2 + 4, {
            color: disabled ? '#777' : '#000',
            align: 'center',
        });
        this.regions.push({ x, y, width, height, action, disabled, label });
    }

    spriteButton(frame, x, y, action, label) {
        const shape = this.sprites.resources.shape(74).frames[frame];
        this.sprites.frame(74, frame, x, y);
        this.regions.push({ x, y, width: shape.width, height: shape.height, action, label });
    }

    dialog(title, text, buttons = [{ label: 'OK', action: 'close' }]) {
        const width = 430;
        const height = 220;
        const x = 105;
        const y = 90;
        this.context.fillStyle = '#0006';
        this.context.fillRect(0, 0, 640, 400);
        this.panel(x, y, width, height);
        this.context.fillStyle = '#000080';
        this.context.fillRect(x + 3, y + 3, width - 6, 21);
        this.text(title, x + 10, y + 18, { color: '#fff', font: 'bold 12px Arial, sans-serif' });
        this.wrap(text, x + 18, y + 52, width - 36);
        const totalWidth = buttons.length * 110;
        buttons.forEach((button, index) =>
            this.button(
                button.label,
                x + (width - totalWidth) / 2 + index * 110,
                y + height - 39,
                100,
                25,
                button.action,
                button,
            ),
        );
    }

    hit(x, y) {
        return (
            this.regions
                .toReversed()
                .find(
                    (region) =>
                        !region.disabled &&
                        x >= region.x &&
                        y >= region.y &&
                        x < region.x + region.width &&
                        y < region.y + region.height,
                ) ?? null
        );
    }
}
