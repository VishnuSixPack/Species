# doc-ai: AI document reading for SmarTuna

Claude (Anthropic) reads Evidence documents for three jobs:

| action    | used by                               | does |
|-----------|---------------------------------------|------|
| `split`   | Evidence bucket, PDF splitter         | finds each document inside a combined PDF (B/L, Invoice, Packing List, Health Certificate…) and its page range |
| `extract` | Evidence bucket, "Create shipment from this" | reads every document in the bucket and returns the shipment details, with the points where the documents disagree |
| `scan`    | Shipment form, "Scan documents"       | same as extract, for files picked on the form |

Nothing is saved by the AI. The split parts are saved only when the user presses "Split & Save", and the shipment only when the user presses Save on the form.

## Set up (once)

1. Get an API key at https://console.anthropic.com (Settings → API keys).
2. Store it as a secret of your Supabase project. It never reaches the browser.
   - CLI: `supabase secrets set ANTHROPIC_API_KEY=sk-ant-...`
   - or Dashboard → Edge Functions → Secrets → Add `ANTHROPIC_API_KEY`
3. Deploy the function:
   - CLI: `supabase functions deploy doc-ai`
   - or Dashboard → Edge Functions → Deploy a new function → name `doc-ai`, paste `index.ts`.
   Leave "Verify JWT" on: the pages call it as the signed-in user, and the function reads files with that user's rights, so a user can only have files read that they can already open.
4. Optional: secret `DOC_AI_MODEL` to change the model (default `claude-sonnet-5-5`).

No SQL is needed. If the `evidence_documents` table has `page_start`, `page_end` and `source_file` columns they are filled in; if not, they are skipped.

## Limits

- One PDF: up to 30 MB and about 100 pages per AI call.
- Scanned (image) PDFs work; very faint scans may be misread, so the user always checks the cuts and the form.
- Each call costs Anthropic API usage (a typical 6-page set is a few cents).

## Privacy

The documents are sent to Anthropic's API to be read. Under Anthropic's commercial terms, API inputs are not used to train models.
