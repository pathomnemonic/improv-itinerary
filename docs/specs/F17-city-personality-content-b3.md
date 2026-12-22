# F17. City personality content (B3)

One file per item, extracted from `fleet-specs-batch-2.md` (which keeps the whole batch and its shared rules). Read the batch header for the rules that apply to every Fleet item.

**Build.** Data work, no new model field: for each city already in `src/data/` add a skyline or landmark mark as a single hand drawn SVG path (viewBox 0 0 120 40, stroke only), a two color accent pair that passes contrast on all five palettes, and one texture token name from a fixed list I supply (`tile`, `waves`, `grid`, `brick`, `dunes`, `none`). Put them in a new file `src/data/city-marks.ts` keyed by the existing gazetteer city key. I review each mark in the rendered app before it lands.

---

