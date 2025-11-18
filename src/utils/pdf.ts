import { PDFParse } from "pdf-parse";

export async function extractTextFromPDF(
	pdfBuffer: ArrayBuffer
): Promise<string> {
	try {
		const parser = new PDFParse({ data: pdfBuffer });
		const textResult = await parser.getText();
		await parser.destroy();
		return textResult.text;
	} catch (error) {
		console.error("PDF parsing error:", error);
		throw new Error(
			`Failed to parse PDF: ${error instanceof Error ? error.message : String(error)}`
		);
	}
}

export async function extractMetadataFromPDF(pdfBuffer: ArrayBuffer) {
	try {
		const parser = new PDFParse({ data: pdfBuffer });
		const infoResult = await parser.getInfo();
		const textResult = await parser.getText();
		await parser.destroy();
		return {
			numpages: textResult.total,
			info: infoResult.info,
			metadata: infoResult.metadata,
		};
	} catch (error) {
		console.error("Metadata extraction error:", error);
		return null;
	}
}

