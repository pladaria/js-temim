// Additional effects are separate from the original executable's numeric resource IDs.
export const ExtraEffect = Object.freeze({
    BASKETBALL_BOUNCE: 'basketball-bounce',
    BASEBALL_IMPACT: 'baseball-impact',
    BOWLING_BALL_IMPACT: 'bowling-ball-impact',
    TENNIS_BALL_BOUNCE: 'tennis-ball-bounce',
    BUCKET_IMPACT: 'bucket-impact',
    CONVEYOR_LOOP: 'conveyor-loop',
    ELECTRIC_MOTOR_LOOP: 'electric-motor-loop',
    GENERATOR_LOOP: 'generator-loop',
    JACK_CRANK: 'jack-in-the-box-crank',
    JACK_POP: 'jack-in-the-box-pop',
    BALLOON_POP: 'balloon-pop',
    METAL_BALL_IMPACT: 'metal-ball-impact',
    TRAMPOLINE_SPRING: 'trampoline-spring',
    BOXING_GLOVE_PUNCH: 'boxing-glove-punch',
});

export const EXTRA_EFFECT_FILES = Object.freeze({
    [ExtraEffect.BOXING_GLOVE_PUNCH]: new URL(
        '../assets/audio/boxing-glove-punch.opus',
        import.meta.url,
    ),
    [ExtraEffect.TRAMPOLINE_SPRING]: new URL(
        '../assets/audio/trampoline-spring.opus',
        import.meta.url,
    ),
    [ExtraEffect.METAL_BALL_IMPACT]: new URL(
        '../assets/audio/metal-ball-impact.opus',
        import.meta.url,
    ),
    [ExtraEffect.BALLOON_POP]: new URL('../assets/audio/balloon-pop.opus', import.meta.url),
    [ExtraEffect.BASKETBALL_BOUNCE]: new URL(
        '../assets/audio/basketball-bounce.opus',
        import.meta.url,
    ),
    [ExtraEffect.TENNIS_BALL_BOUNCE]: new URL(
        '../assets/audio/tennis-ball-bounce.opus',
        import.meta.url,
    ),
    [ExtraEffect.BOWLING_BALL_IMPACT]: new URL(
        '../assets/audio/bowling-ball-impact.opus',
        import.meta.url,
    ),
    [ExtraEffect.BASEBALL_IMPACT]: new URL('../assets/audio/baseball-impact.opus', import.meta.url),
    [ExtraEffect.BUCKET_IMPACT]: new URL('../assets/audio/bucket-impact.opus', import.meta.url),
    [ExtraEffect.CONVEYOR_LOOP]: new URL('../assets/audio/conveyor.opus', import.meta.url),
    [ExtraEffect.ELECTRIC_MOTOR_LOOP]: new URL(
        '../assets/audio/electric-motor.opus',
        import.meta.url,
    ),
    [ExtraEffect.GENERATOR_LOOP]: new URL('../assets/audio/generator.opus', import.meta.url),
    [ExtraEffect.JACK_POP]: new URL('../assets/audio/jack-in-the-box-pop.opus', import.meta.url),
    [ExtraEffect.JACK_CRANK]: new URL(
        '../assets/audio/jack-in-the-box-crank.opus',
        import.meta.url,
    ),
});
