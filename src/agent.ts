import { Agent, callable } from "agents";
import type {
  Paper,
  ResearchState,
  Env,
  SearchResult,
  QuestionAnswer
} from "./types";
import { extractTextFromPDF } from "./utils/pdf";
import { generateEmbedding } from "./utils/embeddings";
import { anthropic } from "@ai-sdk/anthropic";
import { generateText } from "ai";

export class ResearchAgent extends Agent<Env, ResearchState> {
  private getAnthropicModel() {
    // Try to get API key from env (for Durable Objects) or process.env (for local dev)
    const apiKey =
      this.env.ANTHROPIC_API_KEY ||
      (typeof process !== "undefined"
        ? process.env.ANTHROPIC_API_KEY
        : undefined);
    if (!apiKey) {
      throw new Error(
        "ANTHROPIC_API_KEY is not set. Please set it in .dev.vars for local development or as a secret in production using 'wrangler secret put ANTHROPIC_API_KEY'"
      );
    }

    // @ai-sdk/anthropic uses simplified model names without date suffixes
    // Available models include: "claude-sonnet-4-5", "claude-opus-4-1", "claude-haiku-4-5" (Claude 4)
    // Legacy models: "claude-3-opus", "claude-3-sonnet", "claude-3-haiku", "claude-3-5-sonnet"
    // The SDK handles the version/date internally
    // API key is automatically read from ANTHROPIC_API_KEY environment variable
    return anthropic("claude-haiku-4-5");
  }

  async onStart() {
    // Initialize state if empty or undefined
    if (!this.state || !this.state.papers) {
      this.setState({
        papers: [],
        readingList: [],
        notes: {}
      });
    }
  }

  /**
   * Add a paper to the research library
   * Supports both URL and direct file upload
   */
  @callable()
  async addPaper(paperData: {
    title: string;
    url?: string;
    authors?: string[];
    year?: number;
    abstract?: string;
  }): Promise<{
    success: boolean;
    paperId?: string;
    paper?: Paper;
    error?: string;
  }> {
    try {
      const paperId = crypto.randomUUID();
      let paperText = "";
      let abstract = paperData.abstract || "";

      // If URL is provided, fetch and process PDF
      if (paperData.url) {
        try {
          const response = await fetch(paperData.url);
          if (!response.ok) {
            throw new Error(`Failed to fetch PDF: ${response.statusText}`);
          }
          const arrayBuffer = await response.arrayBuffer();

          // Extract text from PDF
          paperText = await extractTextFromPDF(arrayBuffer);

          // If no abstract provided, use first 500 chars
          if (!abstract) {
            abstract = paperText.slice(0, 500).trim();
          }
          // Store in R2 if available
          if (this.env.PAPERS_BUCKET) {
            await this.env.PAPERS_BUCKET.put(`${paperId}.pdf`, arrayBuffer);
          }
        } catch (error) {
          console.error("Error processing PDF:", error);
          // Continue without PDF content
        }
      }

      // Generate embedding for the paper content
      if (!this.env.AI) {
        throw new Error("AI binding is required for embeddings");
      }
      const textForEmbedding = `${paperData.title} ${abstract} ${paperText.slice(0, 3000)}`;
      const embedding = await generateEmbedding(textForEmbedding, this.env.AI);

      if (!embedding || embedding.length === 0) {
        throw new Error("Failed to generate embedding for paper");
      }

      // Store in Vectorize
      try {
        await this.env.VECTORIZE.insert([
          {
            id: paperId,
            values: embedding,
            metadata: {
              title: paperData.title,
              agentId: this.name,
              year: paperData.year || new Date().getFullYear(),
              abstract: abstract.slice(0, 500) // Store limited metadata
            }
          }
        ]);
      } catch (vectorizeError) {
        console.error("Error inserting into Vectorize:", vectorizeError);
        throw new Error(
          `Failed to store embedding in Vectorize: ${vectorizeError instanceof Error ? vectorizeError.message : String(vectorizeError)}`
        );
      }

      // Create paper object
      const paper: Paper = {
        id: paperId,
        title: paperData.title,
        authors: paperData.authors || [],
        year: paperData.year || new Date().getFullYear(),
        abstract,
        url: paperData.url,
        pdfPath: this.env.PAPERS_BUCKET ? `${paperId}.pdf` : undefined,
        addedAt: new Date().toISOString(),
        tags: [],
        fullText: paperText.slice(0, 10000) // Store limited text in state
      };

      // Update state
      const currentState = this.state || {
        papers: [],
        readingList: [],
        notes: {}
      };
      currentState.papers.push(paper);
      this.setState(currentState);

      return { success: true, paperId, paper };
    } catch (error) {
      console.error("Error adding paper:", error);
      return {
        success: false,
        error: error instanceof Error ? error.message : String(error)
      };
    }
  }

  /**
   * Search papers using semantic similarity
   */
  @callable()
  async searchPapers(query: string, topK: number = 5): Promise<SearchResult> {
    try {
      // Generate embedding for query
      if (!this.env.AI) {
        throw new Error("AI binding is required for embeddings");
      }
      const embedding = await generateEmbedding(query, this.env.AI);

      if (!embedding || embedding.length === 0) {
        throw new Error("Failed to generate embedding for query");
      }

      // Search Vectorize
      // Note: Vectorize may not support metadata filters in queries, so we query more results
      // and filter manually by agentId
      const results = await this.env.VECTORIZE.query(embedding, {
        topK: topK * 3, // Get more results to account for filtering
        returnMetadata: true
      });

      // Filter manually by agentId in metadata to ensure we only get this user's papers
      results.matches = results.matches
        .filter((match) => match.metadata?.agentId === this.name)
        .slice(0, topK);

      // Get full paper details from state, or construct from Vectorize metadata
      const papers: Paper[] = results.matches
        .map((match) => {
          // First try to find in state
          const statePaper = this.state.papers.find((p) => p.id === match.id);
          if (statePaper) {
            return statePaper;
          }

          // Fallback to constructing from Vectorize metadata
          if (match.metadata) {
            return {
              id: match.id,
              title: (match.metadata.title as string) || "Unknown Title",
              authors: [],
              year: (match.metadata.year as number) || new Date().getFullYear(),
              abstract: (match.metadata.abstract as string) || "",
              addedAt: new Date().toISOString(),
              tags: []
            };
          }
          return null;
        })
        .filter((p): p is Paper => p !== null);

      // Update state with last search
      const newState = this.state;
      newState.lastSearchQuery = query;
      newState.lastSearchResults = papers;
      this.setState(newState);

      return {
        query,
        results: papers,
        count: papers.length
      };
    } catch (error) {
      console.error("Error searching papers:", error);
      return {
        query,
        results: [],
        count: 0
      };
    }
  }

  /**
   * Ask a question about the research papers using RAG
   */
  @callable()
  async askQuestion(question: string): Promise<QuestionAnswer> {
    try {
      // Search for relevant papers
      const searchResults = await this.searchPapers(question, 3);

      // Build context from relevant papers
      const context = searchResults.results
        .map(
          (paper) =>
            `Paper: ${paper.title} (${paper.year})\nAuthors: ${paper.authors.join(", ")}\nAbstract: ${paper.abstract}\n${paper.fullText ? "Content: " + paper.fullText.slice(0, 1000) : ""}`
        )
        .join("\n\n---\n\n");

      // Use Anthropic to answer based on context
      let result;
      try {
        result = await generateText({
          model: this.getAnthropicModel(),
          system:
            "You are a research assistant helping a researcher understand their paper collection. Answer questions based only on the provided research papers. Be specific and cite the paper titles when referencing information. If the papers do not contain information to answer the question, say so.",
          prompt: `Context from research papers:\n\n${context}\n\nQuestion: ${question}`
        });
      } catch (error: any) {
        // If model not found, provide helpful error message
        if (
          error?.statusCode === 404 ||
          error?.data?.error?.type === "not_found_error"
        ) {
          const modelError = error?.data?.error?.message || "model not found";
          throw new Error(
            `Anthropic model not found: ${modelError}. Please check: 1) Your API key has access to the model, 2) The model name is correct (try: claude-3-opus-20240229, claude-3-sonnet-20240229, or claude-3-haiku-20240307), 3) Your API key is valid. Original error: ${error.message}`
          );
        }
        throw error;
      }

      return {
        question,
        answer: result.text,
        sourcePapers: searchResults.results.map((p) => ({
          id: p.id,
          title: p.title
        }))
      };
    } catch (error) {
      console.error("Error answering question:", error);
      return {
        question,
        answer: `Error processing question: ${error instanceof Error ? error.message : String(error)}`,
        sourcePapers: []
      };
    }
  }

  /**
   * Generate a summary of a specific paper
   */
  @callable()
  async summarizePaper(paperId: string): Promise<{
    success: boolean;
    paperId?: string;
    title?: string;
    summary?: string;
    error?: string;
  }> {
    try {
      const paper = this.state.papers.find((p) => p.id === paperId);
      if (!paper) {
        return { success: false, error: "Paper not found" };
      }

      const content = `Title: ${paper.title}\nAuthors: ${paper.authors.join(", ")}\nYear: ${paper.year}\nAbstract: ${paper.abstract}\n${paper.fullText ? "\n\nContent:\n" + paper.fullText : ""}`;

      const result = await generateText({
        model: this.getAnthropicModel(),
        system:
          "You are a research assistant. Provide a concise but comprehensive summary of academic papers. Include key contributions, methodology, and findings.",
        prompt: `Summarize this paper:\n\n${content}`
      });

      return {
        success: true,
        paperId,
        title: paper.title,
        summary: result.text
      };
    } catch (error) {
      console.error("Error summarizing paper:", error);
      return {
        success: false,
        error: error instanceof Error ? error.message : String(error)
      };
    }
  }

  /**
   * Add a paper to the reading list
   */
  @callable()
  async addToReadingList(paperId: string): Promise<{
    success: boolean;
    readingList: string[];
  }> {
    const state = this.state;
    if (!state.readingList.includes(paperId)) {
      state.readingList.push(paperId);
      this.setState(state);
    }
    return { success: true, readingList: state.readingList };
  }

  /**
   * Remove a paper from the reading list
   */
  @callable()
  async removeFromReadingList(paperId: string): Promise<{
    success: boolean;
    readingList: string[];
  }> {
    const state = this.state;
    state.readingList = state.readingList.filter((id) => id !== paperId);
    this.setState(state);
    return { success: true, readingList: state.readingList };
  }

  /**
   * Add or update notes for a paper
   */
  @callable()
  async addNote(paperId: string, note: string): Promise<{ success: boolean }> {
    const state = this.state;
    state.notes[paperId] = note;
    this.setState(state);
    return { success: true };
  }

  /**
   * Delete a paper from the library
   */
  @callable()
  async deletePaper(paperId: string): Promise<{ success: boolean }> {
    try {
      // Remove from state
      const state = this.state;
      state.papers = state.papers.filter((p) => p.id !== paperId);
      state.readingList = state.readingList.filter((id) => id !== paperId);
      delete state.notes[paperId];
      this.setState(state);

      // Remove from Vectorize
      await this.env.VECTORIZE.deleteByIds([paperId]);

      // Remove from R2 if exists
      if (this.env.PAPERS_BUCKET) {
        await this.env.PAPERS_BUCKET.delete(`${paperId}.pdf`);
      }

      return { success: true };
    } catch (error) {
      console.error("Error deleting paper:", error);
      return { success: false };
    }
  }

  /**
   * Get the entire library
   */
  @callable()
  async getLibrary(): Promise<{
    papers: Paper[];
    readingList: string[];
    notes: Record<string, string>;
    totalPapers: number;
  }> {
    return {
      papers: this.state.papers,
      readingList: this.state.readingList,
      notes: this.state.notes,
      totalPapers: this.state.papers.length
    };
  }

  /**
   * Get papers in the reading list
   */
  @callable()
  async getReadingList(): Promise<Paper[]> {
    return this.state.papers.filter((p) =>
      this.state.readingList.includes(p.id)
    );
  }

  /**
   * Diagnostic method to check Vectorize index and embeddings
   */
  @callable()
  async diagnoseSearch(): Promise<{
    statePapersCount: number;
    vectorizeCount?: number;
    agentId: string;
    sampleVectorizeIds?: string[];
    error?: string;
  }> {
    try {
      const statePapersCount = this.state.papers.length;

      // Try to query Vectorize to see what's there
      // Use a dummy embedding to get some results
      if (this.env.AI) {
        const dummyEmbedding = await generateEmbedding("test", this.env.AI);
        const results = await this.env.VECTORIZE.query(dummyEmbedding, {
          topK: 10,
          returnMetadata: true
        });

        // Filter by agentId manually
        const myPapers = results.matches.filter(
          (m) => m.metadata?.agentId === this.name
        );

        return {
          statePapersCount,
          vectorizeCount: myPapers.length,
          agentId: this.name,
          sampleVectorizeIds: myPapers.slice(0, 5).map((m) => m.id)
        };
      }

      return {
        statePapersCount,
        agentId: this.name,
        error: "AI binding not available"
      };
    } catch (error) {
      return {
        statePapersCount: this.state.papers.length,
        agentId: this.name,
        error: error instanceof Error ? error.message : String(error)
      };
    }
  }

  /**
   * Clear all embeddings from Vectorize and all PDFs from R2 bucket
   * This helps resync storage when state and storage are out of sync
   */
  @callable()
  async clearAllStorage(options?: { clearState?: boolean }): Promise<{
    success: boolean;
    vectorizeDeleted: number;
    r2Deleted: number;
    stateCleared: boolean;
    error?: string;
  }> {
    try {
      let vectorizeDeleted = 0;
      let r2Deleted = 0;

      // Get all paper IDs from Vectorize that belong to this agent
      // Query Vectorize to find all entries with this agentId
      const allVectorizeIds: string[] = [];

      if (this.env.AI) {
        try {
          // Use multiple queries with different dummy embeddings to find all entries
          // Query with a generic term to get a broad set of results
          const dummyEmbedding = await generateEmbedding(
            "research paper",
            this.env.AI
          );

          // Query a large number of results to find all entries
          const results = await this.env.VECTORIZE.query(dummyEmbedding, {
            topK: 1000, // Maximum allowed
            returnMetadata: true
          });

          // Filter by agentId and collect IDs
          const myEntries = results.matches.filter(
            (m) => m.metadata?.agentId === this.name
          );

          allVectorizeIds.push(...myEntries.map((m) => m.id));
        } catch (error) {
          console.error("Error querying Vectorize:", error);
          // Fallback to state paper IDs if query fails
          allVectorizeIds.push(...this.state.papers.map((p) => p.id));
        }
      } else {
        // Fallback to state paper IDs if AI binding not available
        allVectorizeIds.push(...this.state.papers.map((p) => p.id));
      }

      // Remove duplicates
      const uniqueIds = [...new Set(allVectorizeIds)];

      // Delete all embeddings from Vectorize
      if (uniqueIds.length > 0) {
        try {
          // Vectorize deleteByIds can handle up to 1000 IDs at a time
          const batchSize = 1000;
          for (let i = 0; i < uniqueIds.length; i += batchSize) {
            const batch = uniqueIds.slice(i, i + batchSize);
            await this.env.VECTORIZE.deleteByIds(batch);
            vectorizeDeleted += batch.length;
          }
        } catch (error) {
          console.error("Error deleting from Vectorize:", error);
          // Continue with R2 cleanup even if Vectorize fails
        }
      }

      // Delete all PDFs from R2 bucket
      if (this.env.PAPERS_BUCKET) {
        try {
          // List all objects in the bucket
          const listed = await this.env.PAPERS_BUCKET.list();

          // Delete all objects
          for (const object of listed.objects) {
            await this.env.PAPERS_BUCKET.delete(object.key);
            r2Deleted++;
          }
        } catch (error) {
          console.error("Error deleting from R2:", error);
          // Continue even if R2 cleanup fails
        }
      }

      // Optionally clear state
      let stateCleared = false;
      if (options?.clearState) {
        this.setState({
          papers: [],
          readingList: [],
          notes: {}
        });
        stateCleared = true;
      }

      return {
        success: true,
        vectorizeDeleted,
        r2Deleted,
        stateCleared
      };
    } catch (error) {
      console.error("Error clearing storage:", error);
      return {
        success: false,
        vectorizeDeleted: 0,
        r2Deleted: 0,
        stateCleared: false,
        error: error instanceof Error ? error.message : String(error)
      };
    }
  }
}
