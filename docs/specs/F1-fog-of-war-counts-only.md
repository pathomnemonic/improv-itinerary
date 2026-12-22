# F1. Fog of war (counts only)

One file per item, extracted from `fleet-specs-batch-1.md` (which keeps the whole batch and its shared rules). Read the batch header for the rules that apply to every Fleet item.

**What.** A map layer and a Trip tab line that show how much of a place the traveler has been to, as counts: "6 places in this city", "2 neighbourhoods". Never a percentage, a level, a streak or a bar. The map is lightly misted where nothing has been visited and clears where something has.

**Where.** New `src/core/fog.ts` (pure: stops and arrival events in, `{ places, areas }` per city out), new `src/ui/fog-layer.ts` (a MapLibre layer that draws the mist as a soft overlay; one function `mountFog(map, counts)`), one mount in the day map file, one line on the Trip tab. Visited is derived from what already exists: items marked done and arrival check-ins. No new stored field and no location history by default.

**Battery.** The default build adds no continuous location use. Any optional breadcrumb is a separate setting, off by default, sampled at most once every 5 minutes while moving and never while still, stopped by low battery. The design target is about 4 percent a day; the ceiling is 5 percent, proven on a real phone before ship (release gate).

**Must not.** Show a percentage or a rank. Upload visited places. Run in the background without the setting on.

**Proof.** Unit tests for `fog.ts` including empty, one city, many cities, a repeat visit counted once. Route smoke clean at phone, tablet, desktop. A baseline refresh for the Trip tab and day map if they change. Release gates: build 18 device check and the battery measurement.

---

