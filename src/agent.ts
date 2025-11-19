import { Agent, callable } from "agents";
import type {
	Paper,
	ResearchState,
	Env,
	SearchResult,
	QuestionAnswer,
} from "./types";
import { extractTextFromPDF } from "./utils/pdf";
import { generateEmbedding } from "./utils/embeddings";
import { anthropic } from "@ai-sdk/anthropic";
import { generateText } from "ai";

export class ResearchAgent extends Agent<Env, ResearchState> {
	private getAnthropicModel() {
		// Try to get API key from env (for Durable Objects) or process.env (for local dev)
		const apiKey = this.env.ANTHROPIC_API_KEY || (typeof process !== "undefined" ? process.env.ANTHROPIC_API_KEY : undefined);
		if (!apiKey) {
			throw new Error("ANTHROPIC_API_KEY is not set. Please set it in .dev.vars for local development or as a secret in production using 'wrangler secret put ANTHROPIC_API_KEY'");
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
				notes: {},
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
			const textForEmbedding = `${paperData.title} ${abstract} ${paperText.slice(0, 3000)}`;
			const embedding = await generateEmbedding(textForEmbedding, this.env.AI);

			// Store in Vectorize
			await this.env.VECTORIZE.insert([
				{
					id: paperId,
					values: embedding,
					metadata: {
						title: paperData.title,
						agentId: this.name,
						year: paperData.year || new Date().getFullYear(),
						abstract: abstract.slice(0, 500), // Store limited metadata
					},
				},
			]);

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
				fullText: paperText.slice(0, 10000), // Store limited text in state
			};

			// Update state
			const currentState = this.state || { papers: [], readingList: [], notes: {} };
			currentState.papers.push(paper);
			this.setState(currentState);

			return { success: true, paperId, paper };
		} catch (error) {
			console.error("Error adding paper:", error);
			return {
				success: false,
				error: error instanceof Error ? error.message : String(error),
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
			const embedding = await generateEmbedding(query, this.env.AI);

			// Search Vectorize
			const results = await this.env.VECTORIZE.query(embedding, {
				topK,
				filter: {
					agentId: this.name, // Only search this user's papers
				},
				returnMetadata: true,
			});

			// Get full paper details from state
			const papers = results.matches
				.map((match) => {
					return this.state.papers.find((p) => p.id === match.id);
				})
				.filter(Boolean) as Paper[];

			// Update state with last search
			const newState = this.state;
			newState.lastSearchQuery = query;
			newState.lastSearchResults = papers;
			this.setState(newState);

			return {
				query,
				results: papers,
				count: papers.length,
			};
		} catch (error) {
			console.error("Error searching papers:", error);
			return { query, results: [], count: 0 };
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
					system: "You are a research assistant helping a researcher understand their paper collection. Answer questions based only on the provided research papers. Be specific and cite the paper titles when referencing information. If the papers do not contain information to answer the question, say so.",
					prompt: `Context from research papers:\n\n${context}\n\nQuestion: ${question}`,
				});
			} catch (error: any) {
				// If model not found, provide helpful error message
				if (error?.statusCode === 404 || error?.data?.error?.type === "not_found_error") {
					const modelError = error?.data?.error?.message || "model not found";
					throw new Error(`Anthropic model not found: ${modelError}. Please check: 1) Your API key has access to the model, 2) The model name is correct (try: claude-3-opus-20240229, claude-3-sonnet-20240229, or claude-3-haiku-20240307), 3) Your API key is valid. Original error: ${error.message}`);
				}
				throw error;
			}

			return {
				question,
				answer: result.text,
				sourcePapers: searchResults.results.map((p) => ({
					id: p.id,
					title: p.title,
				})),
			};
		} catch (error) {
			console.error("Error answering question:", error);
			return {
				question,
				answer: `Error processing question: ${error instanceof Error ? error.message : String(error)}`,
				sourcePapers: [],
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
				system: "You are a research assistant. Provide a concise but comprehensive summary of academic papers. Include key contributions, methodology, and findings.",
				prompt: `Summarize this paper:\n\n${content}`,
			});

			return {
				success: true,
				paperId,
				title: paper.title,
				summary: result.text,
			};
		} catch (error) {
			console.error("Error summarizing paper:", error);
			return {
				success: false,
				error: error instanceof Error ? error.message : String(error),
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
			totalPapers: this.state.papers.length,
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
	 * Auto-tag papers using LLM
	 */
	@callable()
	async autoTagPaper(paperId: string): Promise<{
		success: boolean;
		tags?: string[];
	}> {
		try {
			const paper = this.state.papers.find((p) => p.id === paperId);
			if (!paper) {
				return { success: false };
			}

			const content = `Title: ${paper.title}\nAbstract: ${paper.abstract}`;

			const result = await generateText({
				model: this.getAnthropicModel(),
				system: "You are a research assistant. Generate 3-5 relevant academic tags/keywords for this paper. Return only the tags as a comma-separated list.",
				prompt: `Generate tags for:\n\n${content}`,
			});

			const tags = result.text
				.split(",")
				.map((tag: string) => tag.trim());

			// Update paper tags
			const state = this.state;
			const paperIndex = state.papers.findIndex((p) => p.id === paperId);
			if (paperIndex >= 0) {
				state.papers[paperIndex].tags = tags;
				this.setState(state);
			}

			return { success: true, tags };
		} catch (error) {
			console.error("Error auto-tagging paper:", error);
			return { success: false };
		}
	}
}

