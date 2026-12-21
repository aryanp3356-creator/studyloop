import { NextResponse } from "next/server";
import { extractTextFromPdfBuffer, PdfExtractionError } from "@/lib/pdf";

export async function POST(req: Request) {
  try {
    const formData = await req.formData();
    const file = formData.get("file");

    if (!file || !(file instanceof File)) {
      return NextResponse.json(
        { error: "No PDF file was uploaded.", code: "NO_FILE" },
        { status: 400 }
      );
    }

    const arrayBuffer = await file.arrayBuffer();
    const result = await extractTextFromPdfBuffer(new Uint8Array(arrayBuffer));

    return NextResponse.json({
      fileName: file.name,
      ...result,
    });
  } catch (err) {
    if (err instanceof PdfExtractionError) {
      return NextResponse.json(
        { error: err.message, code: err.code },
        { status: err.statusCode }
      );
    }
    return NextResponse.json(
      {
        error:
          err instanceof Error
            ? err.message
            : "Unexpected failure extracting PDF text.",
        code: "UNKNOWN_PDF_ERROR",
      },
      { status: 500 }
    );
  }
}
