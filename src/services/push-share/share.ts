// share.ts: one share helper for the fleet. Native share sheet first,
// Web Share API second, clipboard last, so a share action never dead
// ends. Returns the channel used so callers can show the right toast.

import { Capacitor } from "@capacitor/core";
import { Share } from "@capacitor/share";

export type ShareChannel = "native" | "web-share" | "clipboard";

export interface ShareTextInput {
  title?: string;
  text: string;
  url?: string;
  dialogTitle?: string;
}

function combinedText(input: ShareTextInput): string {
  return input.url ? `${input.text}\n${input.url}` : input.text;
}

export async function shareText(
  input: ShareTextInput,
): Promise<ShareChannel> {
  if (Capacitor.isNativePlatform()) {
    await Share.share({
      title: input.title,
      text: input.text,
      url: input.url,
      dialogTitle: input.dialogTitle,
    });
    return "native";
  }
  if (typeof navigator !== "undefined" && "share" in navigator) {
    await navigator.share({
      title: input.title,
      text: input.text,
      url: input.url,
    });
    return "web-share";
  }
  await copyToClipboard(combinedText(input));
  return "clipboard";
}

export interface ShareFileInput extends ShareTextInput {
  /** A file path the native share sheet can attach (see shareBlobFile). */
  filePath?: string;
  /** Raw content to hand to the clipboard fallback instead of the text. */
  clipboardText?: string;
}

export async function shareFile(
  input: ShareFileInput,
): Promise<ShareChannel> {
  if (Capacitor.isNativePlatform()) {
    await Share.share({
      title: input.title,
      text: input.text,
      url: input.url,
      files: input.filePath ? [input.filePath] : undefined,
      dialogTitle: input.dialogTitle,
    });
    return "native";
  }
  if (typeof navigator !== "undefined" && "share" in navigator) {
    await navigator.share({
      title: input.title,
      text: input.text,
      url: input.url,
    });
    return "web-share";
  }
  await copyToClipboard(input.clipboardText ?? combinedText(input));
  return "clipboard";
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
  return shareText(input);
}

export async function copyToClipboard(text: string): Promise<void> {
  if (
    typeof navigator !== "undefined" &&
    navigator.clipboard &&
    typeof navigator.clipboard.writeText === "function"
  ) {
    await navigator.clipboard.writeText(text);
    return;
  }
  throw new Error("no share or clipboard channel is available here");
}
