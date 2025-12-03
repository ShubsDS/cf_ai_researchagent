# Research Assistant Agent

An AI-powered research paper management system built with Cloudflare Workers. Organize, search, and interact with your research papers using semantic search and RAG (Retrieval-Augmented Generation).

## Features

### 📚 Paper Management
- **Add Papers**: Manually enter paper details or automatically extract information from PDF URLs
- **Organize Library**: Keep track of all your research papers in one place
- **View Details**: Access full paper information including title, authors, abstract, and PDF links
- **Delete Papers**: Remove papers from your library when needed

### 🔍 Semantic Search
- **Intelligent Search**: Find papers by meaning, not just keywords
- **Context-Aware Results**: Get relevant papers based on concepts and topics
- **Fast Retrieval**: Powered by vector embeddings for instant results

### 💬 Ask Questions (RAG)
- **Natural Language Queries**: Ask questions about your research papers in plain English
- **Contextual Answers**: Get answers based on the content of your papers
- **Source Citations**: See which papers were used to answer your questions

### 📝 Paper Summarization
- **AI-Generated Summaries**: Get comprehensive summaries of any paper in your library
- **Key Insights**: Understand main contributions, methodology, and findings quickly

### 📖 Reading List
- **Save for Later**: Add papers to your reading list
- **Track Progress**: Organize papers you want to read

## Setup

### Prerequisites
- Node.js installed
- Anthropic API key

### Installation

1. **Clone the repository** (if applicable) and install dependencies:
   ```bash
   npm install
   ```

2. **Add your Anthropic API key**:
   Create a `.dev.vars` file in the root directory and add your API key:
   ```
   ANTHROPIC_API_KEY=your-api-key-here
   ```
   
   You can get your Anthropic API key from [Anthropic's console](https://console.anthropic.com/).

3. **Run the development server**:
   ```bash
   npm run dev
   ```

The application will be available at `http://localhost:8787`.

## Usage

### Adding Papers

1. Navigate to the **"Add Paper"** tab
2. Fill in the paper details:
   - **Title** (required): The title of the paper
   - **PDF URL** (optional): URL to the PDF (e.g., arXiv papers)
   - **Authors**: Comma-separated list of authors
   - **Year**: Publication year
   - **Abstract**: Paper abstract
3. Click **"Add Paper"**

When a PDF URL is provided, the system will:
- Fetch the PDF automatically
- Extract text content
- Generate embeddings for semantic search

### Searching Papers

1. Go to the **"Search"** tab
2. Enter your search query (e.g., "transformer attention", "neural networks")
3. Click **"Search"** or press Enter

The search uses semantic similarity to find papers related to your query, even if they don't contain the exact keywords.

### Asking Questions

1. Open the **"Ask Question"** tab
2. Type your question about your research papers
3. Click **"Ask"**

The system will:
- Find relevant papers from your library
- Generate an answer using AI based on those papers
- Provide citations to the source papers

### Summarizing Papers

1. Go to the **"Library"** tab
2. Find the paper you want to summarize
3. Click **"Summarize"**

You'll get a comprehensive summary including key contributions, methodology, and findings.

## Technical Details

- **Built with**: Cloudflare Workers, React, TypeScript
- **AI Models**: Anthropic Claude (for text generation)
- **Storage**: Cloudflare Durable Objects (for state), Vectorize (for embeddings), R2 (for PDFs)
- **Search**: Semantic search using vector embeddings

## Development

- `npm run dev` - Start development server
- `npm run deploy` - Deploy to Cloudflare Workers
- `npm run check` - Run type checking and linting
- `npm test` - Run tests

## License

MIT
