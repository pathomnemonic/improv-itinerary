// Essentials safety view: emergency numbers with tap to call, safety
// and scam notes, and health notes for each country the trip visits,
// from the bundled essentials content (fully offline). Framework free.
// All text is written with textContent, never innerHTML, following the
// survival view idiom. Phone numbers render as tel: links so a tap on
// the device dials.

import type { EssentialsSection } from '../data/essentials-content';
import { embassiesForCountry } from '../data/embassies';

export const ESSENTIALS_SAFETY_STRINGS = {
  heading: 'Emergency and safety',
  emergencyHeading: 'Emergency numbers',
  embassiesHeading: 'U.S. embassy and consulates',
  safetyHeading: 'Safety and scams',
  healthHeading: 'Health',
  cityNotesHeading: (city: string) => 'In ' + city,
  empty: 'No emergency or safety information for this trip yet.',
  // One standing line for the whole screen, not per country:
  // emergency calls can be carried by any available mobile network,
  // so a traveler with no signal on their own carrier should still
  // try the call.
  noSignalLine:
    'Emergency calls can be carried by any available mobile network, so call the emergency number even when your own carrier shows no signal.',
  // Shown on an embassy section only when at least one of its
  // entries carries a checked phone (see src/data/embassies.ts).
  // The line speaks only for the phones that were actually
  // checked: every listed phone checked on one date takes the
  // first form, checks spread over several dates name them all,
  // and a section where some listed phones were never checked
  // says so plainly instead of borrowing a checked date.
  embassyPhonesChecked: (dateLabel: string) =>
    'Phones checked ' + dateLabel + " against the missions' main switchboards.",
  embassyPhonesCheckedOnDates: (dateLabels: string) =>
    'Phones checked ' + dateLabels + " against the missions' main switchboards.",
  embassyPhonesSomeUnchecked: (dateLabels: string) =>
    'Some of these phones were checked ' +
    dateLabels +
    " against the missions' main switchboards; the others have not been checked.",
};

const MONTH_LABELS = [
  'Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun',
  'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec',
];

/** "2026-11-29" to "Nov 29, 2026"; an unparseable date stays as is. */
function checkedDateLabel(iso: string): string {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(iso);
  if (!match) return iso;
  const month = MONTH_LABELS[Number(match[2]) - 1];
  if (!month) return iso;
  const day = Number(match[3]);
  if (day < 1 || day > 31) return iso;
  return month + ' ' + day + ', ' + match[1];
}

/**
 * The tel: href for a stored number, or null when sanitizing
 * leaves no digit at all. A digitless value ("+++", a placeholder
 * word) must not render as a tappable link: the row would look
 * callable and dial nothing. Callers render the number as plain
 * text instead. Numbers with digits keep the digits only href,
 * plus a leading + when the stored number has one.
 */
function telHref(number: string): string | null {
  const sanitized = number.replace(/[^\d+]/g, '').replace(/(?!^)\+/g, '');
  return /\d/.test(sanitized) ? 'tel:' + sanitized : null;
}

/** "A", "A and B", "A, B and C": the join for a short label list. */
function joinLabels(labels: readonly string[]): string {
  if (labels.length <= 1) return labels.join('');
  return labels.slice(0, -1).join(', ') + ' and ' + labels[labels.length - 1];
}

export interface EmbassyPhoneCheckEntry {
  phone?: string;
  phoneCheckedOn?: string;
}

/**
 * The provenance line for one embassy section, or null when no
 * listed phone in it was ever checked. The claim is scoped to
 * the entries that carry their own checked date: an entry with a
 * phone and no check is never covered by a neighbour's date, and
 * an entry with no phone makes no claim at all.
 */
export function embassyPhonesCheckedLabel(
  embassies: readonly EmbassyPhoneCheckEntry[],
): string | null {
  const withPhones = embassies.filter((e) => e.phone);
  const checked = withPhones.filter((e) => e.phoneCheckedOn);
  if (checked.length === 0) return null;
  const dates = [...new Set(checked.map((e) => e.phoneCheckedOn as string))];
  const dateText = joinLabels(dates.map(checkedDateLabel));
  if (checked.length < withPhones.length) return S.embassyPhonesSomeUnchecked(dateText);
  return dates.length === 1
    ? S.embassyPhonesChecked(dateText)
    : S.embassyPhonesCheckedOnDates(dateText);
}

const S = ESSENTIALS_SAFETY_STRINGS;

export interface EssentialsSafetyOptions {
  sections: EssentialsSection[];
}

export interface EssentialsSafetyHandle {
  update: (next: EssentialsSafetyOptions) => void;
  destroy: () => void;
}

export function mount(
  container: HTMLElement,
  options: EssentialsSafetyOptions,
): EssentialsSafetyHandle {
  let state = { sections: options.sections };
  const root = document.createElement('section');
  root.className = 'essentials-safety';
  root.setAttribute('aria-label', S.heading);
  const heading = document.createElement('h2');
  heading.textContent = S.heading;
  const body = document.createElement('div');
  root.append(heading, body);
  container.appendChild(root);
  let destroyed = false;

  function group(
    title: string,
    modifier?: string,
  ): { wrap: HTMLElement; list: HTMLElement } {
    const wrap = document.createElement('div');
    wrap.className = 'essentials-safety__group' + (modifier ? ' ' + modifier : '');
    const h = document.createElement('h3');
    h.textContent = title;
    const list = document.createElement('ul');
    list.className = 'essentials-safety__list';
    wrap.append(h, list);
    return { wrap, list };
  }

  function noteItem(text: string): HTMLElement {
    const li = document.createElement('li');
    li.className = 'essentials-safety__note';
    li.textContent = text;
    return li;
  }

  function render(): void {
    if (destroyed) return;
    body.replaceChildren();
    if (state.sections.length === 0) {
      const p = document.createElement('p');
      p.className = 'essentials-safety__empty kit-empty';
      p.textContent = S.empty;
      body.appendChild(p);
      return;
    }
    // The standing no signal line, once for the screen, sitting
    // with the emergency numbers rather than repeated per country.
    const standing = document.createElement('p');
    standing.className = 'essentials-safety__standing-line';
    standing.textContent = S.noSignalLine;
    body.appendChild(standing);
    for (const section of state.sections) {
      const { content } = section;
      const block = document.createElement('div');
      block.className = 'essentials-safety__country';
      // The country pin on the Plan view deep links to this block:
      // the shell finds it by this attribute and scrolls it into
      // view (see the country focus in ui/app.ts).
      block.dataset.country = content.country;
      const countryHeading = document.createElement('h3');
      countryHeading.className = 'essentials-safety__country-name';
      countryHeading.textContent = content.country;
      block.appendChild(countryHeading);

      const emergency = group(S.emergencyHeading);
      for (const entry of content.emergency) {
        const li = document.createElement('li');
        li.className = 'essentials-safety__number';
        // The whole row is the tap target: in an emergency nobody
        // should have to aim at a number-sized link. The anchor wraps
        // the label and the number; the note sits under it. A stored
        // value with no digit in it gets no anchor at all: it renders
        // as plain text rather than a link that dials nothing.
        const label = document.createElement('span');
        label.className = 'essentials-safety__number-label';
        label.textContent = entry.label;
        const value = document.createElement('span');
        value.className = 'essentials-safety__number-value';
        value.textContent = entry.number;
        // Numbers display grouped for reading aloud ("808 24 24 24");
        // the href carries digits only, plus a leading + when the
        // stored number has one.
        const href = telHref(entry.number);
        if (href) {
          const link = document.createElement('a');
          link.className = 'essentials-safety__call';
          link.setAttribute('href', href);
          link.append(label, value);
          li.appendChild(link);
        } else {
          li.append(label, value);
        }
        if (entry.note) {
          const note = document.createElement('span');
          note.className = 'essentials-safety__number-note';
          note.textContent = entry.note;
          li.appendChild(note);
        }
        emergency.list.appendChild(li);
      }
      block.appendChild(emergency.wrap);

      // The traveler's home country (United States) missions serving
      // this country's catalog cities, from the bundled embassy data.
      // A mission with a confidently known number renders as a tap to
      // call row like the emergency numbers; without one it is a plain
      // row naming the mission and the city it serves.
      const embassies = embassiesForCountry(content.country);
      if (embassies.length > 0) {
        const embassyGroup = group(S.embassiesHeading);
        for (const entry of embassies) {
          const li = document.createElement('li');
          li.className = 'essentials-safety__embassy';
          const label = entry.name + ' · ' + entry.city;
          const href = entry.phone ? telHref(entry.phone) : null;
          if (entry.phone && href) {
            const link = document.createElement('a');
            link.className = 'essentials-safety__call';
            link.setAttribute('href', href);
            const name = document.createElement('span');
            name.className = 'essentials-safety__number-label';
            name.textContent = label;
            const value = document.createElement('span');
            value.className = 'essentials-safety__number-value';
            value.textContent = entry.phone;
            link.append(name, value);
            li.appendChild(link);
          } else {
            const name = document.createElement('span');
            name.className = 'essentials-safety__embassy-name';
            name.textContent = label;
            li.appendChild(name);
            if (entry.phone) {
              // A stored phone with no digit in it: shown as plain
              // text, never as a link that dials nothing.
              const value = document.createElement('span');
              value.className = 'essentials-safety__number-value';
              value.textContent = entry.phone;
              li.appendChild(value);
            }
          }
          if (entry.note) {
            const note = document.createElement('span');
            note.className = 'essentials-safety__number-note';
            note.textContent = entry.note;
            li.appendChild(note);
          }
          embassyGroup.list.appendChild(li);
        }
        // Provenance, shown only where a phone in this section was
        // actually checked, and claiming checks only for the
        // entries that carry their own checked date.
        const provenanceLabel = embassyPhonesCheckedLabel(embassies);
        if (provenanceLabel) {
          const provenance = document.createElement('p');
          provenance.className = 'essentials-safety__provenance';
          provenance.textContent = provenanceLabel;
          embassyGroup.wrap.appendChild(provenance);
        }
        block.appendChild(embassyGroup.wrap);
      }

      const safety = group(S.safetyHeading);
      for (const note of content.safetyNotes) safety.list.appendChild(noteItem(note));
      block.appendChild(safety.wrap);

      const health = group(S.healthHeading, 'essentials-safety__group--health');
      for (const note of content.healthNotes) health.list.appendChild(noteItem(note));
      block.appendChild(health.wrap);

      for (const city of section.cities) {
        const notesKey = Object.keys(content.cityNotes).find(
          (name) => name.toLowerCase() === city.trim().toLowerCase(),
        );
        const notes = notesKey ? content.cityNotes[notesKey] : undefined;
        if (!notes || notes.length === 0) continue;
        const cityGroup = group(S.cityNotesHeading(city));
        for (const note of notes) cityGroup.list.appendChild(noteItem(note));
        block.appendChild(cityGroup.wrap);
      }
      // The content's source, named as a source and not as a
      // verification (see ESSENTIALS_CONTENT_SOURCE_NOTE).
      const source = document.createElement('p');
      source.className = 'essentials-safety__source';
      source.textContent = content.sourceNote;
      block.appendChild(source);
      body.appendChild(block);
    }
  }

  render();
  return {
    update(next) {
      if (destroyed) return;
      state = { sections: next.sections };
      render();
    },
    destroy() {
      if (destroyed) return;
      destroyed = true;
      root.remove();
    },
  };
}
