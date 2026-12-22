# F4. Missed check in, backend (opt in)

One file per item, extracted from `fleet-specs-batch-1.md` (which keeps the whole batch and its shared rules). Read the batch header for the rules that apply to every Fleet item.

**What.** A traveler picks one contact and a check in window. If they miss it, the contact gets one message with the last stop and today's plan.

**Backend.** A scheduled function that scans due check ins and sends through a free channel only: email via the existing provider's free tier or a web push to a contact who has the app. No SMS. The function sends nothing unless the traveler has turned the feature on and the contact has confirmed by link.

**Gate.** Needs the owner's sign off on the privacy copy before it ships. Build and test now; do not enable.

**Must not.** Send a location unless the traveler chose to include it. Fire on a stale device clock; use the server time.

---

