import { HelpArchive } from './io/help.mjs';
import { HelpViewer } from './graphics/help.mjs';
import { TemimApp, Screen } from './app.mjs';
import { ORIGINAL_INTERFACE } from './data/interface.mjs';

const app = new TemimApp(document.querySelector('#game'));
let helpViewer = null;
let helpLoading = null;
const settings = document.querySelector('#settings');
const container = settings.querySelector('.settings-menu');
const commands = new Map([
    [102, 'puzzles'],
    [104, 'load'],
    [105, 'save'],
    [106, 'quit'],
    [301, 'sound'],
    [302, 'music'],
    [6011, 'faster-rope'],
    [402, 'help'],
    [401, 'about'],
]);
const preference = new Map([
    [301, ['soundOn', true]],
    [302, ['musicOn', true]],
    [6011, ['fasterRopeUpdate', false]],
]);

function renderMenu() {
    container.replaceChildren();
    for (const group of ORIGINAL_INTERFACE.menus) {
        const section = document.createElement('section');
        section.className = 'menu-group';
        const heading = document.createElement('div');
        heading.className = 'menu-heading';
        heading.textContent = group.label;
        section.append(heading);
        for (const item of group.items) {
            if (!item.id) continue;
            const [label, shortcut] = item.label.split(/[\t\b]/);
            const button = document.createElement('button');
            button.type = 'button';
            button.className = 'menu-item';
            button.dataset.command = commands.get(item.id);
            if ([102, 104, 105].includes(item.id)) {
                button.disabled =
                    app.screen !== Screen.CONTROL_PANEL ||
                    ([104, 105].includes(item.id) && !app.world?.puzzle.freeform);
            }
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
                if (item.id === 401) {
                    const existing = section.querySelector('.about-text');
                    if (existing) existing.remove();
                    else {
                        const about = document.createElement('div');
                        about.className = 'about-text';
                        about.textContent = ORIGINAL_INTERFACE.texts.about;
                        section.append(about);
                    }
                } else if (preference.has(item.id)) {
                    app.command(commands.get(item.id));
                    renderMenu();
                } else {
                    app.command(commands.get(item.id));
                    settings.open = false;
                }
            });
            section.append(button);
        }
        container.append(section);
    }
}

settings.addEventListener('toggle', () => {
    app.suspended = settings.open || !!helpViewer?.open;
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

document.addEventListener('temim-help', async () => {
    try {
        helpLoading ??= app.resources.bytes('TIMHELP.HLP').then((bytes) => new HelpArchive(bytes));
        const archive = await helpLoading;
        helpViewer ??= new HelpViewer(archive, (open) => {
            app.suspended = open || settings.open;
            app.lastFrame = null;
            app.accumulator = 0;
        });
        helpViewer.show();
    } catch (error) {
        helpLoading = null;
        console.error('Could not open the original help:', error);
    }
});

await app.start();
globalThis.temim = app;
