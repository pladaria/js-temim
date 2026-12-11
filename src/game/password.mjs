// 10a0:0955 / 0a98 and 1070:18c9. The word selects the puzzle; the optional
// suffix carries a five-digit hexadecimal score and a base-34 checksum.
const checksumFactor = (word) =>
    [...word.slice(0, 3)].reduce((sum, char) => sum + char.charCodeAt(0), 0);
const readable = (text) => text.toUpperCase().replaceAll('0', 'Z').replaceAll('O', 'Y');

export function encodePassword(word, score) {
    word = word.trim().toUpperCase();
    const hex = (score + 0x100000).toString(16).slice(1);
    const check = (score * checksumFactor(word)).toString(34);
    return `${word}-${readable(hex + check)}`;
}

export function decodePassword(input, dictionary) {
    const text = input.trim().toUpperCase();
    const dash = text.indexOf('-');
    const word = dash < 0 ? text : text.slice(0, dash);
    const index = dictionary.findIndex((entry) => entry.trim().toUpperCase() === word);
    const id = index + 2;
    if (index < 0 || id > 160) return null;
    if (dash < 0) return { id, score: 0, validScore: true };
    const suffix = text
        .slice(dash + 1)
        .replaceAll('Z', '0')
        .replaceAll('Y', 'O');
    const hex = suffix.slice(0, 5);
    const check = suffix.slice(5);
    const validDigits = /^[0-9A-F]{5}$/.test(hex) && /^[0-9A-X]+$/.test(check);
    const score = validDigits ? Number.parseInt(hex, 16) : 0;
    const validScore = validDigits && Number.parseInt(check, 34) === score * checksumFactor(word);
    return { id, score: validScore ? score : 0, validScore };
}
