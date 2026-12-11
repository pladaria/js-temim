// Executed inside Chrome by check-browser.mjs.
export async function checkAudio(app) {
    const { AudioBackend } = await import('/src/audio.mjs');
    const { SoundFontMusic } = await import('/src/audio/soundfont.mjs');
    const { decodeMidi } = await import('/src/audio/midi.mjs');
    const check = (condition, message) => {
        if (!condition) throw new Error(message);
    };
    const delay = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
    const rms = (samples) =>
        Math.sqrt(samples.reduce((sum, value) => sum + value * value, 0) / samples.length);
    const effects = new OfflineAudioContext(1, 44100, 44100);
    const backend = new AudioBackend(app.resources);
    backend.context = effects;
    backend.effectsGain = effects.createGain();
    backend.effectsGain.connect(effects.destination);
    backend.playEffect(19);
    const effectRms = rms((await effects.startRendering()).getChannelData(0));
    const music = app.audio.music;
    await music.ready;
    check(music.mode === 'worklet', 'Secure origins must render music on the audio thread');
    app.audio.stopMusic();
    const song = decodeMidi(await app.resources.bytes('TIM.MID'));
    await music.play(song);
    const analyser = app.audio.context.createAnalyser();
    analyser.fftSize = 2048;
    app.audio.musicGain.connect(analyser);
    const samples = new Float32Array(2048);
    let musicRms = 0;
    for (let count = 0; count < 10; count++) {
        await delay(50);
        analyser.getFloatTimeDomainData(samples);
        musicRms = Math.max(musicRms, rms(samples));
    }
    app.audio.musicGain.disconnect(analyser);
    const before = (await music.request('inspect')).metrics.time;
    const start = performance.now();
    while (performance.now() - start < 300) {
        // Deliberately stall Canvas/input work. Music must keep its own sample clock.
    }
    const after = (await music.request('inspect')).metrics.time;
    const elapsed = (performance.now() - start) / 1000;
    check(Math.abs(after - before - elapsed) < 0.1, 'Music must not slow with the main thread');
    const node = music.node;
    let peakVoices = 0;
    for (let change = 0; change < 80; change++) {
        music.stop();
        await music.play(song);
        const metrics = (await music.request('inspect')).metrics;
        peakVoices = Math.max(peakVoices, metrics.voices);
        check(music.node === node, 'Song changes must reuse the same worklet');
        check(metrics.voices <= 128, 'Music voices must remain bounded');
    }
    music.stop();
    check(
        (await music.request('inspect')).metrics.voices === 0,
        'Stopped music must release voices',
    );
    check(music.pending.size === 0, 'Completed song changes must not retain waiting requests');
    let readbacks = 0;
    const readPixels = app.context.getImageData;
    app.context.getImageData = function (...args) {
        readbacks++;
        return readPixels.apply(this, args);
    };
    try {
        for (let change = 0; change < 80; change++) {
            app.command('edit');
            app.pointer.inside = true;
            app.pointer.x = 100 + change;
            app.pointer.y = 100;
            app.draw();
            app.command('control-panel');
            app.draw();
        }
    } finally {
        app.context.getImageData = readPixels;
    }
    check(readbacks === 0, 'Game and original cursors must not read back the canvas');
    // Exercise the HTTP-LAN path without requiring an insecure test server.
    const fallbackContext = new AudioContext();
    Object.defineProperty(fallbackContext, 'audioWorklet', { value: undefined });
    const fallback = new SoundFontMusic(fallbackContext, fallbackContext.destination);
    let fallbackRms;
    try {
        await fallback.ready;
        const shortSong = { ...song, duration: 1, events: song.events.filter((e) => e.time < 1) };
        await fallback.play(shortSong);
        check(fallback.mode === 'worker', 'LAN fallback must use a worker');
        fallbackRms = rms(fallback.voice.buffer.getChannelData(0));
        fallback.stop();
        const cancelled = fallback.play(song);
        fallback.stop();
        await cancelled;
        check(fallback.voice === null, 'Cancelled worker renders must never start stale music');
        check(fallback.pending.size === 0, 'Cancelled renders must release pending requests');
        const abandoned = new SoundFontMusic(fallbackContext, fallbackContext.destination);
        abandoned.dispose();
        await abandoned.ready;
        check(
            !abandoned.node && !abandoned.worker,
            'Disposed loading must not create audio workers',
        );
    } finally {
        fallback.dispose();
        fallback.dispose();
        await fallbackContext.close();
    }
    return {
        effectRms,
        musicRms,
        fallbackRms,
        peakVoices,
        independentClockSeconds: after - before,
        screenChanges: 80,
        cursorReadbacks: readbacks,
    };
}
