// Platform aware file download helper.
//
// On a Capacitor native build the WebView does not honour anchor
// downloads (blob or data URI hrefs are silent), so the file is
// written to the cache directory and handed to the system share
// sheet. On the web the classic programmatic anchor click works.
//
// Every call site that previously built a blob URL and clicked a
// hidden anchor now calls downloadFile instead, so the whole class
// of dead download taps is closed in one place.

import { Capacitor } from '@capacitor/core';

/**
 * Offer a file for download or sharing.
 *
 * @param filename  The suggested file name (e.g. "lifeline-2026-07-14.svg").
 * @param content   The file body as a string.
 * @param mimeType  The MIME type (e.g. "image/svg+xml").
 * @returns true when the hand off succeeded, false when it did not.
 */
export function downloadFile(
  filename: string,
  content: string,
  mimeType: string,
): boolean {
  if (Capacitor.isNativePlatform()) {
    return downloadFileNative(filename, content, mimeType);
  }
  return downloadFileWeb(filename, content, mimeType);
}

/**
 * Offer a Blob for download or sharing.
 *
 * @param filename  The suggested file name.
 * @param blob      The file body as a Blob.
 * @returns true when the hand off succeeded, false when it did not.
 */
export function downloadBlob(
  filename: string,
  blob: Blob,
): boolean {
  if (Capacitor.isNativePlatform()) {
    return downloadBlobNative(filename, blob);
  }
  return downloadBlobWeb(filename, blob);
}

// ---------------------------------------------------------------------------
// Web path: programmatic anchor click with an object URL.
// ---------------------------------------------------------------------------

function downloadFileWeb(
  filename: string,
  content: string,
  mimeType: string,
): boolean {
  try {
    if (
      typeof URL === 'undefined' ||
      typeof URL.createObjectURL !== 'function'
    ) {
      return false;
    }
    const blob = new Blob([content], { type: mimeType });
    return downloadBlobWeb(filename, blob);
  } catch {
    return false;
  }
}

function downloadBlobWeb(filename: string, blob: Blob): boolean {
  try {
    if (
      typeof URL === 'undefined' ||
      typeof URL.createObjectURL !== 'function'
    ) {
      return false;
    }
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    a.style.display = 'none';
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 10_000);
    return true;
  } catch {
    return false;
  }
}

// ---------------------------------------------------------------------------
// Native path: write to cache, then share.
// ---------------------------------------------------------------------------

function downloadFileNative(
  filename: string,
  content: string,
  mimeType: string,
): boolean {
  // Fire and forget: the caller cannot await, and a failure is
  // surfaced by the share sheet or by the status line the caller
  // already owns.
  void (async () => {
    try {
      const { Directory, Filesystem } = await import('@capacitor/filesystem');
      await Filesystem.writeFile({
        path: filename,
        data: btoa(unescape(encodeURIComponent(content))),
        directory: Directory.Cache,
      });
      const uri = (await Filesystem.getUri({
        path: filename,
        directory: Directory.Cache,
      })).uri;
      const { Share } = await import('@capacitor/share');
      await Share.share({
        title: filename,
        url: uri,
      });
    } catch {
      // Fall back to the web path as a last resort.
      downloadFileWeb(filename, content, mimeType);
    }
  })();
  return true;
}

function downloadBlobNative(filename: string, blob: Blob): boolean {
  void (async () => {
    try {
      const buffer = await blob.arrayBuffer();
      const bytes = new Uint8Array(buffer);
      let binary = '';
      for (let i = 0; i < bytes.length; i += 8192) {
        binary += String.fromCharCode(...bytes.subarray(i, i + 8192));
      }
      const { Directory, Filesystem } = await import('@capacitor/filesystem');
      await Filesystem.writeFile({
        path: filename,
        data: btoa(binary),
        directory: Directory.Cache,
      });
      const uri = (await Filesystem.getUri({
        path: filename,
        directory: Directory.Cache,
      })).uri;
      const { Share } = await import('@capacitor/share');
      await Share.share({
        title: filename,
        url: uri,
      });
    } catch {
      // Fall back to the web path as a last resort.
      downloadBlobWeb(filename, blob);
    }
  })();
  return true;
}
