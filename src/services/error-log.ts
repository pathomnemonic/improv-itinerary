// On device error log (product layer, item 2): crashes and errors
// are recorded to a log that lives only on this device, in the
// pacing settings pattern (one localStorage record, try/catch
// throughout, a device that refuses storage simply keeps no log).
// There is no third party service, no account, and no transmission:
// nothing leaves the device unless the traveler opens Settings,
// reads the log, and chooses to export it or attach it to feedback
// they write themselves.
//
// Every entry carries the app version and a short context string
// (where the app was when it happened), so an exported log is
// useful without any other data. The log is capped: past the cap
// the oldest entries fall off, so a looping error cannot grow it
// without bound.

export const APP_VERSION = '1.0.0';

export const ERROR_LOG_KEY = 'improv-itinerary.error-log';
export const ERROR_LOG_CAP = 100;

export type ErrorKind = 'crash' | 'error' | 'rejection' | 'boot';

export interface ErrorLogEntry {
  id: string;
  atISO: string;
  kind: ErrorKind;
  message: string;
  stack?: string;
  context: string;
  appVersion: string;
}

interface StorageLike {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
  removeItem(key: string): void;
}

function defaultStorage(): StorageLike | null {
  try {
    return (globalThis as { localStorage?: Storage }).localStorage ?? null;
  } catch {
    return null;
  }
}

let counter = 0;
function newEntryId(): string {
  counter += 1;
  return 'err-' + Date.now().toString(36) + '-' + counter.toString(36);
}

function messageOf(error: unknown): string {
  if (error instanceof Error) return error.message || error.name;
  if (typeof error === 'string') return error;
  try {
    return String(error);
  } catch {
    return 'Unknown error';
  }
}

function stackOf(error: unknown): string | undefined {
  if (error instanceof Error && typeof error.stack === 'string') {
    // A stack is a debugging trace, not a diary: keep the head,
    // which names the failure and the frames that matter.
    return error.stack.slice(0, 2000);
  }
  return undefined;
}

export class ErrorLog {
  private storage: StorageLike | null;

  constructor(storage: StorageLike | null = defaultStorage()) {
    this.storage = storage;
  }

  entries(): ErrorLogEntry[] {
    if (!this.storage) return [];
    try {
      const raw = this.storage.getItem(ERROR_LOG_KEY);
      if (!raw) return [];
      const parsed = JSON.parse(raw) as { entries?: unknown };
      if (!Array.isArray(parsed.entries)) return [];
      return parsed.entries.filter(
        (e): e is ErrorLogEntry =>
          typeof e === 'object' &&
          e !== null &&
          typeof (e as ErrorLogEntry).id === 'string' &&
          typeof (e as ErrorLogEntry).message === 'string',
      );
    } catch {
      return [];
    }
  }

  record(kind: ErrorKind, error: unknown, context: string): ErrorLogEntry {
    const entry: ErrorLogEntry = {
      id: newEntryId(),
      atISO: new Date().toISOString(),
      kind,
      message: messageOf(error),
      stack: stackOf(error),
      context,
      appVersion: APP_VERSION,
    };
    if (this.storage) {
      try {
        const next = [...this.entries(), entry].slice(-ERROR_LOG_CAP);
        this.storage.setItem(ERROR_LOG_KEY, JSON.stringify({ entries: next }));
      } catch {
        // A device that refuses storage keeps no log; recording an
        // error must never become an error of its own.
      }
    }
    return entry;
  }

  clear(): void {
    if (!this.storage) return;
    try {
      this.storage.removeItem(ERROR_LOG_KEY);
    } catch {
      // Nothing to clear on a device that refuses storage.
    }
  }

  /** The exportable form: the whole log as JSON text, newest last,
   *  exactly what the Settings export hands to the share sheet or
   *  clipboard and what feedback attaches when the traveler opts in. */
  exportText(): string {
    return JSON.stringify(
      { app: 'improv-itinerary', appVersion: APP_VERSION, entries: this.entries() },
      null,
      2,
    );
  }
}

// One log for the whole app: main.ts installs the global capture
// against it and the Settings screen reads the same instance.
let shared: ErrorLog | null = null;
export function getErrorLog(): ErrorLog {
  if (!shared) shared = new ErrorLog();
  return shared;
}

/** Where the app was, in one short line, for an entry's context. */
export function currentContext(): string {
  try {
    const hash = (globalThis as { location?: Location }).location?.hash ?? '';
    return hash ? 'route ' + hash : 'route (home)';
  } catch {
    return 'route unknown';
  }
}

/**
 * The error boundary: window level capture for anything the app's
 * own try/catch blocks miss. Installed once from main.ts before
 * boot. Returns an uninstaller (tests use it; the app never does).
 */
export function installErrorCapture(
  log: ErrorLog,
  target: {
    addEventListener(type: string, fn: (event: never) => void): void;
    removeEventListener(type: string, fn: (event: never) => void): void;
  } = globalThis as never,
): () => void {
  const onError = (event: { error?: unknown; message?: string }): void => {
    log.record('crash', event.error ?? event.message ?? 'Unknown error', currentContext());
  };
  const onRejection = (event: { reason?: unknown }): void => {
    log.record('rejection', event.reason ?? 'Unhandled rejection', currentContext());
  };
  target.addEventListener('error', onError as never);
  target.addEventListener('unhandledrejection', onRejection as never);
  return () => {
    target.removeEventListener('error', onError as never);
    target.removeEventListener('unhandledrejection', onRejection as never);
  };
}
