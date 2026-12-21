// Mark up a stop: draw on it, place a sticker, a stamp or a strip of tape. Marks sync with the trip
// and never reach a share view. Every placement has a keyboard route: a palette button puts the mark
// in the middle, arrow keys move the focused mark, Delete removes it. Freehand ink is pointer only;
// the stop's own Notes are the typed route for words.
import { openFormSheet } from './form-sheet';
import { makeMark, marksFor, canAddMark, markLabel, STICKER_KEYS, STAMP_KEYS, TAPE_KEYS } from '../core/annotations';
import { newId } from '../core/types';
import type { Annotation, AnnotationKind } from '../core/types';

const W = 400;
const H = 300;
const GLYPH: Record<string, string> = {
  star: '★', heart: '♥', pin: '⌖', sun: '☀', cloud: '☁', coffee: '☕', fork: '⑂', camera: '◉', camel: '⋒', check: '✓',
  visited: 'VISITED', loved: 'LOVED IT', skip: 'SKIPPED', booked: 'BOOKED',
};

export interface MarksHost {
  tripId: string;
  subjectKind: Annotation['subjectKind'];
  subjectId: string;
  title: string;
  by: string;
  list: () => Promise<Annotation[]>;
  save: (m: Annotation) => Promise<void>;
  remove: (id: string) => Promise<void>;
  opener?: HTMLElement | null;
}

const esc = (s: string): string => s.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c] as string);

function markSvg(a: Annotation): string {
  const x = a.x * W;
  const y = a.y * H;
  const label = esc(markLabel(a));
  if (a.kind === 'ink' && a.ink) {
    const pts: string[] = [];
    for (let i = 0; i + 1 < a.ink.length; i += 2) pts.push((a.ink[i] * W).toFixed(1) + ',' + (a.ink[i + 1] * H).toFixed(1));
    return '<polyline class="mark mark--ink" data-mark="' + a.id + '" data-tone="' + (a.tone ?? 'ink') + '" tabindex="0" role="img" aria-label="' + label + '" points="' + pts.join(' ') + '"/>';
  }
  const rot = ' transform="rotate(' + a.rotation + ' ' + x + ' ' + y + ')"';
  if (a.kind === 'tape') {
    return '<rect class="mark mark--tape" data-mark="' + a.id + '" data-tape="' + esc(a.key ?? 'paper') + '" tabindex="0" role="img" aria-label="' + label + '" x="' + (x - 40) + '" y="' + (y - 11) + '" width="80" height="22"' + rot + '/>';
  }
  const g = GLYPH[a.key ?? ''] ?? '•';
  const cls = a.kind === 'stamp' ? 'mark mark--stamp' : 'mark mark--sticker';
  return '<g class="' + cls + '" data-mark="' + a.id + '" tabindex="0" role="img" aria-label="' + label + '"' + rot + '><text x="' + x + '" y="' + y + '" text-anchor="middle" dominant-baseline="central">' + esc(g) + '</text></g>';
}

export function openMarksSheet(host: MarksHost): void {
  const palette = (kind: AnnotationKind, keys: readonly string[], label: string): string =>
    '<div class="marks__group" role="group" aria-label="' + label + '">' +
    keys.map((k) => '<button type="button" class="marks__add" data-add-kind="' + kind + '" data-add-key="' + k + '" aria-label="Add ' + label.toLowerCase() + ' ' + k + '">' + esc(GLYPH[k] ?? k) + '</button>').join('') +
    '</div>';
  const sheet = openFormSheet({
    title: 'Mark up ' + host.title,
    opener: host.opener ?? null,
    className: 'marks-sheet',
    bodyHtml:
      '<div class="marks__surface"><svg class="marks__svg" viewBox="0 0 ' + W + ' ' + H + '" preserveAspectRatio="none" aria-label="Marks on ' + esc(host.title) + '"></svg>' +
      '<p class="marks__title" aria-hidden="true">' + esc(host.title) + '</p></div>' +
      '<div class="marks__tools">' +
      '<button type="button" class="btn-secondary marks__pen" aria-pressed="false">Draw</button>' +
      '<button type="button" class="btn-secondary marks__undo">Undo last mark</button>' +
      '</div>' +
      palette('sticker', STICKER_KEYS, 'Sticker') + palette('stamp', STAMP_KEYS, 'Stamp') + palette('tape', TAPE_KEYS, 'Tape') +
      '<p class="muted marks__hint" role="status">Drag on the card to draw, or tap a sticker to place it. Arrow keys move a focused mark; Delete removes it. Marks sync with the trip and are never in a shared link.</p>',
  });
  const svg = sheet.panel.querySelector('.marks__svg') as SVGSVGElement;
  const surface = sheet.panel.querySelector('.marks__surface') as HTMLElement;
  const hint = sheet.panel.querySelector('.marks__hint') as HTMLElement;
  let marks: Annotation[] = [];
  let drawing = false;
  const draw = (): void => {
    svg.innerHTML = marksFor(marks, host.subjectKind, host.subjectId).map(markSvg).join('');
  };
  const refresh = async (): Promise<void> => {
    marks = await host.list();
    draw();
  };
  const add = async (m: ReturnType<typeof makeMark>): Promise<void> => {
    if (!m) return;
    if (!canAddMark(marks, host.subjectKind, host.subjectId)) {
      hint.textContent = 'That card is full. Remove a mark to add another.';
      return;
    }
    await host.save(m);
    await refresh();
  };
  const mk = (kind: AnnotationKind, extra: Partial<Parameters<typeof makeMark>[0]>): ReturnType<typeof makeMark> =>
    makeMark({ id: newId('mark'), tripId: host.tripId, subjectKind: host.subjectKind, subjectId: host.subjectId, kind, x: 0.5, y: 0.5, createdBy: host.by, now: new Date().toISOString(), ...extra });

  sheet.panel.querySelectorAll<HTMLElement>('[data-add-kind]').forEach((b) =>
    b.addEventListener('click', () => {
      const n = marksFor(marks, host.subjectKind, host.subjectId).length;
      void add(mk(b.dataset.addKind as AnnotationKind, { key: b.dataset.addKey, x: 0.3 + ((n * 0.11) % 0.4), y: 0.35 + ((n * 0.13) % 0.35), rotation: ((n * 17) % 30) - 15 }));
    }),
  );
  const pen = sheet.panel.querySelector('.marks__pen') as HTMLElement;
  pen.addEventListener('click', () => {
    const on = pen.getAttribute('aria-pressed') !== 'true';
    pen.setAttribute('aria-pressed', String(on));
    surface.toggleAttribute('data-pen', on);
  });
  sheet.panel.querySelector('.marks__undo')?.addEventListener('click', async () => {
    const mine = marksFor(marks, host.subjectKind, host.subjectId);
    const last = mine[mine.length - 1];
    if (last) {
      await host.remove(last.id);
      await refresh();
    }
  });
  // Freehand ink with a pointer, in the same fractions the marks are stored in.
  let path: number[] = [];
  const pt = (e: PointerEvent): number[] => {
    const r = svg.getBoundingClientRect();
    return [(e.clientX - r.left) / Math.max(1, r.width), (e.clientY - r.top) / Math.max(1, r.height)];
  };
  surface.addEventListener('pointerdown', (e) => {
    if (!surface.hasAttribute('data-pen')) return;
    drawing = true;
    path = pt(e);
    surface.setPointerCapture?.(e.pointerId);
    e.preventDefault();
  });
  surface.addEventListener('pointermove', (e) => {
    if (!drawing) return;
    path.push(...pt(e));
    let live = svg.querySelector('.mark--live');
    if (!live) {
      live = document.createElementNS('http://www.w3.org/2000/svg', 'polyline');
      live.setAttribute('class', 'mark mark--ink mark--live');
      svg.appendChild(live);
    }
    const pts: string[] = [];
    for (let i = 0; i + 1 < path.length; i += 2) pts.push((path[i] * W).toFixed(1) + ',' + (path[i + 1] * H).toFixed(1));
    live.setAttribute('points', pts.join(' '));
  });
  const endInk = (): void => {
    if (!drawing) return;
    drawing = false;
    const flat = path;
    path = [];
    void add(mk('ink', { ink: flat, tone: 'ink' }));
  };
  surface.addEventListener('pointerup', endInk);
  surface.addEventListener('pointercancel', endInk);
  // Keyboard: arrows move a focused mark, Delete removes it.
  svg.addEventListener('keydown', async (e) => {
    const el = (e.target as Element).closest('[data-mark]') as HTMLElement | null;
    const m = el ? marks.find((a) => a.id === el.dataset.mark) : undefined;
    if (!m) return;
    if (e.key === 'Delete' || e.key === 'Backspace') {
      e.preventDefault();
      await host.remove(m.id);
      await refresh();
      return;
    }
    const d: Record<string, number[]> = { ArrowLeft: [-0.03, 0], ArrowRight: [0.03, 0], ArrowUp: [0, -0.03], ArrowDown: [0, 0.03] };
    const step = d[e.key];
    if (!step || m.kind === 'ink') return;
    e.preventDefault();
    const moved = mk(m.kind, { key: m.key, x: m.x + step[0], y: m.y + step[1], rotation: m.rotation });
    if (!moved) return;
    await host.save({ ...moved, id: m.id, createdAtISO: m.createdAtISO, createdBy: m.createdBy });
    await refresh();
    svg.querySelector<HTMLElement>('[data-mark="' + m.id + '"]')?.focus();
  });
  void refresh();
}
