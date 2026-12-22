// The fake DOM for the bundled model settings suites, shared by
// tests/bundled-model-settings-active-poll.test.ts and
// tests/bundled-model-settings-poll-race.test.ts (extracted as
// S75-2: the two suites carried identical copies, so a harness edit
// could land in one copy only). Minimal fake DOM elements
// sufficient to exercise wireBundledModelSettings: the shared
// tests/fake-dom FakeElement has no innerHTML, no id property, and
// no querySelector, so the settings wiring cannot run against it;
// these stubs satisfy the querySelector / addEventListener /
// innerHTML contract the wiring uses.

type Listener = (e: unknown) => void;

export class FakeElement {
  innerHTML = '';
  private listeners: Record<string, Listener[]> = {};
  children: FakeElement[] = [];
  dataset: Record<string, string> = {};
  tagName: string;

  constructor(tagName = 'div') {
    this.tagName = tagName;
  }

  querySelector(selector: string): FakeElement | null {
    // Walk the parsed innerHTML for data-action buttons and the
    // container id. This minimal implementation covers the two
    // selectors wireBundledModelSettings uses after render.
    if (selector === '#bundled-model-body') return this;
    // After innerHTML is set, scan for data-action matches.
    const match = selector.match(/\[data-action="([^"]+)"\]/);
    if (match) {
      const action = match[1];
      for (const child of this.children) {
        if (child.dataset['action'] === action) return child;
        const found = child.querySelector(selector);
        if (found) return found;
      }
      // Parse from innerHTML if children haven't been built yet.
      if (this.innerHTML.includes(`data-action="${action}"`)) {
        const btn = new FakeElement('button');
        btn.dataset['action'] = action;
        this.children.push(btn);
        return btn;
      }
    }
    return null;
  }

  addEventListener(event: string, handler: Listener): void {
    (this.listeners[event] ??= []).push(handler);
  }

  dispatchEvent(event: string): void {
    for (const handler of this.listeners[event] ?? []) {
      handler({});
    }
  }
}

// A root element that delegates querySelector('#bundled-model-body')
// to a contained child, matching how the real DOM works (root ≠ container).
export class FakeRoot extends FakeElement {
  container: FakeElement;

  constructor() {
    super('div');
    this.container = new FakeContainerElement();
  }

  querySelector(selector: string): FakeElement | null {
    if (selector === '#bundled-model-body') return this.container;
    return super.querySelector(selector);
  }
}

export class FakeContainerElement extends FakeElement {
  // Every time innerHTML is set, rebuild the children array so
  // querySelector finds the new buttons. The accessor is installed
  // per instance via defineProperty: a class level accessor cannot
  // override the base class's plain innerHTML property (TS2611).
  private _innerHTML = '';

  constructor() {
    super('div');
    Object.defineProperty(this, 'innerHTML', {
      get: () => this._innerHTML,
      set: (value: string) => {
        this._innerHTML = value;
        this.children = [];
        // Extract data-action buttons from the HTML string.
        const re = /data-action="([^"]+)"/g;
        let m: RegExpExecArray | null;
        while ((m = re.exec(value)) !== null) {
          const btn = new FakeElement('button');
          btn.dataset['action'] = m[1];
          this.children.push(btn);
        }
      },
    });
  }
}

// A tick is a microtask yield, not a timer: these tests run under
// vi.useFakeTimers(), after which a setTimeout based tick would
// never fire. Every flow being awaited here settles through promise
// microtasks, so a microtask tick is sufficient.
const tick = () => Promise.resolve();

export async function ticks(n: number): Promise<void> {
  for (let i = 0; i < n; i++) await tick();
}
