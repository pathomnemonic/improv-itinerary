# F18. Trip book pages and the printable zine (B8, keepsake)

One file per item, extracted from `fleet-specs-batch-2.md` (which keeps the whole batch and its shared rules). Read the batch header for the rules that apply to every Fleet item.

**Build.** Extend `core/trip-book.ts` with `pageForDay(dayId)` returning the structure for one day page (route points, up to 4 chosen photos, weather line, the traveler's one line), and a zine layout function that places 8 pages on one letter or A4 sheet with fold lines for a single fold and cut booklet. Print CSS under `@media print` on the existing route `/trip/:id/book`. I supply the look (cover from the trip identity, page furniture). Tests: page count, ordering, empty day, missing photos.

---

