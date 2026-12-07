// share.ts: one share helper for the fleet. Native share sheet first,
// Web Share API second, clipboard last, so a share action never dead
// ends. Returns the channel used so callers can show the right toast.
// A cancelled share sheet is a quiet "cancelled", never an error, and a
// failed channel falls through to the next; the last channel reports
// "none" instead of throwing.

import { Capacitor } from "@capacitor/core";
import { Share } from "@capacitor/share";

export type ShareChannel = "native" | "web-share" | "clipboard" | "cancelled" | "none";

export interface ShareTextInput {
  title?: string;
  text: string;
  url?: string;
  dialogTitle?: string;
}

function combinedText(input: ShareTextInput): string {
  return input.url ? `${input.text}\n${input.url}` : input.text;
}

function isCancel(e: unknown): boolean {
  if (!e || typeof e !== "object") return false;
  const err = e as { name?: string; message?: string };
  return err.name === "AbortError" || /cancel/i.test(err.message ?? "");
}

async function viaClipboard(text: string): Promise<ShareChannel> {
  return (await copyToClipboard(text)) ? "clipboard" : "none";
}

export async function shareText(
  input: ShareTextInput,
): Promise<ShareChannel> {
  if (Capacitor.isNativePlatform()) {
    try {
      await Share.share({
        title: input.title,
        text: input.text,
        url: input.url,
        dialogTitle: input.dialogTitle,
      });
      return "native";
    } catch (e) {
      if (isCancel(e)) return "cancelled";
    }
  } else if (typeof navigator !== "undefined" && "share" in navigator) {
    try {
      await navigator.share({
        title: input.title,
        text: input.text,
        url: input.url,
      });
      return "web-share";
    } catch (e) {
      if (isCancel(e)) return "cancelled";
    }
  }
  return viaClipboard(combinedText(input));
}

export interface ShareFileInput extends ShareTextInput {
  /** A file path the native share sheet can attach (see shareBlobFile). */
  filePath?: string;
  /** A file for the web share sheet, where the browser can share files. */
  file?: File;
  /** Raw content to hand to the clipboard fallback instead of the text. */
  clipboardText?: string;
}

export async function shareFile(
  input: ShareFileInput,
): Promise<ShareChannel> {
  if (Capacitor.isNativePlatform()) {
    try {
      await Share.share({
        title: input.title,
        text: input.text,
        url: input.url,
        files: input.filePath ? [input.filePath] : undefined,
        dialogTitle: input.dialogTitle,
      });
      return "native";
    } catch (e) {
      if (isCancel(e)) return "cancelled";
    }
  } else if (typeof navigator !== "undefined" && "share" in navigator) {
    try {
      const data: ShareData = { title: input.title, text: input.text, url: input.url };
      // Attach the file only where the browser says it can share one.
      if (input.file && typeof navigator.canShare === "function" && navigator.canShare({ files: [input.file] })) {
        data.files = [input.file];
      }
      await navigator.share(data);
      return "web-share";
    } catch (e) {
      if (isCancel(e)) return "cancelled";
    }
  }
  return viaClipboard(input.clipboardText ?? combinedText(input));
}

/**
 * Share an in memory blob (a cards.ts PNG, usually). Writing blobs to
 * a shareable file needs the filesystem plugin, which this package
 * deliberately does not depend on: the app passes its own writer and
 * this helper stays identical across the fleet.
 */
export async function shareBlobFile(
  blob: Blob,
  fileName: string,
  input: ShareTextInput,
  writeTempFile: (blob: Blob, fileName: string) => Promise<string>,
): Promise<ShareChannel> {
  if (Capacitor.isNativePlatform()) {
    const filePath = await writeTempFile(blob, fileName);
    return shareFile({ ...input, filePath });
  }
  let file: File | undefined;
  try {
    file = new File([blob], fileName, { type: blob.type });
  } catch {
    file = undefined;
  }
  return shareFile({ ...input, file });
}

/** Copies text. Returns false, never throws, where no clipboard exists. */
export async function copyToClipboard(text: string): Promise<boolean> {
  if (
    typeof navigator !== "undefined" &&
    navigator.clipboard &&
    typeof navigator.clipboard.writeText === "function"
  ) {
    try {
      await navigator.clipboard.writeText(text);
      return true;
    } catch {
      return false;
    }
  }
  return false;
}
