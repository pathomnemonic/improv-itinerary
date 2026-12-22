# F7. Device test farm and performance budget

One file per item, extracted from `fleet-specs-batch-1.md` (which keeps the whole batch and its shared rules). Read the batch header for the rules that apply to every Fleet item.

**What.** CI runs the route smoke, gesture smoke and visual baselines on a real mobile browser profile where possible, and fails when cold start, interaction time or battery regress against stored budgets.

**Build.** Add timing capture to `tools/route-smoke.mjs` (cold start under 1 second on the seeded app at a throttled CPU, each route interactive under 100 ms after load on the same throttle) with a committed budget file `tests/perf-budget.json`; fail on a regression above 20 percent. Battery stays a real phone measurement (release gate).

---

