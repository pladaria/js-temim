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
