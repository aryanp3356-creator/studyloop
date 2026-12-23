import { expect, it } from "vitest";
import { verifiedCitations } from "../llm";

it("accepts only quotations found on the stated page, allowing line wraps", () => {
  const notes = "[Page 1] Cells divide.\n[Page 2] DNA\n carries information.";
  const valid = { sourceQuote: "DNA carries information.", pageNumber: 2 };
  expect(verifiedCitations(notes, [
    valid,
    { ...valid, pageNumber: 1 },
    { ...valid, sourceQuote: "DNA creates information." },
    { ...valid, sourceQuote: "   " },
    { ...valid, sourceQuote: "divide. DNA" },
  ])).toEqual([valid]);
});

it("uses page one for plain notes", () => {
  const draft = { sourceQuote: "Ribosomes build proteins.", pageNumber: 1 };
  expect(verifiedCitations(draft.sourceQuote, [draft])).toEqual([draft]);
});
