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

- Smooth animations with the original physics.
- Enhanced MIDI playback with [SpessaSynth](https://github.com/spessasus/spessasynth_core) and the
  [GeneralUser GS instrument bank](https://github.com/mrbumpy409/GeneralUser-GS).
- Allow multiple simultaneous sound effects
- Additional sound effects and replacement of some original effects with higher-quality samples
- xBRZ 4× graphics upscaling
- Antialiased rope rendering
- High-resolution font rendering
- Game text translated into multiple languages.
- Puzzle list scrolling with the mouse wheel or one finger, and double-click to open unlocked
- Drag and drop pieces or move either end of a rope or belt with a mouse or touchscreen.
- Highlight available rope and belt connection points.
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
  the MIDI instruments under its [own license](src/assets/audio/GeneralUser-GS-LICENSE.txt).
- [xBRZ](https://sourceforge.net/projects/xbrz/), by Zenju, with the
  [JavaScript adaptation by Jimbly](https://github.com/Jimbly/xbrz-js), supplies the 4× scaler under
  [GPL 3.0](src/vendor/xbrz-LICENSE.txt); see the [adaptation notes](src/vendor/xbrz-NOTICE.txt).

### Additional audio assets

- [Basketball bounce](https://freesound.org/people/andre.nascimento/sounds/51462/) by
  [andre.nascimento](https://freesound.org/people/andre.nascimento/), under
  [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/). Volume normalized.
- [Baseball impact](https://freesound.org/people/SocializedArtist45/sounds/266594/) by
  [SocializedArtist45](https://freesound.org/people/SocializedArtist45/), under
  [CC BY 3.0](https://creativecommons.org/licenses/by/3.0/). Leading silence removed and volume
  normalized.
- [Bowling ball](https://freesound.org/people/driftworks/sounds/128969/) by
  [driftworks](https://freesound.org/people/driftworks/), under
  [CC0 1.0](https://creativecommons.org/publicdomain/zero/1.0/). Trimmed to 1.2 s, with a 300 ms
  fade out.
- [Tennis ball impact](https://freesound.org/people/rvdw2004/sounds/709678/) by
  [rvdw2004](https://freesound.org/people/rvdw2004/), under
  [CC0 1.0](https://creativecommons.org/publicdomain/zero/1.0/). Leading silence removed and volume
  normalized.
- [Metal bucket impact](https://freesound.org/people/martian/sounds/528494/) by
  [martian](https://freesound.org/people/martian/), under
  [CC0 1.0](https://creativecommons.org/publicdomain/zero/1.0/). First impact extracted and volume
  normalized.
- [Jack-in-the-box crank](https://freesound.org/people/KVV_Audio/sounds/730336/) by
  [KVV_Audio](https://freesound.org/people/KVV_Audio/), under
  [CC0 1.0](https://creativecommons.org/publicdomain/zero/1.0/). Trimmed to 2.9 s and volume
  normalized.
- [Clown Laugh 03](https://freesound.org/people/alexisrivera3d/sounds/808419/) by
  [alexisrivera3d](https://freesound.org/people/alexisrivera3d/) and
  [cartoon-sound-single-boing](https://freesound.org/people/sdroliasnick/sounds/731262/) by
  [sdroliasnick](https://freesound.org/people/sdroliasnick/), both under
  [CC0 1.0](https://creativecommons.org/publicdomain/zero/1.0/). Leading silence removed and mixed
  to play together when the clown emerges.
- [Balloon pop](https://freesound.org/people/lematt/sounds/54874/) by
  [lematt](https://freesound.org/people/lematt/), under
  [CC0 1.0](https://creativecommons.org/publicdomain/zero/1.0/). Leading silence removed and volume
  normalized.
- [Metal ball impact](https://freesound.org/people/mtheodp/sounds/363833/) by
  [mtheodp](https://freesound.org/people/mtheodp/), under
  [CC0 1.0](https://creativecommons.org/publicdomain/zero/1.0/). Leading silence removed and volume
  normalized.
- [Trampoline spring](https://freesound.org/people/sandyrb/sounds/90955/) by
  [sandyrb](https://freesound.org/people/sandyrb/), under
  [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/). Trimmed to 5 s, with a fade out over
  the final second; played at 2× speed.
- [Boxing glove punch](https://freesound.org/people/Sadiquecat/sounds/886288/) by
  [Sadiquecat](https://freesound.org/people/Sadiquecat/), under
  [CC0 1.0](https://creativecommons.org/publicdomain/zero/1.0/). Volume normalized.
- [Electric motor](https://freesound.org/people/Nox_Sound/sounds/529216/) by
  [Nox_Sound](https://freesound.org/people/Nox_Sound/), under
  [CC0 1.0](https://creativecommons.org/publicdomain/zero/1.0/).
- [Fridge fan and engine](https://freesound.org/people/bolkmar/sounds/473746/) by
  [bolkmar](https://freesound.org/people/bolkmar/), under
  [CC0 1.0](https://creativecommons.org/publicdomain/zero/1.0/). Edited into a loop for the
  generator.
- [Conveyor belt](https://freesound.org/people/freemaster2/sounds/172350/) by
  [freemaster2](https://freesound.org/people/freemaster2/), under
  [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/).

### Other assets

- The gear and state-transfer icons are from Google's
  [Material Icons and Symbols](https://github.com/google/material-design-icons), under the
  [Apache 2.0 license](src/assets/material-icons-LICENSE).

## License

The JavaScript port is licensed under [GPL-3.0-or-later](LICENSE). Original game assets belong to
their respective owners, are excluded from that license and are not included in the repository.

Additional audio assets retain their credited licenses.
