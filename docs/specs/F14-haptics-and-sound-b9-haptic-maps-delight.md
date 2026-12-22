# F14. Haptics and sound (B9, haptic maps, delight pieces)

One file per item, extracted from `fleet-specs-batch-2.md` (which keeps the whole batch and its shared rules). Read the batch header for the rules that apply to every Fleet item.

**Build.** Add to the haptic language (`core/haptic-language.ts`, mine to define the patterns): `turnLeft`, `turnRight`, `arrived`, `stampLand`, `tearPass`. Native plays them with the Core Haptics engine (iOS) and `VibrationEffect` waveforms (Android) behind the existing `playHaptic`. Sound: `SoundPort { play(name: 'leaveNow' | 'arrived'): void }`, off by default, bundled short files under 40 KB each, honours the silent switch and the Quiet mode setting passed from the web layer. I will supply the patterns and the two sound files or the brief for them.

---

