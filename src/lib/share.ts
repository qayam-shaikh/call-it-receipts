export async function exportReceiptPng(node: HTMLElement): Promise<Blob> {
  await document.fonts.ready;
  const { toPng } = await import("html-to-image");
  const dataUrl = await toPng(node, {
    pixelRatio: 3,
    cacheBust: true,
  });
  const response = await fetch(dataUrl);
  return response.blob();
}

export async function shareReceiptPng(
  node: HTMLElement,
  caption: string,
): Promise<"shared" | "downloaded" | "copy"> {
  const blob = await exportReceiptPng(node);
  const file = new File([blob], "call-it-receipt.png", { type: "image/png" });
  if (
    typeof navigator.canShare === "function" &&
    navigator.canShare({ files: [file] })
  ) {
    await navigator.share({ files: [file], text: caption });
    return "shared";
  }
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = "call-it-receipt.png";
  link.click();
  URL.revokeObjectURL(url);
  return "downloaded";
}
