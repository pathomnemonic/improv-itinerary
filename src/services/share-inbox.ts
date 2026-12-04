// The native share inbox, behind a seam. The Web Share Target (the
// manifest entry) only carries text and links, so files and images
// shared from other apps arrive through the native share extension
// instead: on iOS the extension copies them into the App Group
// container, on Android the activity copies the SEND intent's streams
// into the app's files, and both leave a small manifest behind. The
// ShareInbox plugin (app local, both projects) hands the manifest to
// this service once and clears it: takeShared is a drain, never a
// peek, so a share is offered once, on the arrival that follows it.
//
// Text bearing files (a saved booking email, a calendar file, plain
// text) are read as text by the share view and run through the same
// parser as a paste. Other files arrive as File objects and are
// named in the view; nothing is added to any trip by the drain.

export interface NativeShare {
  kind: 'text' | 'url' | 'file';
  text?: string;
  url?: string;
  file?: File;
}

interface InboxItem {
  kind: string;
  text?: string;
  url?: string;
  name?: string;
  mimeType?: string;
  base64?: string;
}

interface ShareInboxPort {
  takeShared(): Promise<{ items: InboxItem[] }>;
}

function pluginPort(): ShareInboxPort | undefined {
  const cap = (globalThis as { Capacitor?: { Plugins?: Record<string, unknown> } }).Capacitor;
  const p = cap?.Plugins?.['ShareInbox'] as ShareInboxPort | undefined;
  return p && typeof p.takeShared === 'function' ? p : undefined;
}

function fileFromBase64(name: string, mimeType: string, base64: string): File {
  const bin = atob(base64);
  const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
  return new File([bytes], name, { type: mimeType || 'application/octet-stream' });
}

/** Drains the native share inbox; empty everywhere the plugin is absent. */
export async function takeNativeShares(port?: ShareInboxPort): Promise<NativeShare[]> {
  const p = port ?? pluginPort();
  if (!p) return [];
  let items: InboxItem[] = [];
  try {
    items = (await p.takeShared())?.items ?? [];
  } catch {
    return [];
  }
  const out: NativeShare[] = [];
  for (const item of items) {
    if (item.kind === 'text' && item.text) out.push({ kind: 'text', text: item.text });
    else if (item.kind === 'url' && item.url) out.push({ kind: 'url', url: item.url });
    else if (item.kind === 'file' && typeof item.base64 === 'string') {
      out.push({
        kind: 'file',
        file: fileFromBase64(item.name ?? 'shared-file', item.mimeType ?? '', item.base64),
      });
    }
  }
  return out;
}

const TEXT_FILE_EXTENSIONS = ['.txt', '.eml', '.ics', '.json', '.csv', '.md'];

/**
 * A shared file whose bytes are text the parser can read: a saved
 * booking email, a calendar file, a text itinerary. Images and PDFs
 * are not guessed at here.
 */
export function isTextLikeShareFile(file: File): boolean {
  const type = (file.type || '').toLowerCase();
  if (type.startsWith('text/') || type === 'message/rfc822' || type === 'application/json') return true;
  const name = (file.name || '').toLowerCase();
  return TEXT_FILE_EXTENSIONS.some((ext) => name.endsWith(ext));
}
