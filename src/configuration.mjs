export const configuration = Object.freeze({
    // A saved choice wins; otherwise match the browser's preferred languages.
    language: 'auto',
    assetsUrl: new URL('../win31/', import.meta.url),
    width: 640,
    height: 440,
    renderScale: 4,
    // Saved menu choice takes precedence; 'original' disables resource upscaling.
    scalingAlgorithm: 'xbrz4x',
    // Saved menu choice takes precedence; smooth rope and belt edges at the backing resolution.
    ropeAntialiasing: true,
    // Smooth the final canvas when fitting it to the viewport.
    smoothing: true,
    // Nominal 55 ms message-clock quantum; original-runtime pacing still needs comparison.
    updatesPerSecond: 1000 / 55,
    // Saved menu choice takes precedence; enhanced physics is experimental.
    physicsMode: 'enhanced',
    // Keep physics running after victory; zero shows the summary immediately.
    completionDelaySeconds: 1.5,
});
