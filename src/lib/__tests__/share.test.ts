import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("html-to-image", () => ({
  toPng: vi.fn(async () => "data:image/png;base64,iVBORw0KGgo="),
}));

import { toPng } from "html-to-image";
import {
  REVOKE_DELAY_MS,
  RECEIPT_FILENAME,
  copyText,
  downloadBlob,
  isShareCancel,
  shareReceiptPng,
} from "../share";

const node = {} as HTMLElement;
const link = {
  href: "",
  download: "",
  click: vi.fn(),
  remove: vi.fn(),
};
const appendChild = vi.fn();
let revoke: ReturnType<typeof vi.spyOn>;

function stubNavigator(overrides: Record<string, unknown> = {}) {
  const navigatorStub = {
    canShare: vi.fn(() => true),
    share: vi.fn().mockResolvedValue(undefined),
    clipboard: { writeText: vi.fn().mockResolvedValue(undefined) },
    ...overrides,
  };
  vi.stubGlobal("navigator", navigatorStub);
  return navigatorStub;
}

function domException(name: string) {
  return Object.assign(new Error(name), { name });
}

beforeEach(() => {
  vi.clearAllMocks();
  vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
  vi.stubGlobal("document", {
    fonts: { ready: Promise.resolve() },
    createElement: vi.fn(() => link),
    body: { appendChild },
  });
  vi.spyOn(URL, "createObjectURL").mockReturnValue("blob:receipt");
  revoke = vi.spyOn(URL, "revokeObjectURL").mockImplementation(() => undefined);
});

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe("isShareCancel", () => {
  it("is true only for an AbortError", () => {
    expect(isShareCancel(domException("AbortError"))).toBe(true);
    expect(isShareCancel(domException("NotAllowedError"))).toBe(false);
    expect(isShareCancel(new Error("boom"))).toBe(false);
    expect(isShareCancel(null)).toBe(false);
    expect(isShareCancel("AbortError")).toBe(false);
  });
});

describe("downloadBlob", () => {
  it("saves the file under the receipt name", () => {
    downloadBlob(new Blob(["x"]));
    expect(link.download).toBe(RECEIPT_FILENAME);
    expect(link.href).toBe("blob:receipt");
    expect(appendChild).toHaveBeenCalledWith(link);
    expect(link.click).toHaveBeenCalledTimes(1);
    expect(link.remove).toHaveBeenCalledTimes(1);
  });

  it("revokes the object URL only after a delay", () => {
    downloadBlob(new Blob(["x"]));
    expect(revoke).not.toHaveBeenCalled();

    vi.advanceTimersByTime(REVOKE_DELAY_MS - 1);
    expect(revoke).not.toHaveBeenCalled();

    vi.advanceTimersByTime(1);
    expect(revoke).toHaveBeenCalledWith("blob:receipt");
  });
});

describe("shareReceiptPng", () => {
  it("captures the settled card with the paper animation switched off", async () => {
    stubNavigator();
    await shareReceiptPng(node, "Called it.");
    expect(toPng).toHaveBeenCalledWith(
      node,
      expect.objectContaining({
        pixelRatio: 3,
        style: { animation: "none", transform: "none" },
      }),
    );
  });

  it("shares the PNG and caption through the native sheet when it can", async () => {
    const nav = stubNavigator();
    await expect(shareReceiptPng(node, "Called it.")).resolves.toBe("shared");
    expect(nav.share).toHaveBeenCalledTimes(1);
    const payload = nav.share.mock.calls[0][0] as { text: string; files: File[] };
    expect(payload.text).toBe("Called it.");
    expect(payload.files[0].name).toBe(RECEIPT_FILENAME);
    expect(link.click).not.toHaveBeenCalled();
  });

  it("stays silent when the fan closes the share sheet", async () => {
    const nav = stubNavigator({
      share: vi.fn().mockRejectedValue(domException("AbortError")),
    });
    await expect(shareReceiptPng(node, "Called it.")).resolves.toBe("cancelled");
    expect(nav.share).toHaveBeenCalledTimes(1);
    expect(link.click).not.toHaveBeenCalled();
  });

  it("downloads the PNG when the browser cannot share files", async () => {
    stubNavigator({ canShare: undefined });
    await expect(shareReceiptPng(node, "Called it.")).resolves.toBe("downloaded");
    expect(link.click).toHaveBeenCalledTimes(1);
  });

  it("downloads the PNG when canShare says no", async () => {
    const nav = stubNavigator({ canShare: vi.fn(() => false) });
    await expect(shareReceiptPng(node, "Called it.")).resolves.toBe("downloaded");
    expect(nav.share).not.toHaveBeenCalled();
  });

  it("falls back to a download when the native share fails for another reason", async () => {
    stubNavigator({
      share: vi.fn().mockRejectedValue(domException("NotAllowedError")),
    });
    await expect(shareReceiptPng(node, "Called it.")).resolves.toBe("downloaded");
    expect(link.click).toHaveBeenCalledTimes(1);
  });
});

describe("copyText", () => {
  it("reports whether the clipboard accepted the text", async () => {
    const nav = stubNavigator();
    await expect(copyText("hello")).resolves.toBe(true);
    expect(nav.clipboard.writeText).toHaveBeenCalledWith("hello");

    stubNavigator({
      clipboard: { writeText: vi.fn().mockRejectedValue(new Error("denied")) },
    });
    await expect(copyText("hello")).resolves.toBe(false);
  });
});
