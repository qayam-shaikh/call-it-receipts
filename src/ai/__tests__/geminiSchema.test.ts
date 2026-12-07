import { describe, expect, it } from "vitest";
import { GEMINI_PARSE_TOOLS, toGeminiSchema } from "../geminiSchema";
import { PARSE_TOOLS } from "../parsePrompt";

function collectKeys(value: unknown, key: string, found: string[] = []): string[] {
  if (Array.isArray(value)) {
    for (const item of value) collectKeys(item, key, found);
  } else if (value && typeof value === "object") {
    for (const [entryKey, entryValue] of Object.entries(value)) {
      if (entryKey === key && typeof entryValue === "string") {
        found.push(entryValue);
      }
      collectKeys(entryValue, key, found);
    }
  }
  return found;
}

describe("Gemini schema conversion", () => {
  const claimParameters = PARSE_TOOLS[0].function.parameters;
  const converted = toGeminiSchema(claimParameters) as Record<string, unknown>;

  it("uppercases types and drops additionalProperties", () => {
    const types = collectKeys(converted, "type");
    expect(types.every((type) => type === type.toUpperCase())).toBe(true);
    expect(collectKeys(converted, "additionalProperties")).toEqual([]);
    expect(collectKeys(converted, "anyOf")).toEqual([]);
    expect(collectKeys(converted, "oneOf")).toEqual([]);
  });

  it("converts the anyOf target into a string field", () => {
    const claim = (converted.properties as Record<string, unknown>)
      .claim as Record<string, unknown>;
    const target = (claim.properties as Record<string, unknown>).target as Record<
      string,
      unknown
    >;
    expect(target.type).toBe("STRING");
    expect(target.description).toContain("winning team name");
  });

  it("merges the window.end union into one object with only type required", () => {
    const claim = (converted.properties as Record<string, unknown>)
      .claim as Record<string, unknown>;
    const window = (claim.properties as Record<string, unknown>).window as Record<
      string,
      unknown
    >;
    const end = (window.properties as Record<string, unknown>).end as Record<
      string,
      unknown
    >;

    expect(end.type).toBe("OBJECT");
    expect(end.required).toEqual(["type"]);
    expect(Object.keys(end.properties as object).sort()).toEqual([
      "batter",
      "innings",
      "n",
      "over",
      "type",
    ]);
    expect(
      ((end.properties as Record<string, Record<string, unknown>>).type.enum),
    ).toEqual([
      "OVER_END",
      "BALLS",
      "INNINGS_END",
      "BATTER_OUT",
      "MATCH_END",
    ]);
  });

  it("keeps both function declarations and their names", () => {
    expect(GEMINI_PARSE_TOOLS).toHaveLength(1);
    const names = GEMINI_PARSE_TOOLS[0].functionDeclarations.map(
      (declaration) => declaration.name,
    );
    expect(names).toEqual(["submit_claim", "reject_claim"]);
  });
});
