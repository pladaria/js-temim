# The Even More Incredible Machine

A native JavaScript port of the Windows 1.02 edition, using ES modules and Canvas 2D with the
original 256-color graphics and puzzles.

The port is in progress. Original scenes, all 160 puzzle layouts, machine editing and local saves
are available. Collision response, part behaviors, puzzle completion, audio and opening animation
are still incomplete. See [port status](docs/port-status.md).

## Run

Keep the original files in `win31/`, then run:

```sh
npm start
```

Open <http://localhost:8000/>. Node.js 20 or later is required; no build step is needed.

## Controls

- Click a bin part, then click the machine area to place it; drag placed parts to move them.
- `H` / `V`: flip; `+` / `-`: resize; `Delete`: return to bin; `Ctrl+Z`: undo.
- `Space`: run/stop; `P`: pause; `Escape`: back.
- `Ctrl+S`: export a `.TIM` machine; `Ctrl+O`: import one. Designs also save to localStorage.

## References

- The supplied Windows executable, patch and game resources are the primary reference.
- [Ghidra](https://ghidra-sre.org/) provides disassembly and pseudocode.
- [OpenTIM](https://github.com/mrfixit2001/OpenTIM) helped identify part names and data layouts,
  checked against this edition's executable. No emulator or WebAssembly runtime is used.

Original game assets belong to their respective owners and are not included in the repository.
