// Minimal DOM stand in for mount() tests. The suite runs in a node
// environment with no DOM library; the view modules use only a small
// subset (createElement, className, dataset, attributes, append,
// replaceChildren, textContent, remove), which this implements
// faithfully enough to assert on the rendered tree.

// Inline style stand in: property assignments land as fields, and
// setProperty records custom properties the same way.
export class FakeStyle {
  [key: string]: string | ((name: string, value: string) => void);
  setProperty(name: string, value: string): void {
    this[name] = value;
  }
}

export class FakeElement {
  tagName: string;
  className = '';
  dataset: Record<string, string> = {};
  children: FakeElement[] = [];
  parent: FakeElement | null = null;
  style = new FakeStyle();
  hidden = false;
  src = '';
  alt = '';
  value = '';
  disabled = false;
  tabIndex = 0;
  private attributes = new Map<string, string>();
  private listeners = new Map<string, Set<(event: unknown) => void>>();
  private ownText = '';

  constructor(tag: string) {
    this.tagName = tag.toUpperCase();
  }

  get classList(): {
    add: (...names: string[]) => void;
    remove: (...names: string[]) => void;
    contains: (name: string) => boolean;
  } {
    const el = this;
    const names = (): string[] => el.className.split(/\s+/).filter(Boolean);
    return {
      add: (...ns: string[]) => {
        const cur = names();
        for (const n of ns) if (!cur.includes(n)) cur.push(n);
        el.className = cur.join(' ');
      },
      remove: (...ns: string[]) => {
        el.className = names().filter((n) => !ns.includes(n)).join(' ');
      },
      contains: (n: string) => names().includes(n),
    };
  }

  dispatchEvent(event: { type: string }): boolean {
    this.dispatch(event.type, event);
    return true;
  }

  setAttribute(name: string, value: string): void {
    this.attributes.set(name, value);
  }

  getAttribute(name: string): string | null {
    return this.attributes.get(name) ?? null;
  }

  hasAttribute(name: string): boolean {
    return this.attributes.has(name);
  }

  removeAttribute(name: string): void {
    this.attributes.delete(name);
  }

  appendChild<T extends FakeElement>(child: T): T {
    child.parent = this;
    this.children.push(child);
    return child;
  }

  append(...nodes: FakeElement[]): void {
    for (const node of nodes) this.appendChild(node);
  }

  replaceChildren(...nodes: FakeElement[]): void {
    for (const child of this.children) child.parent = null;
    this.children = [];
    this.ownText = '';
    for (const node of nodes) this.appendChild(node);
  }

  remove(): void {
    if (!this.parent) return;
    const index = this.parent.children.indexOf(this);
    if (index >= 0) this.parent.children.splice(index, 1);
    this.parent = null;
  }

  get parentElement(): FakeElement | null {
    return this.parent;
  }

  get nextElementSibling(): FakeElement | null {
    if (!this.parent) return null;
    const at = this.parent.children.indexOf(this);
    return at >= 0 ? this.parent.children[at + 1] ?? null : null;
  }

  insertAdjacentElement(position: string, node: FakeElement): FakeElement | null {
    if (position === 'beforebegin') {
      if (!this.parent) return null;
      const at = this.parent.children.indexOf(this);
      this.parent.children.splice(at, 0, node);
      node.parent = this.parent;
      return node;
    }
    if (position === 'afterbegin') {
      this.children.unshift(node);
      node.parent = this;
      return node;
    }
    if (position === 'beforeend') return this.appendChild(node);
    if (position === 'afterend') {
      if (!this.parent) return null;
      const at = this.parent.children.indexOf(this);
      this.parent.children.splice(at + 1, 0, node);
      node.parent = this.parent;
      return node;
    }
    return null;
  }

  click(): void {
    this.dispatch('click', { target: this });
  }

  replaceWith(node: FakeElement): void {
    if (!this.parent) return;
    const parent = this.parent;
    const index = parent.children.indexOf(this);
    if (index < 0) return;
    parent.children.splice(index, 1, node);
    node.parent = parent;
    this.parent = null;
  }

  addEventListener(type: string, fn: (event: unknown) => void): void {
    let set = this.listeners.get(type);
    if (!set) {
      set = new Set();
      this.listeners.set(type, set);
    }
    set.add(fn);
  }

  removeEventListener(type: string, fn: (event: unknown) => void): void {
    this.listeners.get(type)?.delete(fn);
  }

  contains(other: FakeElement | null): boolean {
    let node: FakeElement | null = other;
    while (node) {
      if (node === this) return true;
      node = node.parent;
    }
    return false;
  }

  // Minimal selector support, enough for the view modules' delegated
  // handlers and focus restore: a tag, a [data-x] or [data-x="y"]
  // attribute, or both ("button[data-action]"). A selector outside
  // that grammar (a combinator, a second class, a pseudo class, an id,
  // a non data attribute) throws instead of matching nothing, so a
  // test or handler that passes one fails loudly at the query rather
  // than silently reading an empty result as a pass.
  private matchesSelector(selector: string): boolean {
    const match = /^([a-zA-Z]+)?(?:\.([a-zA-Z0-9_-]+))?(?:\[([a-zA-Z-]+)(?:="([^"]*)")?\])?$/.exec(selector.trim());
    if (!match) {
      throw new Error('fake-dom: selector outside the supported grammar: ' + JSON.stringify(selector));
    }
    const [, tag, cls, attr, value] = match;
    if (tag && this.tagName !== tag.toUpperCase()) return false;
    if (cls && !this.className.split(/\s+/).includes(cls)) return false;
    if (attr) {
      if (!attr.startsWith('data-')) {
        throw new Error('fake-dom: selector outside the supported grammar (only data- attributes): ' + JSON.stringify(selector));
      }
      const key = attr.slice(5).replace(/-([a-z])/g, (_m, c: string) => c.toUpperCase());
      const actual = this.dataset[key];
      if (actual === undefined) return false;
      if (value !== undefined && actual !== value) return false;
    }
    return true;
  }

  closest(selector: string): FakeElement | null {
    let node: FakeElement | null = this;
    while (node) {
      if (node.matchesSelector(selector)) return node;
      node = node.parent;
    }
    return null;
  }

  querySelector(selector: string): FakeElement | null {
    return this.querySelectorAll(selector)[0] ?? null;
  }

  querySelectorAll(selector: string): FakeElement[] {
    const found: FakeElement[] = [];
    const walk = (el: FakeElement): void => {
      for (const child of el.children) {
        if (child.matchesSelector(selector)) found.push(child);
        walk(child);
      }
    };
    walk(this);
    return found;
  }

  focus(): void {
    const doc = (globalThis as { document?: { activeElement?: unknown } }).document;
    if (doc) doc.activeElement = this;
  }

  // Test helper: fire this element's listeners for a type with a
  // synthetic event, the way the browser would deliver it.
  dispatch(type: string, event: unknown): void {
    for (const fn of [...(this.listeners.get(type) ?? [])]) fn(event);
  }

  set textContent(value: string) {
    for (const child of this.children) child.parent = null;
    this.children = [];
    this.ownText = value;
  }

  get textContent(): string {
    return this.ownText + this.children.map((c) => c.textContent).join('');
  }
}

export function installFakeDocument(): {
  createElement: (tag: string) => FakeElement;
  createElementNS: (ns: string, tag: string) => FakeElement;
  createTextNode: (text: string) => FakeElement;
  body: FakeElement;
  querySelector: (selector: string) => FakeElement | null;
  querySelectorAll: (selector: string) => FakeElement[];
} {
  const body = new FakeElement('body');
  const doc = {
    createElement: (tag: string) => new FakeElement(tag),
    createElementNS: (_ns: string, tag: string) => new FakeElement(tag),
    createTextNode: (text: string) => {
      const node = new FakeElement('#text');
      node.textContent = text;
      return node;
    },
    body,
    querySelector: (selector: string) => body.querySelector(selector),
    querySelectorAll: (selector: string) => body.querySelectorAll(selector),
  };
  (globalThis as { document?: unknown }).document = doc;
  return doc;
}

export function findAll(root: FakeElement, tag: string): FakeElement[] {
  const found: FakeElement[] = [];
  const walk = (el: FakeElement): void => {
    if (el.tagName === tag.toUpperCase()) found.push(el);
    for (const child of el.children) walk(child);
  };
  walk(root);
  return found;
}
