import { ORIGINAL_INTERFACE } from '../data/interface.mjs';

// 1038:0162: -MulDiv(7, LOGPIXELSY, 72). Use the 96-DPI logical pixel grid;
// backing resolution must not change the font's size or the game's layout.
const fontHeight = Math.round((ORIGINAL_INTERFACE.font.pointSize * 96) / 72);
export const INTERFACE_FONT = `${ORIGINAL_INTERFACE.font.weight} ${fontHeight}px sans-serif`;
export const PANEL_LABEL_FONT = 'bold 11px serif';

// 10b0:0676/0795. Line widths are GDI integer extents. Lines share the left
// edge of a centered block; the original reserves a full line below its limit.
const segmenters = new Map();
function paragraphTokens(text, locale) {
    const tokens = text.replace(/\r\n?/g, '\n').match(/\n|[^\S\n]+|[^\s]+/g) ?? [];
    if (!/^(zh|ja)(-|$)/.test(locale)) return tokens;
    if (!segmenters.has(locale))
        segmenters.set(locale, new Intl.Segmenter(locale, { granularity: 'word' }));
    const result = [];
    for (const token of tokens) {
        if (/^\s+$/.test(token)) {
            result.push(token);
            continue;
        }
        for (const { segment } of segmenters.get(locale).segment(token)) {
            // Closing punctuation belongs to the preceding word, not the next line.
            if (/^[、。，．！？：；）」』】〉》]+$/.test(segment) && result.length)
                result[result.length - 1] += segment;
            else result.push(segment);
        }
    }
    return result;
}

export function layoutParagraph(text, width, height, lineHeight, measure, locale = 'en') {
    const maxHeight = Math.min(height, 7 * lineHeight);
    const maxLines = Math.max(0, Math.floor((maxHeight - 1) / lineHeight));
    const lines = [];
    let line = '';
    let advance = 0;
    let blockWidth = 0;
    const flush = () => {
        lines.push(line.trimEnd());
        line = '';
        advance = 0;
    };
    for (const token of paragraphTokens(text, locale)) {
        if (lines.length >= maxLines) break;
        if (token === '\n') {
            flush();
        } else if (/^\s+$/.test(token)) {
            line += token;
            advance += measure(token);
        } else {
            const wordWidth = measure(token);
            if (line && advance + wordWidth >= width) flush();
            if (lines.length >= maxLines) break;
            line += token;
            advance += wordWidth;
            blockWidth = Math.max(blockWidth, Math.min(width, advance));
        }
    }
    if (line && lines.length < maxLines) flush();
    return {
        lines,
        x: Math.trunc((width - blockWidth - 1) / 2),
        y: Math.trunc((height - lines.length * lineHeight - 1) / 2) + 1,
    };
}
