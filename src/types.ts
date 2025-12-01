export interface Paper {
  id: string;
  title: string;
  authors: string[];
  year: number;
  abstract: string;
  url?: string;
  pdfPath?: string; // R2 path if stored
  addedAt: string; // ISO date string
  tags: string[];
  fullText?: string; // Extracted text from PDF
}

export interface ResearchState {
  papers: Paper[];
  readingList: string[]; // paper IDs
  notes: Record<string, string>; // paperId -> notes
  lastSearchQuery?: string;
  lastSearchResults?: Paper[];
}

// Augment the global Env interface
declare global {
  interface Env {
    RESEARCH_AGENT: DurableObjectNamespace;
    AI?: any; // Workers AI binding (optional, only needed for embeddings)
    ANTHROPIC_API_KEY: string; // Anthropic API key for LLM calls
    VECTORIZE: VectorizeIndex;
    PAPERS_BUCKET?: R2Bucket;
  }
}

// Export type alias for convenience
export type { Env };

export interface SearchResult {
  query: string;
  results: Paper[];
  count: number;
}

export interface QuestionAnswer {
  question: string;
  answer: string;
  sourcePapers: Array<{ id: string; title: string }>;
}
