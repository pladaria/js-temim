# Saved state

The existing localStorage key remains `js-temim:save:v1`. Its JSON payload now uses version 2.
Exports contain the same compact representation on one line. Version-1 backups and local saves
remain readable; local saves migrate after the original levels load.

Each `puzzle:N` machine stores a patch against that level's original parts after connection binding:

- `changes` contains part IDs and only their modified `fields`.
- `removed` on a change lists deleted fields, when necessary.
- `order` appears only when part order or membership differs, preserving additions and removals.

Opening a level reconstructs its design from the original parts and the patch, then follows the
existing validation and connection-binding path. Runtime changes do not modify the cached originals.
Freeform machines retain their full part arrays and settings because they have no original level.
Exporting from the victory screen stores the simulation's initial design. Playback has stopped
there, but the displayed world still contains final positions and spawned effects; those runtime
parts must not overwrite the editable machine.

Progress and preferences keep their existing fields. Import validates the complete backup before
replacing localStorage and reloading the page; a failed write preserves the previous state.
