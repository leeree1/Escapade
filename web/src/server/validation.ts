import type { z } from "zod";

/** Zamienia błędy zod na czytelną listę "pole: komunikat" dla odpowiedzi 400. */
export function formatIssues(error: z.ZodError): string[] {
  return error.issues.map((issue) => {
    const path = issue.path.join(".");
    return path ? `${path}: ${issue.message}` : issue.message;
  });
}
