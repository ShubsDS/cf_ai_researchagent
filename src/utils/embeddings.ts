export async function generateEmbedding(
  text: string,
  aiBinding: any
): Promise<number[]> {
  if (!aiBinding) {
    throw new Error(
      "AI binding is required for embeddings. Cloudflare Workers AI is still needed for embeddings as Anthropic does not provide an embeddings API."
    );
  }

  if (!text || text.trim().length === 0) {
    throw new Error("Text cannot be empty for embedding generation");
  }

  // Truncate text to 5000 characters to stay within model limits
  const truncatedText = text.slice(0, 5000);

  try {
    const result = await aiBinding.run("@cf/baai/bge-base-en-v1.5", {
      text: [truncatedText]
    });

    if (!result || !result.data || !result.data[0]) {
      throw new Error("Invalid embedding response format");
    }

    const embedding = result.data[0];

    if (!Array.isArray(embedding) || embedding.length === 0) {
      throw new Error("Embedding is not a valid array");
    }

    return embedding;
  } catch (error) {
    console.error("Error generating embedding:", error);
    throw new Error(
      `Failed to generate embedding: ${error instanceof Error ? error.message : String(error)}`
    );
  }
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
