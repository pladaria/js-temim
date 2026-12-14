# MIDI SoundFont

The game loads `src/assets/audio/GeneralUser-GS-optimized.sf2`, derived from GeneralUser GS 2.0.3 by
S. Christian Collins. The complete `GeneralUser-GS.sf2` stays in the repository unmodified. Both
banks use the original `GeneralUser-GS-LICENSE.txt`; provenance is in `GeneralUser-GS-NOTICE.txt`
beside the banks.

| Bank      |      Bytes | Presets | Samples |
| --------- | ---------: | ------: | ------: |
| Original  | 32,319,396 |     287 |     920 |
| Optimized |  9,522,740 |      40 |     255 |

The subset is 70.5% smaller. Analysis follows the same event order and GM reset as the game across
all 21 MIDI files. It retains 38 melodic instruments and two drum kits, including startup notes and
fallback presets. Only unused presets and sample zones are removed. Shared instruments retain the
union of keys required by every referencing preset, and all velocity layers remain for each played
key. No sample resampling, lossy compression or shortening of tails is applied.

After serialization and reload, the generator verifies identical PCM, stereo links, loop points,
tuning, generators and modulators for 110,617 played-key/velocity combinations. The adjacent
`GeneralUser-GS-optimized.sf2.json` records source/output hashes, the MIDI file hashes, retained
presets and validation results. Audio tests check those hashes and render both banks through the
game's MIDI engine; browser checks exercise the active optimized bank.

## Regenerate

Run from the repository root with the original MIDI files in `win31/`:

```sh
node scripts/subset-soundfont.mjs \
    src/assets/audio/GeneralUser-GS.sf2 \
    src/assets/audio/GeneralUser-GS-optimized.sf2 notes
```

This writes the optimized SF2 and its JSON report only after validation succeeds. It never writes
the source bank. Regenerate after changing the soundtrack or source SoundFont; the tests detect
outdated input/output hashes. The analyzer rejects unsupported controllers and SysEx rather than
silently dropping required samples.

## Additional effects

Basketball impacts, conveyor machinery and the trampoline spring use CC BY 4.0 recordings, baseball
impacts use a CC BY 3.0 recording, and tennis, bowling, metal ball, bucket, crank, clown, balloon
and boxing glove effects use CC0 recordings. Credits and processing details are in the README and
the adjacent NOTICE files. The files in `src/assets/audio/` use mono Ogg Opus: impact recordings at
96 kbit/s VBR and conveyor at 64 kbit/s VBR. The complete conveyor recording loops while at least
one conveyor is running. Impact recordings have their peaks normalized to approximately -1 dBFS. The
tennis and baseball recordings also have their leading silence removed. The bucket recording
contains only its first impact and reverberation; its following three impacts are excluded. Bucket
collisions and newly captured falling objects trigger this effect. The bowling recording is trimmed
to 1.2 seconds, with a linear fade out over its final 300 ms, and replaces the original bowling
collision thud. Playback volume follows collision strength, with weak and rolling contacts kept
silent. The jack-in-the-box crank uses a normalized 2.9-second loop, slightly longer than its normal
2.64-second winding phase. It sounds only while winding. When the clown begins to emerge, a single
clip plays the added laugh and spring sounds at the same instant, replacing this object's original
spring cue. Each source has its leading silence removed before mixing; the mix retains both tails
and is normalized to approximately -1 dBFS. Other objects using the original spring cue keep their
original sound. A normalized balloon pop replaces the original balloon effect at the first animation
frame; it plays once with its full tail. Metal ball (cannonball) impacts use a normalized recording
with its leading silence removed, sharing the basketball impact threshold and volume curve for
static and moving contacts. The trampoline uses the first 5 seconds of its replacement spring
recording, with a linear fade out from 4 to 5 seconds. The cue still starts at animation frame 3,
when the upward impulse is released. Playback runs at 2x speed with its pitch raised, so the sound
lasts 2.5 seconds and fades during its final 0.5 seconds. The boxing glove plays a normalized punch
recording once when its extension begins, at the original spring cue time.

Encoded assets load with the game. Web Audio decodes each one once and caches its AudioBuffer;
playback, looping and mixing operate on decoded PCM without streaming or repeated decoding. Queued
playback is cancelled when a machine stops, effects are disabled or a loop is paused. Ogg Opus
requires a compatible browser; Safari support begins with
[18.4 on the corresponding updated Apple platforms](https://webkit.org/blog/16574/webkit-features-in-safari-18-4/).
