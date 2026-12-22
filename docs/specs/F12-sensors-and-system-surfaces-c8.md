# F12. Sensors and system surfaces (C8)

One file per item, extracted from `fleet-specs-batch-2.md` (which keeps the whole batch and its shared rules). Read the batch header for the rules that apply to every Fleet item.

**Interfaces.**
- `MotionPort { orientation(cb): () => void; stepsToday(): Promise<number | null>; faceDown(cb): () => void }`. Includes the iOS motion permission request through the permissions port (this unblocks the tilt sheen on iPhones).
- `WalletPassPort { add(pkpassOrJwt: Blob | string): Promise<boolean> }` for Apple Wallet and Google Wallet. Passes come from `core/wallet.ts` data; the pass carries no more than the booking title, time and the code the traveler already holds.
- `QuickActionPort { register(actions: {id: string; title: string}[]): void; onAction(cb: (id: string) => void): () => void }` for Android quick settings tile, iOS home screen quick actions, and Siri and Assistant shortcuts ("What's next?", "Where's my hotel?"). The web side answers from `core/watch.ts`.
- `NfcPort { shareText(text: string): Promise<boolean>; readText(): Promise<string | null> }` for the tap to share path (same payload as the existing nearby share).

**Release gates.** Each of these needs a real phone. Build against fakes first.

---

