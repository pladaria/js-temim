import { TemimApp } from './app.mjs';
import { SCALING_ALGORITHMS } from './graphics/scaling/algorithms.mjs';
import { PhysicsMode } from './game/physics-mode.mjs';
import {
    catalog,
    language,
    menus,
    texts,
    LANGUAGES,
    initializeLanguage,
    setLanguage,
    onLanguageChange,
} from './localization.mjs';

const app = new TemimApp(document.querySelector('#game'));
await initializeLanguage(app.save.data.preferences);
const settings = document.querySelector('#settings');
const container = settings.querySelector('.settings-menu');
function localizeBrowser() {
    document.documentElement.lang = language;
    document.title = catalog.browser.title;
    const menuButton = settings.querySelector('summary');
    menuButton.setAttribute('aria-label', catalog.browser.gameMenu);
    menuButton.title = catalog.browser.gameMenu;
    container.setAttribute('aria-label', catalog.browser.gameMenu);
    app.canvas.setAttribute('aria-label', catalog.browser.gameCanvas);
    app.canvas.textContent = catalog.browser.canvasUnsupported;
}
localizeBrowser();
const commands = new Map([
    [301, 'sound'],
    [302, 'music'],
]);
const preference = new Map([
    [301, ['soundOn', true]],
    [302, ['musicOn', true]],
]);

function renderPhysicsModes(section) {
    const group = document.createElement('div');
    group.setAttribute('role', 'radiogroup');
    group.setAttribute('aria-label', catalog.browser.physicsMode);
    for (const [mode, text] of [
        [PhysicsMode.ORIGINAL, catalog.browser.physicsOriginal],
        [PhysicsMode.ENHANCED, catalog.browser.physicsEnhanced],
    ]) {
        const label = document.createElement('label');
        label.className = 'menu-item';
        const input = document.createElement('input');
        input.type = 'radio';
        input.name = 'physics-mode';
        input.value = mode;
        input.checked = app.physicsMode === mode;
        input.addEventListener('change', () => {
            if (input.checked) app.setPhysicsMode(mode);
        });
        const caption = document.createElement('span');
        caption.textContent = text;
        label.append(input, caption);
        group.append(label);
    }
    section.append(group);
}

function renderGraphics(section) {
    const heading = document.createElement('div');
    heading.className = 'menu-heading';
    heading.textContent = catalog.browser.graphics;
    const label = document.createElement('label');
    label.className = 'menu-item';
    const caption = document.createElement('span');
    caption.textContent = catalog.browser.upscaling;
    const select = document.createElement('select');
    select.id = 'upscaling';
    for (const algorithm of SCALING_ALGORITHMS) {
        const option = document.createElement('option');
        option.value = algorithm.id;
        option.textContent = catalog.browser[algorithm.labelKey];
        select.append(option);
    }
    select.value = app.scalingAlgorithm;
    select.addEventListener('change', () => app.setScalingAlgorithm(select.value));
    label.append(caption, select);
    section.append(heading, label);
}

function renderAbout() {
    const section = document.createElement('section');
    section.className = 'menu-group about-setting';
    const heading = document.createElement('div');
    heading.className = 'menu-heading';
    heading.textContent = catalog.browser.about;
    const project = document.createElement('a');
    project.className = 'menu-item project-link';
    project.href = 'https://github.com/pladaria/js-temim';
    project.target = '_blank';
    project.rel = 'noopener noreferrer';
    project.textContent = catalog.browser.viewProject;
    section.append(heading, project);
    container.append(section);
}

function renderMenu() {
    container.replaceChildren();
    const languageGroup = document.createElement('label');
    languageGroup.className = 'menu-group language-setting';
    const languageLabel = document.createElement('span');
    languageLabel.textContent = catalog.browser.language;
    const languageSelect = document.createElement('select');
    languageSelect.id = 'language';
    for (const locale of LANGUAGES) {
        const option = document.createElement('option');
        option.value = locale.code;
        option.lang = locale.code;
        option.textContent = locale.name;
        languageSelect.append(option);
    }
    languageSelect.value = language;
    languageSelect.addEventListener('change', async () => {
        const wasFocused = document.activeElement === languageSelect;
        languageSelect.disabled = true;
        try {
            if (await setLanguage(languageSelect.value)) {
                app.save.data.preferences.language = language;
                app.save.write();
            }
        } catch (error) {
            languageSelect.value = language;
            console.warn('Could not change language:', error);
        } finally {
            languageSelect.disabled = false;
            if (wasFocused && settings.open) document.querySelector('#language')?.focus();
        }
    });
    languageGroup.append(languageLabel, languageSelect);
    container.append(languageGroup);
    const graphics = document.createElement('section');
    graphics.className = 'menu-group';
    renderGraphics(graphics);
    container.append(graphics);
    for (const group of menus) {
        const section = document.createElement('section');
        section.className = 'menu-group';
        const heading = document.createElement('div');
        heading.className = 'menu-heading';
        heading.textContent = group.label;
        section.append(heading);
        if (group.key === 'speed') renderPhysicsModes(section);
        for (const item of group.items) {
            if (!item.id) continue;
            const { label, shortcut } = item;
            const button = document.createElement('button');
            button.type = 'button';
            button.className = 'menu-item';
            button.dataset.command = commands.get(item.id);
            if (preference.has(item.id)) {
                const [key, fallback] = preference.get(item.id);
                const checkbox = document.createElement('input');
                checkbox.type = 'checkbox';
                checkbox.checked = app.save.data.preferences[key] ?? fallback;
                checkbox.tabIndex = -1;
                checkbox.style.pointerEvents = 'none';
                button.append(checkbox);
                button.setAttribute('role', 'menuitemcheckbox');
                button.setAttribute('aria-checked', String(checkbox.checked));
            }
            const text = document.createElement('span');
            text.textContent = label;
            button.append(text);
            if (shortcut) {
                const keyboard = document.createElement('kbd');
                keyboard.textContent = shortcut;
                button.append(keyboard);
            }
            button.addEventListener('click', () => {
                app.command(commands.get(item.id));
                renderMenu();
            });
            section.append(button);
        }
        container.append(section);
    }
    renderAbout();
}

onLanguageChange(({ previousTexts }) => {
    localizeBrowser();
    if (app.dialog) {
        const translate = (value) => {
            const entry = Object.entries(previousTexts).find(([, text]) => text === value);
            return entry ? texts[entry[0]] : value;
        };
        app.dialog.title = translate(app.dialog.title);
        app.dialog.text = translate(app.dialog.text);
        for (const button of app.dialog.buttons ?? []) button.label = translate(button.label);
    }
    if (settings.open) renderMenu();
    app.draw();
});

settings.addEventListener('toggle', () => {
    app.suspended = settings.open;
    app.accumulator = 0;
    app.lastFrame = null;
    if (settings.open) renderMenu();
});
document.addEventListener('pointerdown', (event) => {
    if (!settings.contains(event.target)) settings.open = false;
});
document.addEventListener(
    'keydown',
    (event) => {
        if (event.key === 'Escape' && settings.open) {
            event.preventDefault();
            event.stopImmediatePropagation();
            settings.open = false;
        }
    },
    { capture: true },
);

await app.start();
globalThis.temim = app;
