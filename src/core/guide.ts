// Guide notes: the trip's practical knowledge that is not a plan item
// (how money works, getting connected, health and insurance, stay life,
// getting around, arrival obligations, people). Pure helpers: the
// sections and their words, record validation, and display order.

import type { GuideNote, GuideSection } from './types';

export const GUIDE_SECTIONS: readonly GuideSection[] = [
  'emergency',
  'safety',
  'health',
  'money',
  'connectivity',
  'getting-around',
  'arrival',
  'customs',
  'practical',
  'stay',
  'people',
  'other',
];

export const GUIDE_SECTION_LABELS: Record<GuideSection, string> = {
  emergency: 'Emergency numbers',
  safety: 'Safety and scams',
  customs: 'Customs and etiquette',
  practical: 'Practical basics',
  money: 'Money and payments',
  connectivity: 'SIM and data',
  health: 'Health and insurance',
  'getting-around': 'Getting around',
  stay: 'Stay life',
  arrival: 'Arrival and paperwork',
  people: 'People',
  other: 'Other notes',
};

export const GUIDE_SECTION_HINTS: Record<GuideSection, string> = {
  emergency: 'Police, ambulance and fire numbers, and who to call first, per country.',
  safety: 'Common crimes, scams, areas and times to take care, per place.',
  customs: 'Etiquette, dress, tipping, local laws that surprise visitors.',
  practical: 'Plugs and voltage, tap water, opening hours, public holidays.',
  money: 'Which cards to use, ATM and cash notes per country.',
  connectivity: 'SIM or eSIM choice, data notes.',
  health: 'Health notes and your insurance details.',
  'getting-around': 'Local transport and airport or station transfers: route, cost, time.',
  stay: 'Area notes and each place\'s usual weekly events to confirm on arrival.',
  arrival: 'Arrival cards, registrations and reporting duties.',
  people: 'Who you are meeting, and who has your itinerary.',
  other: 'Anything else worth keeping with the trip.',
};

export function isGuideSection(value: unknown): value is GuideSection {
  return typeof value === 'string' && (GUIDE_SECTIONS as readonly string[]).includes(value);
}

const KEYS = ['id', 'tripId', 'section', 'title', 'body', 'place', 'source', 'sortOrder', 'createdBy', 'createdAtISO'];

export function guideNoteFromRecord(value: unknown): GuideNote | null {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) return null;
  const r = value as Record<string, unknown>;
  for (const k of Object.keys(r)) if (!KEYS.includes(k)) return null;
  if (typeof r.id !== 'string' || !r.id) return null;
  if (typeof r.tripId !== 'string' || !r.tripId) return null;
  if (!isGuideSection(r.section)) return null;
  if (typeof r.title !== 'string' || !r.title.trim()) return null;
  if (typeof r.body !== 'string') return null;
  if (typeof r.place !== 'string') return null;
  if (r.source !== undefined && r.source !== 'ai') return null;
  if (typeof r.sortOrder !== 'number' || !Number.isFinite(r.sortOrder)) return null;
  if (typeof r.createdBy !== 'string' || typeof r.createdAtISO !== 'string') return null;
  return r as unknown as GuideNote;
}

export function sortGuideNotes(notes: readonly GuideNote[]): GuideNote[] {
  return notes
    .slice()
    .sort(
      (a, b) =>
        GUIDE_SECTIONS.indexOf(a.section) - GUIDE_SECTIONS.indexOf(b.section) ||
        a.sortOrder - b.sortOrder ||
        a.id.localeCompare(b.id),
    );
}

export interface GuideGroup {
  section: GuideSection;
  label: string;
  hint: string;
  notes: GuideNote[];
}

// Every section appears, empty or not, so the traveler sees what has
// no home yet and can add to it.
export function groupGuideNotes(notes: readonly GuideNote[]): GuideGroup[] {
  const sorted = sortGuideNotes(notes);
  return GUIDE_SECTIONS.map((section) => ({
    section,
    label: GUIDE_SECTION_LABELS[section],
    hint: GUIDE_SECTION_HINTS[section],
    notes: sorted.filter((n) => n.section === section),
  }));
}
