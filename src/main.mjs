import { TemimApp } from './app.mjs';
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
        [PhysicsMode.ENHANCED, catalog.browser.physicsEnhanced],
        [PhysicsMode.ORIGINAL, catalog.browser.physicsOriginal],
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

function syncFullscreen(input = document.querySelector('#fullscreen')) {
    if (!input) return;
    input.checked = !!document.fullscreenElement;
    input.disabled = !document.fullscreenEnabled || !document.documentElement.requestFullscreen;
}

document.addEventListener('fullscreenchange', () => syncFullscreen());

function renderFullscreen(section) {
    const label = document.createElement('label');
    label.className = 'menu-item';
    const input = document.createElement('input');
    input.id = 'fullscreen';
    input.type = 'checkbox';
    input.addEventListener('change', async () => {
        input.disabled = true;
        try {
            if (input.checked) await document.documentElement.requestFullscreen();
            else if (document.fullscreenElement) await document.exitFullscreen();
        } catch (error) {
            console.warn('Could not change fullscreen mode:', error);
        } finally {
            syncFullscreen();
        }
    });
    const caption = document.createElement('span');
    caption.textContent = catalog.browser.fullscreen;
    label.append(input, caption);
    syncFullscreen(input);
    section.append(label);
}

function renderRopeAntialiasing(section) {
    const label = document.createElement('label');
    label.className = 'menu-item';
    const input = document.createElement('input');
    input.id = 'rope-antialiasing';
    input.type = 'checkbox';
    input.checked = app.ropeAntialiasing;
    input.addEventListener('change', () => app.setRopeAntialiasing(input.checked));
    const caption = document.createElement('span');
    caption.textContent = catalog.browser.ropeAntialiasing;
    label.append(input, caption);
    section.append(label);
}

function renderGraphics(section) {
    const heading = document.createElement('div');
    heading.className = 'menu-heading';
    heading.textContent = catalog.browser.graphics;
    section.append(heading);
    renderFullscreen(section);
    const label = document.createElement('label');
    label.className = 'menu-item';
    const input = document.createElement('input');
    input.id = 'upscaling';
    input.type = 'checkbox';
    input.checked = app.scalingAlgorithm === 'xbrz4x';
    input.addEventListener('change', () => {
        app.setScalingAlgorithm(input.checked ? 'xbrz4x' : 'original').catch((error) => {
            console.error('Could not prepare scaled graphics:', error);
        });
    });
    const caption = document.createElement('span');
    caption.textContent = `${catalog.browser.upscaling} (${catalog.browser.upscalingXBRZ4x})`;
    label.append(input, caption);
    section.append(label);
    renderRopeAntialiasing(section);
}

function renderStateTransfer() {
    const section = document.createElement('section');
    section.className = 'menu-group';
    const heading = document.createElement('div');
    heading.className = 'menu-heading';
    heading.textContent = catalog.browser.gameState;
    const exportButton = document.createElement('button');
    exportButton.id = 'export-state';
    exportButton.type = 'button';
    exportButton.className = 'menu-item';
    const exportIcon = document.createElement('span');
    exportIcon.className = 'menu-icon export-state-icon';
    exportIcon.setAttribute('aria-hidden', 'true');
    const exportLabel = document.createElement('span');
    exportLabel.textContent = catalog.browser.exportState;
    exportButton.append(exportIcon, exportLabel);
    exportButton.addEventListener('click', () => {
        try {
            app.persistMachine();
            const blob = new Blob([app.save.exportState()], { type: 'application/json' });
            const url = URL.createObjectURL(blob);
            const link = document.createElement('a');
            link.href = url;
            link.download = 'js-temim-state.json';
            document.body.append(link);
            link.click();
            link.remove();
            setTimeout(() => URL.revokeObjectURL(url), 1000);
        } catch (error) {
            console.error('Could not export the game state:', error);
        }
    });
    const importButton = document.createElement('button');
    importButton.id = 'import-state';
    importButton.type = 'button';
    importButton.className = 'menu-item';
    const importIcon = document.createElement('span');
    importIcon.className = 'menu-icon import-state-icon';
    importIcon.setAttribute('aria-hidden', 'true');
    const importLabel = document.createElement('span');
    importLabel.textContent = catalog.browser.importState;
    importButton.append(importIcon, importLabel);
    const input = document.createElement('input');
    input.id = 'import-state-file';
    input.type = 'file';
    input.accept = '.json,application/json';
    input.hidden = true;
    importButton.addEventListener('click', () => input.click());
    input.addEventListener('change', async () => {
        const file = input.files[0];
        if (!file) return;
        importButton.disabled = true;
        try {
            app.save.importState(await file.text());
            window.location.reload();
        } catch (error) {
            console.error('Could not import the game state:', error);
        } finally {
            input.value = '';
            importButton.disabled = false;
        }
    });
    section.append(heading, exportButton, importButton, input);
    container.append(section);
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
            const { label } = item;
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
            button.addEventListener('click', () => {
                app.command(commands.get(item.id));
                renderMenu();
            });
            section.append(button);
        }
        container.append(section);
    }
    renderStateTransfer();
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
