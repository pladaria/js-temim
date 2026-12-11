export const configuration = Object.freeze({
    // A saved choice wins; otherwise match the browser's preferred languages.
    language: 'auto',
    assetsUrl: new URL('../win31/', import.meta.url),
    width: 640,
    height: 440,
    renderScale: 4,
    // Smooth the final canvas when fitting it to the viewport.
    smoothing: true,
    // Nominal 55 ms message-clock quantum; original-runtime pacing still needs comparison.
    updatesPerSecond: 1000 / 55,
});
