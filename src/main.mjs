import { TemimApp } from './app.mjs';

const canvas = document.querySelector('#game');
const app = new TemimApp(canvas);
for (const button of document.querySelectorAll('[data-command]')) {
    button.addEventListener('click', () => {
        app.command(button.dataset.command);
        button.closest('details')?.removeAttribute('open');
    });
}
document.addEventListener('pointerdown', (event) => {
    for (const menu of document.querySelectorAll('details[open]')) {
        if (!menu.contains(event.target)) menu.removeAttribute('open');
    }
});

await app.start();
// Exposed for diagnostics, automated checks and continuing the port in development.
globalThis.temim = app;
