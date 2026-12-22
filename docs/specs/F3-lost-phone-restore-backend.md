# F3. Lost phone restore, backend

One file per item, extracted from `fleet-specs-batch-1.md` (which keeps the whole batch and its shared rules). Read the batch header for the rules that apply to every Fleet item.

**What.** A traveler prints one recovery card (a code). On a borrowed phone they enter the code and get their trips and tickets back, decrypted only on the device.

**Backend.** One table `daybench.recovery_blobs` (id, owner, ciphertext, created) and two edge functions: `recovery-put` (signed in, stores one encrypted blob per user, replaces the old one) and `recovery-get` (by blob id plus a proof derived from the code; rate limited; returns ciphertext only). The key is derived from the code on device and never sent. Free tier only: one small row per user, no file storage service. Migration is a SQL file Orion applies; it is not applied until he says so.

**Client (mine).** The flow and the card. Fleet supplies the functions and the migration, with tests against a local Supabase if available or a fake.

**Must not.** Store plaintext. Return anything for a wrong proof except a uniform failure. Allow unlimited guesses.

---

