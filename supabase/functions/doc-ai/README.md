# doc-ai: AI document reading for SmarTuna (free AI: OpenRouter and/or Google Gemini)

The AI reads Evidence documents for three jobs:

| action    | used by                                       | does |
|-----------|-----------------------------------------------|------|
| `split`   | Evidence bucket, PDF splitter                 | finds each document inside a combined PDF (B/L, Invoice, Packing List, Health Certificate…) and its page range |
| `extract` | Evidence bucket, "Create shipment from this"  | reads every document in the bucket and returns the shipment details, with the points where the documents disagree |
| `scan`    | Shipment form, "Scan documents"               | same as extract, for files picked on the form |

Nothing is saved by the AI. Split parts are saved only when the user presses "Split & Save", and the shipment only when the user presses Save.

## Set up with OpenRouter (free, for testing)

1. Sign up at https://openrouter.ai → Keys → **Create key**. Copy it (starts with `sk-or-`).
2. Supabase Dashboard → Edge Functions → Secrets → add `OPENROUTER_API_KEY` with the key.
3. Deploy the function: Edge Functions → Deploy a new function → name `doc-ai`, paste `index.ts`. Leave "Verify JWT" on.
   (CLI: `supabase secrets set OPENROUTER_API_KEY=...` and `supabase functions deploy doc-ai`)

Optional secrets:
- `OPENROUTER_MODEL`: default `openrouter/free` (OpenRouter picks a free model that reads images and returns JSON).
  You can name one model, or several separated by commas to try in order.
- `OPENROUTER_PDF_ENGINE`: how PDFs are read when the AI gets the file itself (bucket reading and form scanning).
  Default `cloudflare-ai`: free, reads PDFs that contain text. For scanned PDFs set `mistral-ocr`
  ($2 per 1000 pages, needs credits on the OpenRouter account).

The splitter always sends the pages as pictures as well, so splitting works on scanned PDFs for free.

## Gemini too (optional)

Add `GEMINI_API_KEY` (free key from https://aistudio.google.com → Get API key). With both keys, Gemini answers
first (it reads scanned PDFs directly) and OpenRouter takes over when Gemini's free allowance is used up.

## Free limits

- OpenRouter free models: a small number of requests a day per account (more once the account has bought credits once). Each bucket uses 2 (split + create shipment).
- Gemini: small daily allowance per model, resets at 1:30 pm India time.
- One request: up to 14 MB of files.
When everything is used up, the pages say so; manual splitting and manual shipment entry still work.

## Privacy: read this

Free models may log the documents and use them to improve their models. Invoices, B/Ls and health certificates
contain customer names, prices and quantities: use test documents, or a paid model, for real customer data.
