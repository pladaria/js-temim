export const configuration = Object.freeze({
    assetsUrl: new URL('../win31/', import.meta.url),
    width: 640,
    height: 400,
    smoothing: false,
    // Tick pacing still needs comparison against an original Win16 run.
    updatesPerSecond: 18.2,
});
