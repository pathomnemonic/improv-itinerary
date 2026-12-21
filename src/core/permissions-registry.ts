// The one list of what the app can ask the phone for, in plain words: what it is for, what the
// app does without it, and what a tap on the row does in each state. Copy lives here, state and
// the system call live behind PermissionsPort.
import type { PermissionName, PermissionState } from '../services/capabilities';

export interface PermissionInfo {
  name: PermissionName;
  label: string;
  /** What it unlocks, one sentence. */
  why: string;
  /** What still works when it is off, one sentence. */
  without: string;
}

export const PERMISSIONS: readonly PermissionInfo[] = [
  { name: 'location', label: 'Location', why: 'Shows where you are on the day map and times your leave-by.', without: 'Everything still plans; the map just does not show you.' },
  { name: 'notifications', label: 'Notifications', why: 'Tells you when to leave and when a cutoff is near.', without: 'Reminders show inside the app only.' },
  { name: 'camera', label: 'Camera', why: 'Scans boarding passes and codes into your wallet.', without: 'Paste or type the details instead.' },
  { name: 'photos', label: 'Photos', why: 'Matches your pictures to the stops they were taken at.', without: 'Add photos to a stop by hand.' },
  { name: 'microphone', label: 'Microphone', why: 'Lets you speak a stop instead of typing it.', without: 'Type it instead.' },
  { name: 'contacts', label: 'Contacts', why: 'Picks travel companions from your address book.', without: 'Type a name and email.' },
  { name: 'motion', label: 'Motion', why: 'Makes passes shine as you tilt the phone and lets a shake undo.', without: 'Passes stay level; use the Undo button.' },
  { name: 'calendar', label: 'Calendar', why: 'Puts leave-by alarms on your calendar.', without: 'Alarms are skipped.' },
];

export interface PermissionAction {
  /** Button label, or null when there is nothing to do. */
  label: string | null;
  kind: 'request' | 'settings' | 'none';
  /** The state in words. */
  status: string;
}

export function permissionAction(state: PermissionState): PermissionAction {
  switch (state) {
    case 'granted': return { label: null, kind: 'none', status: 'On' };
    case 'limited': return { label: 'Change in Settings', kind: 'settings', status: 'Some access' };
    case 'denied': return { label: 'Turn on in Settings', kind: 'settings', status: 'Off' };
    case 'prompt': return { label: 'Allow', kind: 'request', status: 'Not asked yet' };
    case 'unavailable': return { label: null, kind: 'none', status: 'Not available here' };
  }
}
