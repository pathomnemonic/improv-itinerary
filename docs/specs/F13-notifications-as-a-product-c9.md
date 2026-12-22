# F13. Notifications as a product (C9)

One file per item, extracted from `fleet-specs-batch-2.md` (which keeps the whole batch and its shared rules). Read the batch header for the rules that apply to every Fleet item.

**Build.** Extend `notify-capacitor.ts` and `alert-dispatch.ts` (E1). Action ids: `alert-open-today` (exists), `alert-running-late`, `alert-skip`, `alert-navigate`. Each action calls back into the web layer with `{ route, actionId }`; the web layer (mine) decides the effect. Android channels per trip, iOS thread identifier per trip, interruption level time sensitive only for `leaveNow` alerts and critical never. Quiet hours: the web layer passes a window in the stop's own time zone; native only schedules.

**Proof.** Extend `tests/notify-capacitor.test.ts` and `tests/alert-dispatch.test.ts`; compile on Codemagic.

---

