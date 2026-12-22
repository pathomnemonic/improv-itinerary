# F10. Camera and scanning plugins (C5)

One file per item, extracted from `fleet-specs-batch-2.md` (which keeps the whole batch and its shared rules). Read the batch header for the rules that apply to every Fleet item.

**Interface.** `ScannerPort { scanDocument(): Promise<{ image: Blob; corners?: number[] } | null>; scanCode(): Promise<{ format: string; text: string } | null> }` and `LiveTextPort { readFrame(image: Blob): Promise<{ text: string; boxes: {text: string; x: number; y: number; w: number; h: number}[] }> }`.

**Build.** ML Kit document scanner and text recognition on Android, VisionKit and Vision on iOS, a file input plus the existing web copy-text path on web. Everything on device. The sign translate view (mine) calls `readFrame` and the phrase packs; no network.

**Must not.** Send an image anywhere. Keep a frame after the call returns.

---

