import english from './locales/en.json' with { type: 'json' };
import { configuration } from './configuration.mjs';
import { ORIGINAL_INTERFACE } from './data/interface.mjs';
import { MENU_GROUP_KEYS, MENU_COMMAND_KEYS } from './data/menu-keys.mjs';

// Native names keep the selector recognizable in every language.
export const LANGUAGES = Object.freeze([
    { code: 'en', name: 'English' },
    { code: 'es-ES', name: 'Español (España)' },
    { code: 'de', name: 'Deutsch' },
    { code: 'fr', name: 'Français' },
    { code: 'pt-PT', name: 'Português (Portugal)' },
    { code: 'pt-BR', name: 'Português (Brasil)' },
    { code: 'it', name: 'Italiano' },
    { code: 'nl', name: 'Nederlands' },
    { code: 'ru', name: 'Русский' },
    { code: 'zh-Hans', name: '简体中文' },
    { code: 'zh-Hant', name: '繁體中文' },
    { code: 'ja', name: '日本語' },
]);

export function resolveLanguage(tag) {
    if (typeof tag !== 'string') return null;
    try {
        const locale = new Intl.Locale(tag.replaceAll('_', '-'));
        const exact = LANGUAGES.find(
            (item) => item.code.toLowerCase() === locale.baseName.toLowerCase(),
        );
        if (exact) return exact.code;
        if (locale.language === 'es') return 'es-ES';
        if (locale.language === 'pt') return locale.region === 'BR' ? 'pt-BR' : 'pt-PT';
        if (locale.language === 'zh')
            return locale.maximize().script === 'Hant' ? 'zh-Hant' : 'zh-Hans';
        return LANGUAGES.find((item) => item.code === locale.language)?.code ?? null;
    } catch {
        return null;
    }
}

export function matchLanguage(tags = []) {
    for (const tag of tags) {
        const match = resolveLanguage(tag);
        if (match) return match;
    }
    return 'en';
}

export function initialLanguage(preference, browserLanguages, configured = configuration.language) {
    return (
        resolveLanguage(preference) ??
        resolveLanguage(configured) ??
        matchLanguage(browserLanguages)
    );
}

// A partially translated catalog falls back to English, including individual help runs.
function withFallback(source, overrides) {
    return Object.fromEntries(
        Object.entries(source).map(([key, value]) => [
            key,
            typeof value === 'string'
                ? typeof overrides?.[key] === 'string'
                    ? overrides[key]
                    : value
                : withFallback(value, overrides?.[key]),
        ]),
    );
}
export function resolveCatalog(translation) {
    return withFallback(english, translation);
}
export const catalog = resolveCatalog(english);
export const texts = catalog.interface;
export let language = 'en';
const listeners = new Set();
let changeGeneration = 0;

// Keep nested object identities: renderers retain references to texts and help topics.
function updateCatalog(target, source) {
    for (const [key, value] of Object.entries(source)) {
        if (typeof value === 'string') target[key] = value;
        else updateCatalog(target[key], value);
    }
}

function localizedMenus() {
    return ORIGINAL_INTERFACE.menus.map((group, index) => ({
        ...group,
        key: MENU_GROUP_KEYS[index],
        label: catalog.menus.groups[MENU_GROUP_KEYS[index]],
        items: group.items
            .filter((item) => !item.id || Object.hasOwn(MENU_COMMAND_KEYS, item.id))
            .map((item) => ({
                ...item,
                label: item.id ? catalog.menus.commands[MENU_COMMAND_KEYS[item.id]] : '',
                // Accelerators remain original command metadata.
                shortcut: item.label.split(/[\t\b]/)[1] ?? '',
            })),
    }));
}
export let menus = localizedMenus();

export async function setLanguage(code) {
    if (!LANGUAGES.some((item) => item.code === code)) throw new Error(`Unknown language: ${code}`);
    const generation = ++changeGeneration;
    const selected =
        code === 'en'
            ? english
            : (await import(`./locales/${code}.json`, { with: { type: 'json' } })).default;
    if (generation !== changeGeneration) return false;
    const previousTexts = { ...texts };
    updateCatalog(catalog, resolveCatalog(selected));
    language = code;
    menus = localizedMenus();
    for (const listener of listeners) listener({ language, previousTexts });
    return true;
}

export function onLanguageChange(listener) {
    listeners.add(listener);
    return () => listeners.delete(listener);
}

export async function initializeLanguage(
    preferences,
    browserLanguages = globalThis.navigator?.languages ??
        [globalThis.navigator?.language].filter(Boolean),
) {
    await setLanguage(initialLanguage(preferences.language, browserLanguages));
}

export function formatText(template, values) {
    return template.replace(/\{([a-zA-Z][a-zA-Z0-9]*)\}/g, (placeholder, key) => {
        if (!Object.hasOwn(values, key)) throw new Error(`Missing text parameter: ${key}`);
        return String(values[key]);
    });
}

// Localize presentation only: original puzzle records and saved machine descriptions stay intact.
export function puzzleText(puzzle) {
    return puzzle.freeform ? puzzle : (catalog.puzzles[puzzle.id] ?? puzzle);
}

export function puzzleHeading(puzzle) {
    return formatText(texts.puzzleTitle, { number: puzzle.id, title: puzzleText(puzzle).title });
}
