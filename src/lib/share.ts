/** Receipt PNG export and share (DESIGN §12.2). Browser-only. */

export const RECEIPT_FILENAME = "call-it-receipt.png";

/** Keep the blob URL alive long enough for the browser to start the save. */
export const REVOKE_DELAY_MS = 10_000;

export type ShareOutcome = "shared" | "downloaded" | "cancelled";

/** The fan closed the native share sheet: not an error, say nothing. */
export function isShareCancel(error: unknown): boolean {
  return (
    typeof error === "object" &&
    error !== null &&
    (error as { name?: unknown }).name === "AbortError"
  );
}

export async function exportReceiptPng(node: HTMLElement): Promise<Blob> {
  await document.fonts.ready;
  const { toPng } = await import("html-to-image");
  const dataUrl = await toPng(node, {
    pixelRatio: 3,
    cacheBust: true,
    // The paper slides in with a CSS animation. Capture the settled card, not
    // whatever frame the animation is on when the fan taps Share.
    style: { animation: "none", transform: "none" },
  });
  const response = await fetch(dataUrl);
  return response.blob();
}

export function downloadBlob(blob: Blob, filename = RECEIPT_FILENAME): void {
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  link.remove();
  // Revoking straight after click() can cancel the download in some browsers.
  setTimeout(() => URL.revokeObjectURL(url), REVOKE_DELAY_MS);
}

export async function downloadReceiptPng(node: HTMLElement): Promise<void> {
  downloadBlob(await exportReceiptPng(node));
}

/**
 * Native share with the PNG when the browser can; otherwise (or if the share
 * itself fails) download the PNG. A cancelled share sheet returns "cancelled".
 */
export async function shareReceiptPng(
  node: HTMLElement,
  caption: string,
): Promise<ShareOutcome> {
  const blob = await exportReceiptPng(node);
  const file = new File([blob], RECEIPT_FILENAME, { type: "image/png" });
  if (
    typeof navigator.canShare === "function" &&
    navigator.canShare({ files: [file] })
  ) {
    try {
      await navigator.share({ files: [file], text: caption });
      return "shared";
    } catch (error) {
      if (isShareCancel(error)) return "cancelled";
      // Any other failure (for example the tap's permission expired while the
      // PNG rendered): fall back to a download instead of showing an error.
    }
  }
  downloadBlob(blob);
  return "downloaded";
}

export async function copyText(text: string): Promise<boolean> {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    return false;
  }
}
