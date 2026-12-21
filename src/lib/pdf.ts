import { extractText } from "unpdf";

export const MAX_PDF_BYTES = 10 * 1024 * 1024; // 10 MB

export type PdfErrorCode =
  | "EMPTY_FILE"
  | "FILE_TOO_LARGE"
  | "INVALID_PDF"
  | "EMPTY_PDF"
  | "SCANNED_PDF";

export class PdfExtractionError extends Error {
  code: PdfErrorCode;
  statusCode: number;

  constructor(code: PdfErrorCode, message: string, statusCode = 400) {
    super(message);
    this.name = "PdfExtractionError";
    this.code = code;
    this.statusCode = statusCode;
  }
}

export interface ExtractedPdfPage {
  pageNumber: number;
  text: string;
}

export interface PdfExtractionResult {
  totalPages: number;
  pages: ExtractedPdfPage[];
  formattedText: string;
  charCount: number;
}

export async function extractTextFromPdfBuffer(
  buffer: Uint8Array
): Promise<PdfExtractionResult> {
  if (buffer.byteLength === 0) {
    throw new PdfExtractionError(
      "EMPTY_FILE",
      "The uploaded file is empty (0 bytes)."
    );
  }

  if (buffer.byteLength > MAX_PDF_BYTES) {
    throw new PdfExtractionError(
      "FILE_TOO_LARGE",
      `PDF exceeds the ${Math.round(MAX_PDF_BYTES / (1024 * 1024))} MB upload limit. Please split the document or paste the relevant section.`,
      413
    );
  }

  // Verify %PDF header magic bytes (allowing small leading whitespace)
  const headerProbe = new TextDecoder("ascii").decode(buffer.subarray(0, 16));
  if (!headerProbe.includes("%PDF-")) {
    throw new PdfExtractionError(
      "INVALID_PDF",
      "This file does not appear to be a valid PDF document."
    );
  }

  let totalPages = 0;
  let pageTexts: string[] = [];

  try {
    const result = await extractText(buffer, { mergePages: false });
    totalPages = result.totalPages;
    pageTexts = Array.isArray(result.text)
      ? result.text
      : [String(result.text ?? "")];
  } catch (err) {
    const detail = err instanceof Error ? err.message : "Unknown parser error";
    throw new PdfExtractionError(
      "INVALID_PDF",
      `Could not parse PDF (${detail}). It may be encrypted, password-protected, or corrupted.`
    );
  }

  if (totalPages === 0 || pageTexts.length === 0) {
    throw new PdfExtractionError(
      "EMPTY_PDF",
      "This PDF contains 0 readable pages."
    );
  }

  const pages: ExtractedPdfPage[] = pageTexts.map((raw, idx) => ({
    pageNumber: idx + 1,
    text: raw.replace(/\r\n/g, "\n").replace(/[ \t]+/g, " ").trim(),
  }));

  const nonWhitespaceChars = pages.reduce(
    (sum, p) => sum + p.text.replace(/\s+/g, "").length,
    0
  );

  if (nonWhitespaceChars < 40) {
    throw new PdfExtractionError(
      "SCANNED_PDF",
      `No selectable text was found across ${totalPages} page(s). This PDF appears to contain scanned images — please run OCR or paste your lecture notes directly.`
    );
  }

  const formattedText = pages
    .filter((p) => p.text.length > 0)
    .map((p) => `[Page ${p.pageNumber}]\n${p.text}`)
    .join("\n\n");

  return {
    totalPages,
    pages,
    formattedText,
    charCount: nonWhitespaceChars,
  };
}
