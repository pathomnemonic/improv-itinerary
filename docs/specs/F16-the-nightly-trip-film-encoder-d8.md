# F16. The nightly trip film encoder (D8)

One file per item, extracted from `fleet-specs-batch-2.md` (which keeps the whole batch and its shared rules). Read the batch header for the rules that apply to every Fleet item.

**Build.** `FilmEncoderPort { encode(frames: Blob[], opts: { fps: number; audio?: Blob }): Promise<Blob> }`. Web: MediaRecorder on a canvas stream. Native: MediaCodec and AVAssetWriter if the web path is too slow on a mid range phone; decide on a measurement and record it. The frames come from a web renderer (mine). Output under 20 MB for a ten second film, H.264, 1080 by 1920.

**Must not.** Upload the film. Run while the phone is below 20 percent battery or off charger unless the traveler taps Make now.

---

