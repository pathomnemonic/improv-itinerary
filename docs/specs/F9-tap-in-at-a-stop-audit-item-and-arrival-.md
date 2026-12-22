# F9. Tap in at a stop (audit item) and Arrival moment (C6 native half)

One file per item, extracted from `fleet-specs-batch-2.md` (which keeps the whole batch and its shared rules). Read the batch header for the rules that apply to every Fleet item.

**Interface.** `ArrivalPort { watch(stops: {id: string; lat: number; lon: number; radiusM: number}[], onArrive: (id: string) => void): () => void }`. Native supplies OS geofences (Android geofencing client, iOS region monitoring), not a location polling loop. At most 20 regions active, nearest first, re-armed on app foreground and on stop changes.

**Behaviour.** Entering a region calls `onArrive` once per stop per day. The web side (mine) turns that into the stamp, the Today moment and auto complete. Tap in is the manual path: the same callback from a button.

**Battery.** Geofences only, no continuous GPS. Part of the 4 percent a day budget; measured on a real phone (release gate).

**Must not.** Upload a location. Register regions for stops the traveler has marked done or dropped. Request background location until the permissions center asks in context.

---

