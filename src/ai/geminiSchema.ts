import type { Tool } from "@mistralai/mistralai/models/components";
import { PARSE_TOOLS } from "./parsePrompt";

/**
 * Gemini's REST function-declaration schema is an OpenAPI subset: types are
 * uppercase, `additionalProperties` is not supported and unions are awkward.
 * This converts the single Mistral tool source into the Gemini shape so both
 * providers stay in sync.
 */
type JsonSchema = Record<string, unknown>;

function isObjectSchema(value: unknown): value is JsonSchema {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function mergeObjectVariants(variants: unknown[]): JsonSchema | null {
  if (variants.length === 0 || !variants.every(isObjectSchema)) return null;

  const properties: Record<string, unknown> = {};
  const requiredIntersection = new Set<string>(
    Array.isArray(variants[0].required)
      ? (variants[0].required as string[])
      : [],
  );

  for (const variant of variants as JsonSchema[]) {
    if (!isObjectSchema(variant.properties)) return null;
    for (const [key, value] of Object.entries(variant.properties)) {
      if (properties[key] === undefined) {
        properties[key] = toGeminiSchema(value);
      } else if (
        key === "type" &&
        isObjectSchema(properties[key]) &&
        isObjectSchema(value)
      ) {
        const existing = properties[key] as JsonSchema;
        const existingEnums = Array.isArray(existing.enum) ? existing.enum : [];
        const variantEnums = Array.isArray(value.enum) ? value.enum : [];
        existing.enum = [...new Set([...existingEnums, ...variantEnums])];
      }
    }
    const required = new Set(
      Array.isArray(variant.required) ? (variant.required as string[]) : [],
    );
    for (const key of requiredIntersection) {
      if (!required.has(key)) requiredIntersection.delete(key);
    }
  }

  return {
    type: "OBJECT",
    properties,
    ...(requiredIntersection.size > 0
      ? { required: [...requiredIntersection] }
      : {}),
  };
}

export function toGeminiSchema(schema: unknown): unknown {
  if (Array.isArray(schema)) return schema.map(toGeminiSchema);
  if (!isObjectSchema(schema)) return schema;

  const {
    type,
    properties,
    items,
    required,
    enum: enumValues,
    anyOf,
    oneOf,
    additionalProperties: _ignored,
    ...rest
  } = schema;

  const out: JsonSchema = { ...rest };
  if (typeof type === "string") out.type = type.toUpperCase();

  if (isObjectSchema(properties)) {
    out.properties = Object.fromEntries(
      Object.entries(properties).map(([key, value]) => [
        key,
        toGeminiSchema(value),
      ]),
    );
  }
  if (items !== undefined) out.items = toGeminiSchema(items);
  if (Array.isArray(required)) out.required = required;
  if (Array.isArray(enumValues)) out.enum = enumValues.map(String);

  if (Array.isArray(oneOf)) {
    const merged = mergeObjectVariants(oneOf);
    if (merged) {
      out.type = "OBJECT";
      out.properties = merged.properties;
      out.required = merged.required;
    } else {
      out.type = "STRING";
    }
  } else if (Array.isArray(anyOf)) {
    // Only `target` uses anyOf (integer or team name). Gemini accepts a plain
    // string; the adapter converts numeric-looking strings back to numbers.
    out.type = "STRING";
  }

  return out;
}

export interface GeminiFunctionDeclaration {
  name: string;
  description?: string;
  parameters: unknown;
}

export const GEMINI_PARSE_TOOLS: {
  functionDeclarations: GeminiFunctionDeclaration[];
}[] = [
  {
    functionDeclarations: PARSE_TOOLS.map((tool: Tool) => ({
      name: tool.function.name,
      description: tool.function.description,
      parameters: toGeminiSchema(tool.function.parameters),
    })),
  },
];
