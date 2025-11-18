# Research Assistant Agent - Testing Guide

## Phase 7: Testing

### Prerequisites

1. **Cloudflare Account Setup**
   - Ensure you have a Cloudflare account
   - Workers AI should be enabled (free tier available)
   - Vectorize index `research-papers` should be created
   - R2 bucket `research-papers-storage` is optional but recommended

2. **Local Development**
   - Node.js installed
   - npm dependencies installed (`npm install`)

### Step 7.1: Start Local Development Server

```bash
npm run dev
```

The server should start on `http://localhost:8787`

**Expected Behavior:**
- Server starts without errors
- Browser opens to the Research Assistant UI
- You see the header "📚 Research Assistant" with "0 papers in your library"
- Four tabs are visible: Library, Add Paper, Search, Ask Question

### Step 7.2: Test Core Functionality

#### Test 1: Add Paper (Manual Entry)

1. Click on the **"Add Paper"** tab
2. Fill in the form:
   - **Title**: "Attention Is All You Need"
   - **Authors**: "Vaswani, Ashish, et al."
   - **Year**: 2017
   - **Abstract**: "We propose a new simple network architecture, the Transformer, based solely on attention mechanisms..."
3. Click **"Add Paper"**
4. **Expected Result:**
   - Success alert appears
   - Tab switches to "Library"
   - Paper appears in the library grid
   - Paper count updates to "1 papers in your library"

#### Test 2: Add Paper (with PDF URL)

1. Click on the **"Add Paper"** tab
2. Fill in the form:
   - **Title**: "BERT: Pre-training of Deep Bidirectional Transformers"
   - **PDF URL**: `https://arxiv.org/pdf/1810.04805.pdf` (or any valid arXiv PDF)
   - **Authors**: "Devlin, Jacob, et al."
   - **Year**: 2018
3. Click **"Add Paper"**
4. **Expected Result:**
   - Success alert appears
   - PDF is fetched and text is extracted
   - Paper appears in library with extracted content
   - If R2 is configured, PDF is stored

**Note**: PDF processing may take a few seconds. Be patient.

#### Test 3: Search Papers

1. Click on the **"Search"** tab
2. Enter a search query: "transformer attention"
3. Click **"Search"** or press Enter
4. **Expected Result:**
   - Loading state shows "Searching..."
   - Relevant papers appear in results
   - Results show papers matching the semantic query
   - Each result shows title, authors, year, and abstract

**Test with different queries:**
- "neural networks"
- "language models"
- "deep learning architectures"

#### Test 4: Ask Question (RAG)

1. Click on the **"Ask Question"** tab
2. Enter a question: "What is the main contribution of the Transformer architecture?"
3. Click **"Ask"**
4. **Expected Result:**
   - Loading state shows "Thinking..."
   - Answer appears with relevant information
   - Source papers are listed below the answer
   - Answer references specific papers when possible

**Test with different questions:**
- "How does BERT differ from GPT?"
- "What are the key components of attention mechanisms?"
- "Summarize the findings from the papers about transformers"

### Step 7.3: Test Additional Features

#### Test 5: Summarize Paper

1. Go to **"Library"** tab
2. Find a paper card
3. Click **"Summarize"** button
4. **Expected Result:**
   - Alert dialog appears with a comprehensive summary
   - Summary includes key contributions, methodology, and findings
   - Summary is generated using LLM

#### Test 6: Add to Reading List

1. Go to **"Library"** tab
2. Find a paper card
3. Click **"+ Reading List"** button
4. **Expected Result:**
   - Paper is added to reading list (no visual feedback, but state updates)
   - Can be verified by checking agent state

#### Test 7: Auto-generate Tags

1. Go to **"Library"** tab
2. Find a paper card
3. Click **"Auto-tag"** button
4. **Expected Result:**
   - Loading state briefly
   - Alert appears with generated tags (e.g., "transformer, attention, NLP, deep learning")
   - Tags appear on the paper card

#### Test 8: View Paper Details

1. Go to **"Library"** tab
2. Click **"View Details"** on any paper
3. **Expected Result:**
   - Modal opens showing:
     - Full title
     - Authors and year
     - Complete abstract
     - Link to PDF (if URL provided)
     - Notes (if any)
   - Modal can be closed by clicking X or outside the modal

#### Test 9: Delete Paper

1. Go to **"Library"** tab
2. Click **"View Details"** on a paper
3. Click **"Delete Paper"** button
4. Confirm deletion
5. **Expected Result:**
   - Confirmation dialog appears
   - Paper is removed from library
   - Paper is removed from Vectorize index
   - PDF is removed from R2 (if stored)
   - Modal closes
   - Paper count updates

### Step 7.4: Test with Sample Papers

#### Recommended Test Papers (Open Access):

1. **arXiv Papers:**
   - `https://arxiv.org/pdf/1706.03762.pdf` - Attention Is All You Need
   - `https://arxiv.org/pdf/1810.04805.pdf` - BERT
   - `https://arxiv.org/pdf/2005.14165.pdf` - GPT-3

2. **Add Multiple Papers:**
   - Add 3-5 papers with different topics
   - Verify all appear in library
   - Test search across all papers
   - Test Q&A with context from multiple papers

### Common Issues and Troubleshooting

#### Issue 1: "Failed to fetch PDF"
**Solution:**
- Check if the URL is accessible
- Some PDFs may require authentication
- Try a different arXiv paper URL
- Check browser console for CORS errors

#### Issue 2: "Error processing question"
**Solution:**
- Ensure you have papers in your library
- Check that Workers AI is enabled in your Cloudflare account
- Verify the AI binding is configured correctly

#### Issue 3: Search returns no results
**Solution:**
- Ensure papers have been added successfully
- Check that embeddings were generated (check Vectorize index)
- Try a more general search query
- Verify the Vectorize index exists: `npx wrangler vectorize list`

#### Issue 4: State not updating
**Solution:**
- Check browser console for WebSocket connection errors
- Verify the agent name matches the durable object binding
- Check network tab for failed requests
- Refresh the page

#### Issue 5: TypeScript/Compilation Errors
**Solution:**
- Run `npm run check` to see all errors
- Ensure all dependencies are installed: `npm install`
- Check that types are properly imported

### Verification Checklist

- [ ] Server starts without errors
- [ ] UI loads and displays correctly
- [ ] Can add paper with manual entry
- [ ] Can add paper with PDF URL
- [ ] PDF text extraction works
- [ ] Search returns relevant results
- [ ] Q&A provides answers with sources
- [ ] Summarize generates summaries
- [ ] Auto-tag generates tags
- [ ] Reading list functionality works
- [ ] Delete removes paper completely
- [ ] State syncs across browser tabs (if testing multiple tabs)

### Next Steps

After successful testing:
1. **Deploy to Production**: `npm run deploy`
2. **Configure Production Settings**: Update CORS, rate limiting, etc.
3. **Monitor Performance**: Check Cloudflare Dashboard for metrics
4. **Gather Feedback**: Test with real research papers

### Performance Benchmarks

Expected performance (may vary):
- **Add Paper (manual)**: < 1 second
- **Add Paper (with PDF)**: 5-15 seconds (depends on PDF size)
- **Search**: 1-3 seconds
- **Q&A**: 3-10 seconds (depends on LLM response time)
- **Summarize**: 5-15 seconds
- **Auto-tag**: 3-8 seconds

### Notes

- First-time operations may be slower due to cold starts
- PDF processing time depends on PDF size and complexity
- LLM responses vary based on model load and query complexity
- Vectorize queries are fast but first-time embedding generation takes time

