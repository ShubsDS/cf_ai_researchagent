import { useState, useEffect } from "react";
import { useAgent } from "agents/react";
import type { ResearchState, Paper } from "./types";
import "./styles.css";

export default function ResearchAssistantUI() {
  const [agentState, setAgentState] = useState<ResearchState>({
    papers: [],
    readingList: [],
    notes: {}
  });

  const agent = useAgent<ResearchState>({
    agent: "RESEARCH_AGENT",
    name: "user-research-library", // Unique per user
    onStateUpdate: (newState) => {
      setAgentState(newState);
    }
  });

  const [activeTab, setActiveTab] = useState<
    "add" | "library" | "search" | "ask"
  >("library");

  // Add paper form
  const [title, setTitle] = useState("");
  const [url, setUrl] = useState("");
  const [authors, setAuthors] = useState("");
  const [year, setYear] = useState("");
  const [abstract, setAbstract] = useState("");

  // Search
  const [searchQuery, setSearchQuery] = useState("");
  const [searchResults, setSearchResults] = useState<Paper[]>([]);
  const [hasSearched, setHasSearched] = useState(false);

  // Ask question
  const [question, setQuestion] = useState("");
  const [answer, setAnswer] = useState<any>(null);

  // Loading states
  const [isLoading, setIsLoading] = useState(false);

  // Selected paper for details view
  const [selectedPaper, setSelectedPaper] = useState<Paper | null>(null);

  useEffect(() => {
    // Load library on mount
    agent.call("getLibrary", []);
  }, []);

  const handleAddPaper = async () => {
    if (!title) {
      alert("Please enter a paper title");
      return;
    }
    setIsLoading(true);
    try {
      const result = (await agent.call("addPaper", [
        {
          title,
          url: url || undefined,
          authors: authors ? authors.split(",").map((a) => a.trim()) : [],
          year: year ? parseInt(year) : undefined,
          abstract: abstract || undefined
        }
      ])) as {
        success: boolean;
        paperId?: string;
        paper?: Paper;
        error?: string;
      };
      if (result.success) {
        alert("Paper added successfully!");
        setTitle("");
        setUrl("");
        setAuthors("");
        setYear("");
        setAbstract("");
        setActiveTab("library");
      } else {
        alert(`Error: ${result.error}`);
      }
    } catch (error) {
      alert(`Error: ${error instanceof Error ? error.message : String(error)}`);
    } finally {
      setIsLoading(false);
    }
  };

  const handleSearch = async () => {
    if (!searchQuery) return;
    setIsLoading(true);
    setHasSearched(true);
    try {
      const results = (await agent.call("searchPapers", [searchQuery, 5])) as {
        results: Paper[];
        count: number;
      };
      setSearchResults(results.results || []);
    } catch (error) {
      alert(
        `Search error: ${error instanceof Error ? error.message : String(error)}`
      );
      setSearchResults([]);
    } finally {
      setIsLoading(false);
    }
  };

  const handleAskQuestion = async () => {
    if (!question) return;
    setIsLoading(true);
    try {
      const result = (await agent.call("askQuestion", [question])) as {
        question: string;
        answer: string;
        sourcePapers: Array<{ id: string; title: string }>;
      };
      setAnswer(result);
    } catch (error) {
      alert(`Error: ${error instanceof Error ? error.message : String(error)}`);
    } finally {
      setIsLoading(false);
    }
  };

  const handleSummarize = async (paperId: string) => {
    setIsLoading(true);
    try {
      const result = (await agent.call("summarizePaper", [paperId])) as {
        summary?: string;
      };
      alert(result.summary);
    } catch (error) {
      alert(`Error: ${error instanceof Error ? error.message : String(error)}`);
    } finally {
      setIsLoading(false);
    }
  };

  const handleAddToReadingList = async (paperId: string) => {
    await agent.call("addToReadingList", [paperId]);
  };

  const handleDeletePaper = async (paperId: string) => {
    if (confirm("Are you sure you want to delete this paper?")) {
      await agent.call("deletePaper", [paperId]);
      setSelectedPaper(null);
    }
  };

  const handleClearStorage = async () => {
    const clearState = confirm(
      "Clear all embeddings from Vectorize and all PDFs from R2 bucket?\n\n" +
        "This will:\n" +
        "- Delete all embeddings from Vectorize\n" +
        "- Delete all PDFs from R2 bucket\n\n" +
        "Click OK to also clear the library state, or Cancel to keep the library state."
    );

    if (!confirm("Are you absolutely sure? This cannot be undone!")) {
      return;
    }

    setIsLoading(true);
    try {
      const result = (await agent.call("clearAllStorage", [
        { clearState: clearState }
      ])) as {
        success: boolean;
        vectorizeDeleted: number;
        r2Deleted: number;
        stateCleared: boolean;
        error?: string;
      };

      if (result.success) {
        alert(
          `Storage cleared successfully!\n\n` +
            `- Vectorize: ${result.vectorizeDeleted} embeddings deleted\n` +
            `- R2: ${result.r2Deleted} PDFs deleted\n` +
            `- State: ${result.stateCleared ? "Cleared" : "Kept"}`
        );
        if (result.stateCleared) {
          // Reload library to reflect cleared state
          agent.call("getLibrary", []);
        }
      } else {
        alert(`Error clearing storage: ${result.error || "Unknown error"}`);
      }
    } catch (error) {
      alert(`Error: ${error instanceof Error ? error.message : String(error)}`);
    } finally {
      setIsLoading(false);
    }
  };

  return (
    <div className="app-container">
      <header className="header">
        <h1>Agentic Research Library</h1>
        <p className="subtitle">
          {agentState?.papers?.length || 0} papers in your library
        </p>
        <button
          onClick={handleClearStorage}
          className="btn btn-danger"
          style={{
            marginTop: "10px",
            fontSize: "0.875rem",
            padding: "8px 16px"
          }}
          disabled={isLoading}
        >
          {isLoading ? "Clearing..." : "Clear Storage (Vectorize & R2)"}
        </button>
      </header>
      <nav className="tabs">
        <button
          className={activeTab === "library" ? "tab active" : "tab"}
          onClick={() => setActiveTab("library")}
        >
          Library
        </button>
        <button
          className={activeTab === "add" ? "tab active" : "tab"}
          onClick={() => setActiveTab("add")}
        >
          Add Paper
        </button>
        <button
          className={activeTab === "search" ? "tab active" : "tab"}
          onClick={() => setActiveTab("search")}
        >
          Search
        </button>
        <button
          className={activeTab === "ask" ? "tab active" : "tab"}
          onClick={() => setActiveTab("ask")}
        >
          Ask Question
        </button>
      </nav>
      <main className="main-content">
        {activeTab === "add" && (
          <div className="section">
            <h2>Add New Paper</h2>
            <form
              className="form"
              onSubmit={(e) => {
                e.preventDefault();
                handleAddPaper();
              }}
            >
              <div className="form-group">
                <label>Title *</label>
                <input
                  type="text"
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                  placeholder="Paper title"
                  required
                />
              </div>
              <div className="form-group">
                <label>PDF URL (optional)</label>
                <input
                  type="url"
                  value={url}
                  onChange={(e) => setUrl(e.target.value)}
                  placeholder="https://arxiv.org/pdf/..."
                />
              </div>
              <div className="form-group">
                <label>Authors (comma-separated)</label>
                <input
                  type="text"
                  value={authors}
                  onChange={(e) => setAuthors(e.target.value)}
                  placeholder="John Doe, Jane Smith"
                />
              </div>
              <div className="form-group">
                <label>Year</label>
                <input
                  type="number"
                  value={year}
                  onChange={(e) => setYear(e.target.value)}
                  placeholder="2024"
                />
              </div>
              <div className="form-group">
                <label>Abstract</label>
                <textarea
                  value={abstract}
                  onChange={(e) => setAbstract(e.target.value)}
                  placeholder="Paper abstract..."
                  rows={4}
                />
              </div>
              <button
                type="submit"
                className="btn btn-primary"
                disabled={isLoading}
              >
                {isLoading ? "Adding..." : "Add Paper"}
              </button>
            </form>
          </div>
        )}

        {activeTab === "library" && (
          <div className="section">
            <h2>Your Library</h2>
            <div className="papers-grid">
              {agentState?.papers?.map((paper: Paper) => (
                <div key={paper.id} className="paper-card">
                  <h3>{paper.title}</h3>
                  <p className="paper-meta">
                    {paper.authors.join(", ")} ({paper.year})
                  </p>
                  <p className="paper-abstract">
                    {paper.abstract.slice(0, 200)}...
                  </p>
                  {paper.tags.length > 0 && (
                    <div className="tags">
                      {paper.tags.map((tag: string, i: number) => (
                        <span key={i} className="tag">
                          {tag}
                        </span>
                      ))}
                    </div>
                  )}
                  <div className="paper-actions">
                    <button
                      onClick={() => setSelectedPaper(paper)}
                      className="btn-small"
                    >
                      View Details
                    </button>
                    <button
                      onClick={() => handleSummarize(paper.id)}
                      className="btn-small"
                    >
                      Summarize
                    </button>
                    <button
                      onClick={() => handleAddToReadingList(paper.id)}
                      className="btn-small"
                    >
                      + Reading List
                    </button>
                  </div>
                </div>
              ))}
              {(!agentState?.papers || agentState.papers.length === 0) && (
                <p className="empty-state">
                  No papers yet. Add your first paper!
                </p>
              )}
            </div>
          </div>
        )}

        {activeTab === "search" && (
          <div className="section">
            <h2>Search Papers</h2>
            <div className="search-box">
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Search by keywords, topics, or concepts..."
                onKeyPress={(e) => e.key === "Enter" && handleSearch()}
              />
              <button
                onClick={handleSearch}
                className="btn btn-primary"
                disabled={isLoading}
              >
                {isLoading ? "Searching..." : "Search"}
              </button>
            </div>
            {hasSearched && (
              <div className="search-results">
                <h3>
                  {searchResults.length > 0
                    ? `Results for "${searchQuery}" (${searchResults.length} found)`
                    : `No results found for "${searchQuery}"`}
                </h3>
                {searchResults.length > 0 ? (
                  <div className="papers-grid">
                    {searchResults.map((paper) => (
                      <div key={paper.id} className="paper-card">
                        <h3>{paper.title}</h3>
                        <p className="paper-meta">
                          {paper.authors.join(", ")} ({paper.year})
                        </p>
                        <p className="paper-abstract">
                          {paper.abstract.slice(0, 200)}...
                        </p>
                        {paper.tags.length > 0 && (
                          <div className="tags">
                            {paper.tags.map((tag: string, i: number) => (
                              <span key={i} className="tag">
                                {tag}
                              </span>
                            ))}
                          </div>
                        )}
                        <div className="paper-actions">
                          <button
                            onClick={() => setSelectedPaper(paper)}
                            className="btn-small"
                          >
                            View Details
                          </button>
                          <button
                            onClick={() => handleSummarize(paper.id)}
                            className="btn-small"
                          >
                            Summarize
                          </button>
                          <button
                            onClick={() => handleAddToReadingList(paper.id)}
                            className="btn-small"
                          >
                            + Reading List
                          </button>
                        </div>
                      </div>
                    ))}
                  </div>
                ) : (
                  <p className="empty-state">
                    No papers found matching your search. Try different keywords
                    or add more papers to your library.
                  </p>
                )}
              </div>
            )}
          </div>
        )}

        {activeTab === "ask" && (
          <div className="section">
            <h2>Ask a Question</h2>
            <div className="question-box">
              <textarea
                value={question}
                onChange={(e) => setQuestion(e.target.value)}
                placeholder="Ask anything about your research papers..."
                rows={3}
              />
              <button
                onClick={handleAskQuestion}
                className="btn btn-primary"
                disabled={isLoading}
              >
                {isLoading ? "Thinking..." : "Ask"}
              </button>
            </div>
            {answer && (
              <div className="answer-box">
                <h3>Answer:</h3>
                <p>{answer.answer}</p>
                {answer.sourcePapers && answer.sourcePapers.length > 0 && (
                  <div className="sources">
                    <h4>Source Papers:</h4>
                    <ul>
                      {answer.sourcePapers.map((paper: any) => (
                        <li key={paper.id}>{paper.title}</li>
                      ))}
                    </ul>
                  </div>
                )}
              </div>
            )}
          </div>
        )}
      </main>
      {selectedPaper && (
        <div className="modal-overlay" onClick={() => setSelectedPaper(null)}>
          <div className="modal" onClick={(e) => e.stopPropagation()}>
            <button
              className="modal-close"
              onClick={() => setSelectedPaper(null)}
            >
              ×
            </button>
            <h2>{selectedPaper.title}</h2>
            <p className="paper-meta">
              {selectedPaper.authors.join(", ")} ({selectedPaper.year})
            </p>
            <div className="modal-content">
              <h3>Abstract</h3>
              <p>{selectedPaper.abstract}</p>
              {selectedPaper.url && (
                <p>
                  <a
                    href={selectedPaper.url}
                    target="_blank"
                    rel="noopener noreferrer"
                  >
                    View PDF →
                  </a>
                </p>
              )}
              {agentState?.notes[selectedPaper.id] && (
                <>
                  <h3>Notes</h3>
                  <p>{agentState.notes[selectedPaper.id]}</p>
                </>
              )}
            </div>
            <div className="modal-actions">
              <button
                onClick={() => handleDeletePaper(selectedPaper.id)}
                className="btn btn-danger"
              >
                Delete Paper
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
