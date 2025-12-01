import { resolvePDFJS } from "pdfjs-serverless";

export async function extractTextFromPDF(
  pdfBuffer: ArrayBuffer
): Promise<string> {
  try {
    const PDFJS = await resolvePDFJS();
    const { getDocument } = PDFJS;

    const document = await getDocument({ data: pdfBuffer }).promise;
    const numPages = document.numPages;
    const textParts: string[] = [];

    // Extract text from all pages
    for (let pageNum = 1; pageNum <= numPages; pageNum++) {
      const page = await document.getPage(pageNum);
      const textContent = await page.getTextContent();
      const pageText = textContent.items
        .map((item: { str?: string }) => item.str || "")
        .join(" ");
      textParts.push(pageText);
    }

    return textParts.join("\n\n");
  } catch (error) {
    console.error("PDF parsing error:", error);
    throw new Error(
      `Failed to parse PDF: ${error instanceof Error ? error.message : String(error)}`
    );
  }
}

export async function extractMetadataFromPDF(pdfBuffer: ArrayBuffer) {
  try {
    const PDFJS = await resolvePDFJS();
    const { getDocument } = PDFJS;

    const document = await getDocument({ data: pdfBuffer }).promise;
    const metadata = await document.getMetadata();
    const numPages = document.numPages;

    return {
      numpages: numPages,
      info: metadata.info || {},
      metadata: metadata.metadata || {}
    };
  } catch (error) {
    console.error("Metadata extraction error:", error);
    return null;
  }
}
