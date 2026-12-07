# 0002: Ask my AI, without leaving the app (decided Dec 7, 2026)

Decided jointly by Orion and the build session.

## Shape

1. **On device model where the phone has one.** Replanning (short suggestions, day reshuffles) goes through the existing Tier 2 seam (`services/parse.ts`, `ondevice-ai.ts`). Free, private, offline. The native bridges (Apple Foundation Models, Gemini Nano through ML Kit GenAI) are Orion's; the web layer owns the interface and a fake for tests.
2. **A smooth handoff, not an embedded window.** The traveler's own AI opens in the system browser or an in-app browser tab (never injected into, never scraped), with the prompt prefilled by link where the provider supports it. On return, the app notices the JSON answer on the clipboard (`core/clipboard-sniff.ts`) and offers "Review this?". Nothing is applied directly.
3. **The current copy and paste handoff stays** as the last resort.

## Why not an in app window to ChatGPT or Claude

Reading the answer back means scraping the provider's page: brittle and likely against their terms. Google blocks sign in inside embedded webviews. The app would hold the traveler's live AI session. Store review treats a wrapper around third party sites as a risk. These are readings of the rules, to confirm before any such window is considered.

## Rules that do not change

Nothing a model returns is applied directly: it is grounded and lands in the review queue. Bookings never move. No model weights ship in the app.

## Build list (web layer)

- A replanning request type on the Tier 2 interface, with a fake implementation and tests.
- The prefilled handoff link builder per provider (verify each provider's query parameter before shipping one).
- Return detection: a clipboard answer in the documented JSON format opens the review queue.
