// One narrator. Heads up cards, moment cards, toasts and in-page notes all speak as the same
// character: the traveler, a calm companion walking next to you. Its point of view, in rules a test
// can check:
//   - It says what and where, in plain words, in the present tense. The words carry the whole
//     message; the pose only carries tone.
//   - A changed plan is not a failure and never the traveler's fault. No blame, no alarm words
//     (error, failed, invalid, oops), no shouting, no exclamation marks except to celebrate a win.
//   - It offers the next small step when there is one, and says nothing when there is nothing to say.
// Poses are the mascot's: ready, walking, waiting, pivot, finished, cheer, tired.
import type { MascotPose } from '../ui/mascot';

export type VoiceKind = 'info' | 'heads-up' | 'change' | 'problem' | 'win' | 'waiting' | 'day-end' | 'late';

/** The one pose language: what kind of thing is being said decides how the traveler stands. */
export const VOICE_POSE: Record<VoiceKind, MascotPose> = {
  info: 'ready',
  'heads-up': 'pivot',
  change: 'pivot',
  problem: 'pivot',
  win: 'cheer',
  waiting: 'waiting',
  'day-end': 'finished',
  late: 'tired',
};

export function poseForVoice(kind: VoiceKind): MascotPose {
  return VOICE_POSE[kind];
}

export type VoiceIssue = 'alarm' | 'blame' | 'shout' | 'long';

const ALARM = /\b(error|errors|failed|failure|oops|invalid|illegal|fatal|critical|crashed|something went wrong)\b/i;
const BLAME = /\byou (forgot|failed|must have|should have|didn'?t|did not|never|broke|messed)\b/i;

/** What in this line breaks the voice. Empty means it sounds like the traveler. */
export function voiceLint(text: string, kind: VoiceKind = 'info'): VoiceIssue[] {
  const out: VoiceIssue[] = [];
  if (ALARM.test(text)) out.push('alarm');
  if (BLAME.test(text)) out.push('blame');
  if ((kind !== 'win' && /!/.test(text)) || /\b[A-Z]{5,}\b/.test(text.replace(/\b(?:[A-Z]{2,4}\d*)\b/g, ''))) out.push('shout');
  if (text.length > 220) out.push('long');
  return out;
}
