export async function generateEmbedding(
	text: string,
	aiBinding: any
): Promise<number[]> {
	if (!aiBinding) {
		throw new Error("AI binding is required for embeddings. Cloudflare Workers AI is still needed for embeddings as Anthropic does not provide an embeddings API.");
	}
	
	// Truncate text to 5000 characters to stay within model limits
	const truncatedText = text.slice(0, 5000);

	const result = await aiBinding.run("@cf/baai/bge-base-en-v1.5", {
		text: [truncatedText],
	});

	return result.data[0];
}

export async function chunkText(
	text: string,
	chunkSize: number = 1000
): Promise<string[]> {
	const chunks: string[] = [];
	const words = text.split(/\s+/);

	let currentChunk: string[] = [];
	let currentLength = 0;

	for (const word of words) {
		if (currentLength + word.length > chunkSize && currentChunk.length > 0) {
			chunks.push(currentChunk.join(" "));
			currentChunk = [];
			currentLength = 0;
		}
		currentChunk.push(word);
		currentLength += word.length + 1;
	}

	if (currentChunk.length > 0) {
		chunks.push(currentChunk.join(" "));
	}

	return chunks;
}

