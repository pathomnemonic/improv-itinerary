# F11. Photos plugin (C7)

One file per item, extracted from `fleet-specs-batch-2.md` (which keeps the whole batch and its shared rules). Read the batch header for the rules that apply to every Fleet item.

**Owner ruling (Dec 21): no microphone work.** No voice notes, no new speech features, no microphone row in the permissions center.

**Interface.** `PhotoLibraryPort { pick(opts: { multiple: boolean }): Promise<PickedPhoto[]>; recent(opts: { sinceISO: string; limit: number }): Promise<PickedPhoto[]> }` where `PickedPhoto` is `{ id, takenAtISO?, lat?, lon?, getBlob(): Promise<Blob> }`.

**Build.** The system photo picker (limited access by default; no full library permission unless the traveler asks for it). `media-library.ts` already exists; extend it, do not duplicate it.

**Must not.** Read the whole library.

---

