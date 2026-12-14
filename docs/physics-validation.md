# Saved-level physics checks

Run saved designs without changing browser storage or the exported state:

```sh
node scripts/check-saved-levels.mjs /tmp/js-temim-state.json 1 35 300 /tmp/physics-results.json
```

Each level runs in original mode before enhanced mode. A missing design is an error. The checker
stops immediately on a failed simulation: exit code 18 for original mode, 60 for enhanced mode. The
report includes the input hash, elapsed simulation time, update counts and failed body states.
Completion flags in the exported save are ignored; the simulation must satisfy the actual goal.

The current saved designs complete levels 1–35 in original mode. The verified enhanced sequence
currently reaches level 6, whose basketball misses the intended trampoline chain. The joined
floor/ramp transition in level 5 has a regression test covering both modes.

Experimental gravity and position corrections allowed levels 1–34 to complete in enhanced mode, but
changed previously verified trajectories in other layouts and the demonstrations. Those corrections
were discarded. Level 35 also remained divergent: the bowling ball takes a different route through
the inclined surfaces. Enhanced-mode equivalence is still incomplete.
