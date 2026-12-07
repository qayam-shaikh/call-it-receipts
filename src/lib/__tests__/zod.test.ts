import { z } from "zod";
import { describe, expect, it } from "vitest";
import { formatZodError } from "../zod";

describe("formatZodError", () => {
  it("includes paths when present and keeps root issues readable", () => {
    const schema = z
      .object({ count: z.number().int().positive() })
      .superRefine((_value, context) => {
        context.addIssue({ code: "custom", message: "Root rule failed." });
      });
    const result = schema.safeParse({ count: 0 });

    expect(result.success).toBe(false);
    if (!result.success) {
      expect(formatZodError(result.error)).toBe(
        "count: Too small: expected number to be >0; Root rule failed.",
      );
    }
  });
});
