# F6. Native halves for the glance card and widgets (A3, D9, living glance)

One file per item, extracted from `fleet-specs-batch-1.md` (which keeps the whole batch and its shared rules). Read the batch header for the rules that apply to every Fleet item.

**What.** The web side draws one glance card (sun arc, leave by ring, route sparkline) to an image or SVG from a single function `renderGlance(state)`. Native supplies the surfaces: Android home and lock screen widget, iOS widget and Live Activity, watch complication, notification actions.

**Build.** Consume `renderGlance` output and `core/watch.ts` data (`docs/watch-companion.md`). Refresh through the existing WorkManager worker on Android and the iOS timeline provider. Same card on every surface; do not restyle it natively.

**Must not.** Poll location. Show a ticket number or any booking reference on a lock screen widget.

**Release gate.** Compiled on Codemagic; device check on both platforms.

---

