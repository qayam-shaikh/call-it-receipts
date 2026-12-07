import type { ZodError } from "zod";

/** Render zod issues consistently wherever a user-safe validation error is needed. */
export function formatZodError(error: ZodError): string {
  return error.issues
    .map((issue) =>
      issue.path.length > 0
        ? `${issue.path.join(".")}: ${issue.message}`
        : issue.message,
    )
    .join("; ");
}
