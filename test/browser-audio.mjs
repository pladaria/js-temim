// Executed inside Chrome by check-browser.mjs.
export async function checkAudio(app) {
    const { AudioBackend } = await import('/src/audio.mjs');
    const { SoundFontMusic } = await import('/src/audio/soundfont.mjs');
    const { decodeMidi } = await import('/src/audio/midi.mjs');
    const { ExtraEffect } = await import('/src/data/extra-audio.mjs');
    await app.audio.prepareEffects();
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
    // Reproduce the bike on the real Web Audio renderer, with requests arriving on a
    // 60 Hz display clock. Each sample must still restart at exact native boundaries.
    const bikeContext = new OfflineAudioContext(1, 48000, 48000);
    const bike = new AudioBackend(app.resources);
    let arrival = 0;
    bike.context = {
        get currentTime() {
            return arrival;
        },
        createBuffer: (...args) => bikeContext.createBuffer(...args),
        createBufferSource: () => bikeContext.createBufferSource(),
    };
    bike.effectsGain = bikeContext.createGain();
    bike.effectsGain.connect(bikeContext.destination);
    for (let tick = 1; tick <= 18; tick++) {
        const time = tick * 0.055;
        arrival = Math.ceil(time * 60 - 1e-9) / 60;
        bike.playEffect(2, time);
    }
    const bikeSamples = (await bikeContext.startRendering()).getChannelData(0);
    const period = 2640; // 55 ms at 48 kHz.
    let bikePeriodError = 0;
    for (let frame = 8000; frame < 44000; frame++)
        bikePeriodError = Math.max(
            bikePeriodError,
            Math.abs(bikeSamples[frame] - bikeSamples[frame + period]),
        );
    check(rms(bikeSamples) > 0.01, 'The scheduled bike must remain audible');
    check(bikePeriodError < 0.0001, 'Bike restarts must keep the original 55 ms waveform period');
    const motor = app.audio.effects.get(ExtraEffect.ELECTRIC_MOTOR_LOOP);
    check(
        motor.numberOfChannels === 2 && Math.abs(motor.duration - 4.4245) < 0.002,
        'The full stereo electric motor loop must decode',
    );
    check(rms(motor.getChannelData(0)) > 0.01, 'The electric motor must be audible');
    const generator = app.audio.effects.get(ExtraEffect.GENERATOR_LOOP);
    check(
        generator.numberOfChannels === 2 && Math.abs(generator.duration - 7.317) < 0.002,
        'The stereo generator loop must decode',
    );
    check(rms(generator.getChannelData(0)) > 0.01, 'The generator must be audible');
    const beltBuffer = app.audio.effects.get(ExtraEffect.CONVEYOR_LOOP);
    const rawBelt = beltBuffer.getChannelData(0);
    const beltLength = beltBuffer.length;
    const beltRate = beltBuffer.sampleRate;
    const loopContext = new OfflineAudioContext(1, beltLength * 3, beltRate);
    const loopingBelt = new AudioBackend(app.resources);
    loopingBelt.effects.set(ExtraEffect.CONVEYOR_LOOP, beltBuffer);
    let loopTime = 0;
    let loopVoices = 0;
    loopingBelt.context = {
        get currentTime() {
            return loopTime;
        },
        createBuffer: (...args) => loopContext.createBuffer(...args),
        createBufferSource: () => {
            loopVoices++;
            return loopContext.createBufferSource();
        },
    };
    loopingBelt.effectsGain = loopContext.createGain();
    loopingBelt.effectsGain.connect(loopContext.destination);
    loopingBelt.playLoopEffect(ExtraEffect.CONVEYOR_LOOP);
    for (let tick = 1; tick <= 20; tick++) {
        loopTime = tick * 0.055;
        loopingBelt.playLoopEffect(ExtraEffect.CONVEYOR_LOOP, tick * 0.055);
    }
    loopTime = (beltLength * 2) / beltRate;
    loopingBelt.stopEffect(ExtraEffect.CONVEYOR_LOOP);
    const loopSamples = (await loopContext.startRendering()).getChannelData(0);
    let beltLoopError = 0;
    for (let frame = 0; frame < loopSamples.length; frame++) {
        const expected = frame < beltLength * 2 ? rawBelt[frame % beltLength] : 0;
        beltLoopError = Math.max(beltLoopError, Math.abs(loopSamples[frame] - expected));
    }
    check(loopVoices === 1, 'Conveyor heartbeats must retain one looping voice');
    check(beltLoopError < 0.000001, 'The conveyor must loop the full PCM and then stop');
    const renderMix = async (ids) => {
        const context = new OfflineAudioContext(1, 24000, 48000);
        const mixer = new AudioBackend(app.resources);
        mixer.context = context;
        mixer.effectsGain = context.createGain();
        mixer.effectsGain.connect(context.destination);
        for (const id of ids) mixer.playEffect(id, 0.055);
        mixer.stopEffect(1, 0.22);
        return (await context.startRendering()).getChannelData(0);
    };
    const [beltOnly, bikeOnly, mixed] = await Promise.all([
        renderMix([1]),
        renderMix([2]),
        renderMix([1, 2]),
    ]);
    let mixingError = 0;
    for (let frame = 0; frame < mixed.length; frame++)
        mixingError = Math.max(
            mixingError,
            Math.abs(mixed[frame] - beltOnly[frame] - bikeOnly[frame]),
        );
    check(mixingError < 0.000001, 'Distinct effects must mix without cutting each other');
    check(
        rms(mixed.subarray(12000, 19200)) > 0.001,
        'Stopping the belt must leave the bike sample playing',
    );
    const basketballContext = new OfflineAudioContext(1, 44100, 44100);
    const basketball = new AudioBackend(app.resources);
    basketball.context = basketballContext;
    basketball.effectsGain = basketballContext.createGain();
    basketball.effectsGain.connect(basketballContext.destination);
    await basketball.prepareEffects();
    const bounceBuffer = basketball.effects.get(ExtraEffect.BASKETBALL_BOUNCE);
    const bounceDuration = bounceBuffer.duration;
    const basketballPeak = bounceBuffer
        .getChannelData(0)
        .reduce((peak, value) => Math.max(peak, Math.abs(value)), 0);
    check(
        basketballPeak > 0.79 && basketballPeak < 1,
        'Basketball impact must be normalized without clipping',
    );
    check(
        Math.abs(bounceDuration - 11584 / 44100) < 0.001,
        'Compression must retain the bounce duration',
    );
    basketball.playEffect(ExtraEffect.BASKETBALL_BOUNCE);
    const basketballRms = rms((await basketballContext.startRendering()).getChannelData(0));
    check(basketballRms > 0.001, 'The additional basketball recording must reach the audio output');
    const tennisBuffer = app.audio.effects.get(ExtraEffect.TENNIS_BALL_BOUNCE);
    const tennisSamples = tennisBuffer.getChannelData(0);
    const tennisPeak = tennisSamples.reduce((peak, value) => Math.max(peak, Math.abs(value)), 0);
    const tennisOnset =
        tennisSamples.findIndex((value) => Math.abs(value) >= tennisPeak * 0.05) /
        tennisBuffer.sampleRate;
    check(tennisPeak > 0.79 && tennisPeak < 1, 'Tennis impact must be normalized without clipping');
    check(
        tennisOnset >= 0 && tennisOnset < 0.005,
        'Tennis impact must start without leading silence',
    );
    check(
        tennisBuffer.duration > 0.95 && tennisBuffer.duration < 0.96,
        'Trimming must preserve the complete tennis impact tail',
    );
    const baseballBuffer = app.audio.effects.get(ExtraEffect.BASEBALL_IMPACT);
    const baseballSamples = baseballBuffer.getChannelData(0);
    const baseballPeak = baseballSamples.reduce(
        (peak, value) => Math.max(peak, Math.abs(value)),
        0,
    );
    const baseballOnset =
        baseballSamples.findIndex((value) => Math.abs(value) >= baseballPeak * 0.05) /
        baseballBuffer.sampleRate;
    check(
        baseballPeak > 0.79 && baseballPeak < 1,
        'Baseball impact must be normalized without clipping',
    );
    check(
        baseballOnset >= 0 && baseballOnset < 0.005,
        'Baseball impact must start without leading silence',
    );
    check(
        baseballBuffer.duration > 0.44 && baseballBuffer.duration < 0.46,
        'The baseball recording must preserve its complete tail after trimming',
    );
    const bucketBuffer = app.audio.effects.get(ExtraEffect.BUCKET_IMPACT);
    const bucketSamples = bucketBuffer.getChannelData(0);
    const bucketPeak = bucketSamples.reduce((peak, value) => Math.max(peak, Math.abs(value)), 0);
    check(
        bucketBuffer.duration > 1.33 && bucketBuffer.duration < 1.35,
        'The bucket recording must end before the second source impact',
    );
    check(
        bucketPeak > 0.79 && bucketPeak < 1,
        'The bucket recording must be normalized without clipping',
    );
    const bucketWindow = Math.round(bucketBuffer.sampleRate * 0.01);
    let bucketImpactGroups = 0;
    let lastLoudFrame = -Infinity;
    for (let start = 0; start < bucketSamples.length; start += bucketWindow) {
        const peak = bucketSamples
            .subarray(start, start + bucketWindow)
            .reduce((maximum, value) => Math.max(maximum, Math.abs(value)), 0);
        if (peak <= bucketPeak * 0.1) continue;
        if ((start - lastLoudFrame) / bucketBuffer.sampleRate > 0.35) bucketImpactGroups++;
        lastLoudFrame = start;
    }
    check(bucketImpactGroups === 1, 'Only the first bucket impact may remain');
    const bowlingBuffer = app.audio.effects.get(ExtraEffect.BOWLING_BALL_IMPACT);
    const bowlingSamples = bowlingBuffer.getChannelData(0);
    const bowlingRate = bowlingBuffer.sampleRate;
    check(
        Math.abs(bowlingBuffer.duration - 1.2) < 0.001,
        'The bowling recording must last exactly 1.2 seconds',
    );
    const bowlingPeak = bowlingSamples.reduce((peak, value) => Math.max(peak, Math.abs(value)), 0);
    check(
        bowlingPeak > 0.79 && bowlingPeak < 1,
        'The bowling recording must be normalized without clipping',
    );
    const bowlingFadeRatio =
        rms(bowlingSamples.subarray(Math.round(1.15 * bowlingRate))) /
        rms(bowlingSamples.subarray(0, Math.round(0.9 * bowlingRate)));
    check(bowlingFadeRatio < 0.05, 'The final bowling tail must fade to silence');
    const crankBuffer = app.audio.effects.get(ExtraEffect.JACK_CRANK);
    const crankSamples = crankBuffer.getChannelData(0);
    const crankPeak = crankSamples.reduce((peak, value) => Math.max(peak, Math.abs(value)), 0);
    check(
        Math.abs(crankBuffer.duration - 2.9) < 0.001,
        'The crank recording must include a short margin beyond the 2.64-second winding phase',
    );
    check(crankPeak > 0.79 && crankPeak < 1, 'The crank must be normalized without clipping');
    check(rms(crankSamples) > 0.01, 'The crank recording must contain audible mechanical motion');
    const jackPopBuffer = app.audio.effects.get(ExtraEffect.JACK_POP);
    const jackPopSamples = jackPopBuffer.getChannelData(0);
    const jackPopPeak = jackPopSamples.reduce((peak, value) => Math.max(peak, Math.abs(value)), 0);
    const jackPopOnset =
        jackPopSamples.findIndex((value) => Math.abs(value) >= jackPopPeak * 0.01) /
        jackPopBuffer.sampleRate;
    check(
        jackPopBuffer.duration > 3.44 && jackPopBuffer.duration < 3.45,
        'The combined jack pop must preserve the complete laugh and spring tails',
    );
    check(jackPopPeak > 0.79 && jackPopPeak < 1, 'The combined jack pop must avoid clipping');
    check(jackPopOnset < 0.005, 'The combined jack pop must start without leading silence');
    check(
        rms(jackPopSamples.subarray(Math.round(2.1 * jackPopBuffer.sampleRate))) > 0.005,
        'The laugh must continue after the shorter spring recording ends',
    );
    const balloonBuffer = app.audio.effects.get(ExtraEffect.BALLOON_POP);
    const balloonSamples = balloonBuffer.getChannelData(0);
    const balloonPeak = balloonSamples.reduce((peak, value) => Math.max(peak, Math.abs(value)), 0);
    const balloonOnset =
        balloonSamples.findIndex((value) => Math.abs(value) >= balloonPeak * 0.01) /
        balloonBuffer.sampleRate;
    check(
        balloonBuffer.duration > 0.85 && balloonBuffer.duration < 0.87,
        'The balloon pop must preserve the complete recording tail',
    );
    check(balloonPeak > 0.79 && balloonPeak < 1, 'The balloon pop must avoid clipping');
    check(balloonOnset < 0.005, 'The balloon pop must start without leading silence');
    const metalBuffer = app.audio.effects.get(ExtraEffect.METAL_BALL_IMPACT);
    const metalSamples = metalBuffer.getChannelData(0);
    const metalPeak = metalSamples.reduce((peak, value) => Math.max(peak, Math.abs(value)), 0);
    const metalOnset =
        metalSamples.findIndex((value) => Math.abs(value) >= metalPeak * 0.01) /
        metalBuffer.sampleRate;
    check(
        metalBuffer.duration > 1.6 && metalBuffer.duration < 1.62,
        'The metal impact must preserve the complete recording tail',
    );
    check(
        metalPeak > 0.79 && metalPeak < 1,
        'The metal impact must be normalized without clipping',
    );
    check(metalOnset < 0.005, 'The metal impact must start without leading silence');
    const trampolineBuffer = app.audio.effects.get(ExtraEffect.TRAMPOLINE_SPRING);
    const trampolineSamples = trampolineBuffer.getChannelData(0);
    const trampolineRate = trampolineBuffer.sampleRate;
    check(
        Math.abs(trampolineBuffer.duration - 5) < 0.001,
        'The trampoline recording must last exactly 5 seconds',
    );
    const trampolinePeak = trampolineSamples.reduce(
        (peak, value) => Math.max(peak, Math.abs(value)),
        0,
    );
    check(
        trampolinePeak > 0.79 && trampolinePeak < 1,
        'The trampoline recording must be normalized without clipping',
    );
    const trampolineFadeRatio =
        rms(trampolineSamples.subarray(Math.round(4.95 * trampolineRate))) /
        rms(trampolineSamples.subarray(4 * trampolineRate, Math.round(4.25 * trampolineRate)));
    check(trampolineFadeRatio < 0.1, 'The final trampoline second must fade to silence');
    const springContext = new OfflineAudioContext(1, 44100 * 3, 44100);
    const springAudio = new AudioBackend(app.resources);
    springAudio.context = springContext;
    springAudio.effectsGain = springContext.createGain();
    springAudio.effectsGain.connect(springContext.destination);
    springAudio.effects.set(ExtraEffect.TRAMPOLINE_SPRING, trampolineBuffer);
    springAudio.playEffect(ExtraEffect.TRAMPOLINE_SPRING, undefined, { playbackRate: 2 });
    check(
        springAudio.effectChannels.get(ExtraEffect.TRAMPOLINE_SPRING).playbackRate.value === 2,
        'The trampoline spring must play at twice the speed with its pitch raised',
    );
    const fastSpring = (await springContext.startRendering()).getChannelData(0);
    check(rms(fastSpring.subarray(0, 44100)) > 0.01, 'The faster spring must be audible');
    check(
        rms(fastSpring.subarray(Math.round(2.51 * 44100))) === 0,
        'The five-second spring must finish after 2.5 seconds at double speed',
    );
    const punchBuffer = app.audio.effects.get(ExtraEffect.BOXING_GLOVE_PUNCH);
    const punchSamples = punchBuffer.getChannelData(0);
    const punchPeak = punchSamples.reduce((peak, value) => Math.max(peak, Math.abs(value)), 0);
    check(
        punchBuffer.duration > 1.28 && punchBuffer.duration < 1.3,
        'The boxing glove punch must retain the complete recording',
    );
    check(punchPeak > 0.79 && punchPeak < 1, 'The boxing glove punch must avoid clipping');
    check(rms(punchSamples) > 0.01, 'The boxing glove punch must contain audible audio');
    const renderBounce = async (volume) => {
        const context = new OfflineAudioContext(1, 44100, 44100);
        const audio = new AudioBackend(app.resources);
        audio.context = context;
        audio.effectsGain = context.createGain();
        audio.effectsGain.connect(context.destination);
        await audio.prepareEffects();
        audio.playEffect(ExtraEffect.BASKETBALL_BOUNCE, undefined, { volume });
        return (await context.startRendering()).getChannelData(0);
    };
    const [fullBounce, quietBounce, silentBounce] = await Promise.all([
        renderBounce(1),
        renderBounce(0.25),
        renderBounce(0),
    ]);
    check(
        Math.abs(rms(quietBounce) / rms(fullBounce) - 0.25) < 0.0001,
        'A weaker bounce must be quieter at the audio output',
    );
    check(rms(silentBounce) === 0, 'Below-threshold bounces must produce silence');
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
        basketballRms,
        basketballPeak,
        tennisPeak,
        tennisOnset,
        baseballPeak,
        baseballOnset,
        bucketImpactGroups,
        bucketDuration: bucketBuffer.duration,
        bowlingDuration: bowlingBuffer.duration,
        bowlingFadeRatio,
        crankDuration: crankBuffer.duration,
        crankPeak,
        jackPopDuration: jackPopBuffer.duration,
        jackPopPeak,
        jackPopOnset,
        balloonDuration: balloonBuffer.duration,
        balloonPeak,
        balloonOnset,
        metalDuration: metalBuffer.duration,
        metalPeak,
        metalOnset,
        trampolineDuration: trampolineBuffer.duration,
        trampolinePeak,
        trampolineFadeRatio,
        punchDuration: punchBuffer.duration,
        punchPeak,
        quietBounceRatio: rms(quietBounce) / rms(fullBounce),
        bikePeriodError,
        beltLoopError,
        mixingError,
        musicRms,
        fallbackRms,
        peakVoices,
        independentClockSeconds: after - before,
        screenChanges: 80,
        cursorReadbacks: readbacks,
    };
}
