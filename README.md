# The Even More Incredible Machine

A native JavaScript port of the Windows 1.02 edition, using ES modules, Canvas 2D and the original
256-color graphics and puzzles.

Includes the 160 puzzles, native part mechanics, original interface and animations, MIDI music, PCM
effects, freeform editing and local saves. See
[validation and fidelity limits](docs/port-status.md).

## Improvements / Changes over the original Windows edition

- Experimental 60 Hz physics enabled by default; original physics is available under Speed.
- Enhanced MIDI playback with [SpessaSynth](https://github.com/spessasus/spessasynth_core) and the
  [GeneralUser GS instrument bank](https://github.com/mrbumpy409/GeneralUser-GS).
- xBRZ 4× graphics upscaling, enabled by default under Graphics.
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

## Controls

- Click past the opening and title screens to open the control panel.
- Click the control-panel preview to edit the machine.
- Click a bin part, then the machine area to place it. Drag placed parts to move them; hover to
  reveal the editing handles for resizing, flipping, removal and freeform locking.
- Select a belt or rope from the bin, then its endpoints. Ropes can pass through pulleys; click a
  connected shaft or rope end to reconnect it.
- Click the runner above the bin to start the machine; click again to stop. Right-click the machine
  area to return to the control panel.
- The floating gear contains language, graphics, sound and speed settings, plus About and the GitHub
  project link.
- Designs and preferences save to localStorage. Freeform machines can be imported/exported as `.TIM`
  files from the control panel.

## Localization

Choose a language in the gear menu; your choice is saved locally. On first use, the game matches
your browser's preferred languages, falling back to English.

Interface and puzzle translations are in [src/locales](src/locales/README.md).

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
- The gear is from Google's [Material Icons](https://github.com/google/material-design-icons), under
  the [Apache 2.0 license](src/assets/material-icons-LICENSE).

## License

The JavaScript port is licensed under [GPL-3.0-or-later](LICENSE). Original game assets belong to
their respective owners, are excluded from that license and are not included in the repository.
