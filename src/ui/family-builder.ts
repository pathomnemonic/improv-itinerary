// The traveler's side of the family link: choose what goes in, see exactly
// what family will see, then copy the link. State is remembered per trip on
// this device only.
import {
  DEFAULT_FAMILY_OPTIONS,
  encodeFamilyPayload,
  familyZoneFor,
  parseBlockWords,
  planFamilyShare,
  type FamilyOptions,
  type FamilyPlan,
  type RowStatus,
} from '../core/family-link';
import type { FamilyDetail, FamilyPayload } from '../core/family-link';
import {
  addMember,
  buildCirclePayloads,
  loadCircle,
  removeMember,
  saveCircle,
  type CircleMember,
} from '../core/share-circle';
import { dateLabel, minutesToLabel } from '../core/time';
import type { Day, Item, Trip } from '../core/types';

function esc(s: string): string {
  return s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
}

const KEY = (tripId: string): string => 'improv-itinerary.family.' + tripId;

/** structuredClone arrived in iOS 15.4; a JSON copy is exact for this plain data. */
function cloneDefaults(): FamilyOptions {
  return JSON.parse(JSON.stringify(DEFAULT_FAMILY_OPTIONS)) as FamilyOptions;
}

export function loadFamilyOptions(tripId: string, s: Pick<Storage, 'getItem'> | null): FamilyOptions {
  try {
    const raw = s?.getItem(KEY(tripId));
    if (!raw) return cloneDefaults();
    const p = JSON.parse(raw) as Partial<FamilyOptions>;
    const d = DEFAULT_FAMILY_OPTIONS;
    return {
      title: typeof p.title === 'string' ? p.title.slice(0, 80) : d.title,
      days: Array.isArray(p.days) ? p.days.filter((x): x is string => typeof x === 'string') : null,
      kinds: { booking: p.kinds?.booking !== false, anchor: p.kinds?.anchor !== false, bench: p.kinds?.bench === true },
      detail: p.detail === 'titles' || p.detail === 'outline' ? p.detail : 'full',
      hiddenItemIds: Array.isArray(p.hiddenItemIds) ? p.hiddenItemIds.filter((x): x is string => typeof x === 'string') : [],
      blockWords: Array.isArray(p.blockWords) ? p.blockWords.filter((x): x is string => typeof x === 'string').slice(0, 40) : [],
      blockMode: p.blockMode === 'blur' ? 'blur' : 'hide',
      follow: p.follow !== false,
    };
  } catch {
    return cloneDefaults();
  }
}

export function saveFamilyOptions(tripId: string, o: FamilyOptions, s: Pick<Storage, 'setItem'> | null): void {
  try {
    s?.setItem(KEY(tripId), JSON.stringify(o));
  } catch {
    // Not remembered on a device that refuses storage.
  }
}

const STATUS_NOTE: Record<RowStatus, string> = {
  shown: '',
  'hidden-by-you': 'left out by you',
  'hidden-by-word': 'left out: matches a word you listed',
  blurred: 'shown as "A private plan"',
  'held-back': 'held back',
  'kind-off': 'not in the kinds you picked',
};

export function familyBuilderHtml(trip: Trip, plan: FamilyPlan, o: FamilyOptions): string {
  const radio = (name: string, value: string, checked: boolean, label: string, hint: string): string =>
    '<label class="family-opt"><input type="radio" name="' + name + '" value="' + value + '"' + (checked ? ' checked' : '') + ' /><span><b>' + label + '</b><small>' + hint + '</small></span></label>';
  const check = (id: string, checked: boolean, label: string, hint = ''): string =>
    '<label class="family-opt"><input type="checkbox" id="' + id + '"' + (checked ? ' checked' : '') + ' /><span><b>' + label + '</b>' + (hint ? '<small>' + hint + '</small>' : '') + '</span></label>';
  const canFollow = familyZoneFor(trip) !== null;
  const daysHtml = plan.preview
    .map((d) => {
      const rows = d.rows
        .map((r) => {
          const off = r.status === 'held-back' || r.status === 'kind-off';
          const shown = r.status === 'shown' || r.status === 'blurred';
          return (
            '<li class="family-row family-row--' + r.status + '"><label><input type="checkbox" data-fam-item="' + esc(r.itemId) + '"' + (shown ? ' checked' : '') + (off || r.status === 'hidden-by-word' ? ' disabled' : '') + ' />' +
            '<span class="family-row__t">' + esc(r.title) + (r.startMin !== null ? ' <small>' + esc(minutesToLabel(r.startMin)) + '</small>' : '') +
            (STATUS_NOTE[r.status] ? '<small class="family-row__why">' + STATUS_NOTE[r.status] + (r.reason ? ': ' + esc(r.reason) : '') + '</small>' : '') +
            '</span></label></li>'
          );
        })
        .join('');
      return (
        '<details class="family-day"' + (d.included ? '' : ' data-off="1"') + '><summary><label class="family-day__pick"><input type="checkbox" data-fam-day="' + d.date + '"' + (d.included ? ' checked' : '') + ' /> ' +
        esc(dateLabel(d.date)) + '</label></summary><ul class="plain">' + (rows || '<li class="muted">Nothing planned.</li>') + '</ul></details>'
      );
    })
    .join('');
  return (
    '<header class="family-head"><a href="#/trip/' + esc(trip.id) + '/trip">Back</a><h1>Link for family</h1></header>' +
    '<main class="family-builder">' +
    '<section class="card"><p>Anyone you send this to can open it with no account. It holds only what you choose here, inside the link itself. Nothing is uploaded.</p></section>' +
    '<section class="card"><h2>Name on the page</h2><label class="profile__field">What family sees at the top<input id="fam-title" autocomplete="off" type="text" maxlength="80" value="' + esc(o.title) + '" /></label>' +
    '<p class="muted">Not your trip name unless you type it.</p></section>' +
    '<section class="card"><h2>What to include</h2>' +
    check('fam-k-booking', o.kinds.booking, 'Flights, stays and other bookings', 'Shown as the plan only: no references, prices or confirmation details.') +
    check('fam-k-anchor', o.kinds.anchor, 'Planned stops') +
    check('fam-k-bench', o.kinds.bench, 'Optional ideas', 'Marked "optional".') +
    '<p class="muted family-detail__label" id="fam-detail-label">How much detail</p><div class="family-detail" role="radiogroup" aria-labelledby="fam-detail-label">' +
    radio('fam-detail', 'full', o.detail === 'full', 'Full', 'Times and titles') +
    radio('fam-detail', 'titles', o.detail === 'titles', 'Titles only', 'No times') +
    radio('fam-detail', 'outline', o.detail === 'outline', 'Outline', 'Days and travel only, no titles') +
    '</div></section>' +
    '<section class="card"><h2>Leave out anything touchy</h2>' +
    '<label class="profile__field">Words to leave out, separated by commas<input id="fam-words" autocomplete="off" type="text" placeholder="e.g. dentist, surprise, Dr Lee" value="' + esc(o.blockWords.join(', ')) + '" /></label>' +
    '<p class="muted">Any plan whose title mentions one is handled the way you pick below.</p>' +
    radio('fam-mode', 'hide', o.blockMode === 'hide', 'Leave it out entirely', '') +
    radio('fam-mode', 'blur', o.blockMode === 'blur', 'Show "A private plan"', 'Family can see something is on, not what.') +
    '</section>' +
    '<section class="card"><h2>Follow along</h2>' +
    (canFollow
      ? check('fam-follow', o.follow && o.detail === 'full', 'Show "Right now" on the page', 'Worked out from your plan and the clock where you are going. It is not your GPS position.')
      : '<p class="muted">Right now is unavailable: this trip\'s cities are not in the app\'s time zone list.</p>') +
    '<p class="muted">Live location needs an online service and is not part of this link.</p></section>' +
    '<section class="card"><h2>Plan by plan</h2><p class="muted">Tap a day to open its plans, and untick anything to keep it off the link. ' + (plan.heldBack > 0 ? plan.heldBack + ' held back automatically because ' + (plan.heldBack === 1 ? 'its title looks' : 'their titles look') + ' like a price, reference, phone number or address.' : '') + '</p>' + daysHtml + '</section>' +
    '<section class="card"><h2>Your link</h2><p><button type="button" class="btn-primary" id="fam-make">Make the link</button></p><div id="fam-out"></div>' +
    '<p class="muted">A link cannot be taken back once it is sent. To change what is shown, make a new one.</p></section>' +
    '</main>'
  );
}

export interface FamilyBuilderDeps {
  trip: Trip;
  days: Day[];
  items: Item[];
  storage: Storage | null;
  /** The page's own address, up to but not including the fragment. */
  baseUrl: string;
}

/** Render, and re render on every change. */
export function mountFamilyBuilder(root: HTMLElement, deps: FamilyBuilderDeps): void {
  const o = loadFamilyOptions(deps.trip.id, deps.storage);
  // The standing share circle: device local, kept beside the family
  // options, one link per person at that person's detail level.
  const circleStore = {
    getItem: (k: string): string | null => {
      try {
        return deps.storage?.getItem(k) ?? null;
      } catch {
        return null;
      }
    },
    setItem: (k: string, v: string): void => {
      try {
        deps.storage?.setItem(k, v);
      } catch {
        // Not remembered on a device that refuses storage.
      }
    },
  };
  let circle: CircleMember[] = loadCircle(circleStore);
  const DETAIL_LABEL: Record<FamilyDetail, string> = {
    full: 'Full',
    titles: 'Titles only',
    outline: 'Outline',
  };
  const circleHtml = (): string => {
    const rows = circle
      .map(
        (m, i) =>
          '<li class="circle-row"><span><b>' +
          esc(m.name) +
          '</b> <small>' +
          DETAIL_LABEL[m.detail] +
          '</small></span> <button type="button" class="btn-secondary" data-circle-make="' +
          i +
          '">Make link</button> <button type="button" class="btn-tertiary" data-circle-remove="' +
          i +
          '">Remove</button></li>',
      )
      .join('');
    return (
      '<section class="card"><h2>Share with your circle</h2>' +
      '<p class="muted">People you share with again and again, kept on this device only. Each person gets a link at the detail level you pick for them.</p>' +
      (circle.length
        ? '<ul class="plain">' + rows + '</ul>'
        : '<p class="muted">No one in your circle yet. Add the first person below.</p>') +
      '<div id="circle-out"></div>' +
      '<p class="circle-add"><label class="profile__field">Name<input id="circle-name" autocomplete="off" type="text" maxlength="60" /></label> ' +
      '<label class="profile__field">Detail<select id="circle-detail" autocomplete="off"><option value="full">Full</option><option value="titles">Titles only</option><option value="outline">Outline</option></select></label> ' +
      '<button type="button" class="btn-primary" id="circle-add">Add to circle</button></p></section>'
    );
  };
  const bindCircle = (): void => {
    const q = <T extends HTMLElement>(s: string): T | null => root.querySelector<T>(s);
    q<HTMLButtonElement>('#circle-add')?.addEventListener('click', () => {
      const name = q<HTMLInputElement>('#circle-name')?.value ?? '';
      const detail = (q<HTMLSelectElement>('#circle-detail')?.value ?? 'full') as FamilyDetail;
      const next = addMember(circle, name, detail);
      if (next !== circle) {
        circle = next;
        saveCircle(circle, circleStore);
      }
      draw();
    });
    root.querySelectorAll<HTMLButtonElement>('[data-circle-remove]').forEach((b) =>
      b.addEventListener('click', () => {
        circle = removeMember(circle, Number(b.dataset.circleRemove));
        saveCircle(circle, circleStore);
        draw();
      }),
    );
    root.querySelectorAll<HTMLButtonElement>('[data-circle-make]').forEach((b) =>
      b.addEventListener('click', () => {
        void (async () => {
          const idx = Number(b.dataset.circleMake);
          const payloads = buildCirclePayloads(
            circle,
            deps.trip,
            deps.days,
            deps.items,
            o,
            planFamilyShare,
            (opts, detail) => ({ ...opts, detail }),
          );
          const entry = payloads[idx];
          const out = q<HTMLElement>('#circle-out');
          if (!entry || !out) return;
          const url =
            deps.baseUrl + '#/f/' + (await encodeFamilyPayload(entry.payload as FamilyPayload));
          out.innerHTML =
            '<p class="muted">Link for ' +
            esc(entry.member.name) +
            ' (' +
            DETAIL_LABEL[entry.member.detail] +
            ')</p><textarea class="family-url" autocomplete="off" readonly rows="4" aria-label="Circle link">' +
            esc(url) +
            '</textarea><p class="family-actions"><button type="button" class="btn-primary" id="circle-copy">Copy link</button></p>';
          q<HTMLButtonElement>('#circle-copy')?.addEventListener('click', () => {
            void navigator.clipboard?.writeText(url).then(() => {
              const cb = q<HTMLButtonElement>('#circle-copy');
              if (cb) cb.textContent = 'Copied';
            });
          });
        })();
      }),
    );
  };
  const draw = (): void => {
    const plan = planFamilyShare(deps.trip, deps.days, deps.items, o);
    root.innerHTML = familyBuilderHtml(deps.trip, plan, o);
    root.querySelector('main')?.insertAdjacentHTML('beforeend', circleHtml());
    saveFamilyOptions(deps.trip.id, o, deps.storage);
    bind(plan);
    bindCircle();
  };
  const bind = (plan: FamilyPlan): void => {
    const q = <T extends HTMLElement>(s: string): T | null => root.querySelector<T>(s);
    q<HTMLInputElement>('#fam-title')?.addEventListener('change', (e) => {
      o.title = (e.target as HTMLInputElement).value;
      draw();
    });
    q<HTMLInputElement>('#fam-words')?.addEventListener('change', (e) => {
      o.blockWords = parseBlockWords((e.target as HTMLInputElement).value);
      draw();
    });
    for (const k of ['booking', 'anchor', 'bench'] as const) {
      q<HTMLInputElement>('#fam-k-' + k)?.addEventListener('change', (e) => {
        o.kinds[k] = (e.target as HTMLInputElement).checked;
        draw();
      });
    }
    q<HTMLInputElement>('#fam-follow')?.addEventListener('change', (e) => {
      o.follow = (e.target as HTMLInputElement).checked;
      draw();
    });
    root.querySelectorAll<HTMLInputElement>('input[name="fam-detail"]').forEach((i) =>
      i.addEventListener('change', () => {
        o.detail = i.value as FamilyOptions['detail'];
        draw();
      }),
    );
    root.querySelectorAll<HTMLInputElement>('input[name="fam-mode"]').forEach((i) =>
      i.addEventListener('change', () => {
        o.blockMode = i.value as FamilyOptions['blockMode'];
        draw();
      }),
    );
    root.querySelectorAll<HTMLInputElement>('[data-fam-day]').forEach((i) =>
      i.addEventListener('change', () => {
        const all = plan.preview.map((d) => d.date);
        const cur = new Set(o.days ?? all);
        if (i.checked) cur.add(i.dataset.famDay as string);
        else cur.delete(i.dataset.famDay as string);
        o.days = cur.size === all.length ? null : [...cur];
        draw();
      }),
    );
    root.querySelectorAll<HTMLInputElement>('[data-fam-item]').forEach((i) =>
      i.addEventListener('change', () => {
        const id = i.dataset.famItem as string;
        const s = new Set(o.hiddenItemIds);
        if (i.checked) s.delete(id);
        else s.add(id);
        o.hiddenItemIds = [...s];
        draw();
      }),
    );
    q<HTMLButtonElement>('#fam-make')?.addEventListener('click', () => {
      void (async () => {
        const out = q<HTMLElement>('#fam-out');
        if (!out) return;
        const fresh = planFamilyShare(deps.trip, deps.days, deps.items, o);
        const url = deps.baseUrl + '#/f/' + (await encodeFamilyPayload(fresh.payload));
        const count = fresh.payload.days.reduce((n, d) => n + d.items.length, 0);
        out.innerHTML =
          '<p class="muted">' + count + ' plans across ' + fresh.payload.days.length + ' days. ' + Math.ceil(url.length / 1000) + ' KB link.</p>' +
          '<textarea class="family-url" autocomplete="off" readonly rows="4" aria-label="Family link">' + esc(url) + '</textarea>' +
          '<p class="family-actions"><button type="button" class="btn-primary" id="fam-copy">Copy link</button> ' +
          (typeof navigator !== 'undefined' && 'share' in navigator ? '<button type="button" class="btn-secondary" id="fam-share">Send…</button> ' : '') +
          '<a class="btn-secondary" id="fam-preview" href="' + esc(url.slice(url.indexOf('#'))) + '" target="_blank" rel="noopener">Preview</a></p>';
        q<HTMLButtonElement>('#fam-copy')?.addEventListener('click', () => {
          void navigator.clipboard?.writeText(url).then(() => {
            const b = q<HTMLButtonElement>('#fam-copy');
            if (b) b.textContent = 'Copied';
          });
        });
        q<HTMLButtonElement>('#fam-share')?.addEventListener('click', () => {
          void navigator.share?.({ title: fresh.payload.title, url }).catch(() => undefined);
        });
      })();
    });
  };
  draw();
}
