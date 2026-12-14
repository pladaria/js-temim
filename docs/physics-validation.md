# Saved-level physics checks

Run saved designs without changing browser storage or the exported state:

```sh
node scripts/check-saved-levels.mjs /tmp/js-temim-state.json 1 35 300 /tmp/physics-results.json
```

Each level runs with direct rendering and with interpolated rendering. Both use the complete
original 55 ms simulation step. A missing design is an error. The checker stops immediately on a
failed simulation: exit code 18 for the original run, 2 for the interpolated run. The report
includes the input hash, elapsed simulation time, update counts and failed body states.

Completion flags in the exported save are ignored; the simulation must satisfy the actual goal. The
saved designs for levels 1–35 are also covered by a regression test that checks identical completion
ticks and physical state with and without intermediate rendering views.
