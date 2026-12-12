# The Even More! Incredible Machine

<table>
    <tr>
        <td><img src="docs/puzzle-13-description.png" alt="Puzzle description"></td>
        <td><img src="docs/puzzle-13.png" alt="Gameplay"></td>
    </tr>
</table>

A native JavaScript port of the Windows 1.02 edition, using ES modules, Canvas 2D and the original
256-color graphics and puzzles.

👉 Try it at <https://pladaria.github.io/js-temim/>

Includes the 160 puzzles, native part mechanics, original interface and animations, MIDI music, PCM
effects, freeform editing and local saves. See
[validation and fidelity limits](docs/port-status.md).

## Improvements or changes over the original Windows edition

- 60 Hz physics (instead of 18 Hz).
- Enhanced MIDI playback with [SpessaSynth](https://github.com/spessasus/spessasynth_core) and the
  [GeneralUser GS instrument bank](https://github.com/mrbumpy409/GeneralUser-GS).
- xBRZ 4× graphics upscaling
- Antialiased rope rendering
- High-resolution font rendering
- Game text translated into multiple languages.
- Puzzle list scrolling with the mouse wheel or one finger, and double-click to open unlocked
- Automatic local saves for progress, designs and preferences.
- Copy-protection check removed.

## Run

Keep the original files in `win31/`, then run:

```sh
npm install
npm start
```

Open <http://localhost:8000/>. Requires Node.js 20.10 or later; no build step is needed.

## Publish

With the original files in `win31/`, run:

```sh
npm run publish
```

This publishes the game and required assets to the `gh-pages` branch. In GitHub, set **Settings →
Pages → Deploy from a branch → gh-pages → / (root)** once. The game will be available at
<https://pladaria.github.io/js-temim/>. Publishing requires Git push access to `origin`.

## References and acknowledgments

- The supplied Windows 1.02 executable and resources are the primary reference, including the
  [interface layout](docs/interface-reference.md).
- [Ghidra](https://ghidra-sre.org/) provides disassembly and pseudocode.
- [OpenTIM](https://github.com/mrfixit2001/OpenTIM) helped identify part names and data layouts,
  checked against this edition's executable. Integer geometry code adapts its GPL-licensed
  reconstruction; the interface is based on the Windows executable's routines and resources.
- [Microsoft's GDI documentation](https://learn.microsoft.com/en-us/windows/win32/gdi/lines) and
  [Wine's GDI driver](https://github.com/wine-mirror/wine/blob/master/dlls/win32u/dibdrv/objects.c)
  were consulted for line coverage rules. Wine is not a runtime dependency.
- [SpessaSynth](https://github.com/spessasus/spessasynth_core) provides the JavaScript SoundFont
  synthesizer under [Apache 2.0](src/vendor/spessasynth-LICENSE.txt).
- [GeneralUser GS](https://github.com/mrbumpy409/GeneralUser-GS), by S. Christian Collins, supplies
  the MIDI instruments under its [own license](src/assets/audio/GeneralUser-GS-LICENSE.txt). The
  port retains the original MIDI events and PCM effects; instruments vary with the synthesizer, as
  they did with the Windows MIDI device.
- [xBRZ](https://sourceforge.net/projects/xbrz/), by Zenju, with the
  [JavaScript adaptation by Jimbly](https://github.com/Jimbly/xbrz-js), supplies the 4× scaler under
  [GPL 3.0](src/vendor/xbrz-LICENSE.txt); see the [adaptation notes](src/vendor/xbrz-NOTICE.txt).
- The gear and state-transfer icons are from Google's
  [Material Icons and Symbols](https://github.com/google/material-design-icons), under the
  [Apache 2.0 license](src/assets/material-icons-LICENSE).

## License

The JavaScript port is licensed under [GPL-3.0-or-later](LICENSE). Original game assets belong to
their respective owners, are excluded from that license and are not included in the repository.
