// Show card core: the one design pattern every "show this to another
// person" surface shares (ideal form round 2, item 10g). A full screen,
// high contrast card whose job is to be read at arm's length, across a
// counter, by someone other than the traveler:
//
//   - one very large primary text (the line the other person reads),
//   - an optional smaller secondary line in the other language or
//     script (and an optional tertiary line, e.g. a romanization),
//   - an optional reply strip of large tappable rows the other person
//     points to (each row is itself a primary plus secondary pair),
//   - a single way back.
//
// Framework free. All text is written with textContent, never
// innerHTML, because the strings are user content or pack content.
//
// This module owns the pattern only. What each surface shows is the
// caller's decision, expressed through the class names and styles it
// passes in: the phrase show (ui/survival.ts) keeps its reply strip
// data from core/phrase-show.ts and its CSS driven sizes, and the
// Show to driver card (ui/now-screen.ts) keeps its pure four line
// content (local name, name, address, phone) with its inline high
// contrast styles, carried on the primary, secondary, tertiary,
// and extra lines. Neither surface's content rules live here.

export interface ShowCardReply {
  /** Optional kind tag, rendered as the row's data-reply-kind. */
  kind?: string;
  /** The row's large text: the line the other person points at. */
  primary: string;
  /** The row's smaller line, in the other language or script. */
  secondary: string;
  /** Direction for the row's primary text, when its script needs one. */
  primaryDir?: string;
  /** Tapping the row selects this reply. */
  onSelect: () => void;
}

/** One additional text line beyond the primary, secondary, and
 *  tertiary lines, for a surface whose card carries more styled
 *  lines than the classic three (the Show to driver card carries
 *  four: local name, name, address, phone). Rendered in order,
 *  after the tertiary line and before the back action and any
 *  reply strip. */
export interface ShowCardLine {
  text: string;
  className: string;
  /** Direction for the line's text, when its script needs one. */
  dir?: string;
  style?: Record<string, string>;
}

export interface ShowCardOptions {
  /** Class for the card root. Callers keep their surface's own name. */
  rootClass: string;
  /** Inline styles for the root (the high contrast ground, sizing). */
  rootStyle?: Record<string, string>;
  /** Role for the root, when the surface presents the card as a dialog. */
  rootRole?: string;
  /** Accessible label for the root. */
  ariaLabel?: string;

  /** The very large primary text. */
  primary: string;
  primaryClass: string;
  /** Direction for the primary text: "auto" lets the browser take it
   *  from the text itself, "rtl" pins a right to left script. */
  primaryDir?: string;
  primaryStyle?: Record<string, string>;

  /** The smaller line under the primary, in the other language or
   *  script. Omitted entirely when not supplied. */
  secondary?: string;
  /** Styling for the secondary line only: the line renders whenever
   *  the text is supplied, with no class when this is not. */
  secondaryClass?: string;
  secondaryDir?: string;
  secondaryStyle?: Record<string, string>;

  /** A third, quieter line under the secondary (e.g. a romanization).
   *  Omitted entirely when not supplied. */
  tertiary?: string;
  /** Styling for the tertiary line only: the line renders whenever
   *  the text is supplied, with no class when this is not. */
  tertiaryClass?: string;
  tertiaryDir?: string;
  tertiaryStyle?: Record<string, string>;

  /** Further styled lines under the tertiary, in order. Omitted
   *  entirely when not supplied. */
  extraLines?: ShowCardLine[];

  /** The way back. Rendered before the primary by default (the phrase
   *  show), or after the card's text lines when backPosition is
   *  "after-primary" (the driver card, where the text stands alone
   *  first and the way back comes last). */
  backLabel: string;
  backClass: string;
  onBack: () => void;
  backPosition?: 'before-primary' | 'after-primary';

  /** Optional reply strip: a heading plus one tappable row per reply.
   *  Rendered only when at least one reply is supplied. */
  replyHeading?: string;
  replyHeadingClass?: string;
  repliesClass?: string;
  replyClass?: string;
  replyPrimaryClass?: string;
  replySecondaryClass?: string;
  replies?: ShowCardReply[];
}

function applyStyle(node: HTMLElement, style?: Record<string, string>): void {
  if (!style) return;
  for (const [name, value] of Object.entries(style)) {
    (node.style as unknown as Record<string, string>)[name] = value;
  }
}

function el(tag: string, className: string, text?: string): HTMLElement {
  const node = document.createElement(tag);
  node.className = className;
  if (text !== undefined) node.textContent = text;
  return node;
}

/** Render one show card. Returns the root element; the caller appends it. */
export function renderShowCard(options: ShowCardOptions): HTMLElement {
  const root = el('div', options.rootClass);
  applyStyle(root, options.rootStyle);
  if (options.rootRole !== undefined) root.setAttribute('role', options.rootRole);
  if (options.ariaLabel !== undefined) root.setAttribute('aria-label', options.ariaLabel);

  const back = el('button', options.backClass, options.backLabel) as HTMLButtonElement;
  back.type = 'button';
  back.addEventListener('click', () => options.onBack());
  if (options.backPosition !== 'after-primary') root.appendChild(back);

  const primary = el('p', options.primaryClass, options.primary);
  if (options.primaryDir !== undefined) primary.setAttribute('dir', options.primaryDir);
  applyStyle(primary, options.primaryStyle);
  root.appendChild(primary);

  if (options.secondary !== undefined) {
    const secondary = el('p', options.secondaryClass ?? '', options.secondary);
    if (options.secondaryDir !== undefined) secondary.setAttribute('dir', options.secondaryDir);
    applyStyle(secondary, options.secondaryStyle);
    root.appendChild(secondary);
  }
  if (options.tertiary !== undefined) {
    const tertiary = el('p', options.tertiaryClass ?? '', options.tertiary);
    if (options.tertiaryDir !== undefined) tertiary.setAttribute('dir', options.tertiaryDir);
    applyStyle(tertiary, options.tertiaryStyle);
    root.appendChild(tertiary);
  }
  for (const line of options.extraLines ?? []) {
    const node = el('p', line.className, line.text);
    if (line.dir !== undefined) node.setAttribute('dir', line.dir);
    applyStyle(node, line.style);
    root.appendChild(node);
  }

  if (options.backPosition === 'after-primary') root.appendChild(back);

  const replies = options.replies ?? [];
  if (replies.length > 0) {
    const strip = el('div', options.repliesClass ?? '');
    if (options.replyHeading !== undefined) {
      strip.appendChild(
        el('p', options.replyHeadingClass ?? '', options.replyHeading),
      );
    }
    for (const reply of replies) {
      const row = el('button', options.replyClass ?? '') as HTMLButtonElement;
      row.type = 'button';
      if (reply.kind !== undefined) row.dataset.replyKind = reply.kind;
      const replyPrimary = el('span', options.replyPrimaryClass ?? '', reply.primary);
      if (reply.primaryDir !== undefined) {
        replyPrimary.setAttribute('dir', reply.primaryDir);
      }
      const replySecondary = el('span', options.replySecondaryClass ?? '', reply.secondary);
      row.append(replyPrimary, replySecondary);
      row.addEventListener('click', () => reply.onSelect());
      strip.appendChild(row);
    }
    root.appendChild(strip);
  }
  return root;
}
