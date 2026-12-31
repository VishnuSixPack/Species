// SmarTuna · doc-ai
// A free AI reads shipping documents for SmarTuna. Any of these keys can be set as Supabase secrets:
//   GEMINI_API_KEY      Google Gemini: opens PDFs itself
//   GROQ_API_KEY        Groq (qwen/qwen3.8-27b): reads page pictures only, 3 per request, so longer
//                       documents are read 3 pages at a time and the answers joined
//   OPENROUTER_API_KEY  OpenRouter free models
// They are tried in that order; when one is out of free allowance (or can't take the file), the next answers.
//   split    { path, pages, images? }  one consolidated PDF in the Evidence storage → the documents inside it
//                                      (images: the pages drawn by the browser, for models that cannot open PDFs)
//                                      (type, first and last page, document number)
//   extract  { bucket_id, doc_ids? }            the documents of an Evidence bucket → shipment details for the shipment form
//   scan     { files:[{name, mime, data}] }   files picked in the shipment form (base64) → the same shipment details
//   read     { bucket_id, doc_id, images? }    one Evidence document → what is printed on it, as printed
//                                      (labelled values, tables, stamps), no shipment template
// The keys stay here, never in the browser. Files are read with the caller's own sign-in,
// so a user can only send documents their organisation may already open.
import { createClient } from 'jsr:@supabase/supabase-js@2';

const GEMINI_API = (model) => `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent`;
const OPENROUTER_API = 'https://openrouter.ai/api/v1/chat/completions';
const GROQ_API = 'https://api.groq.com/openai/v1/chat/completions';
const GROQ_MODELS = () => list(env('GROQ_MODEL') || 'qwen/qwen3.8-27b');
const GROQ_MAX_IMAGES = 3;
// tried in order: when one model's free allowance is used up (or the name is retired), the next one answers
const DEFAULT_MODELS = 'gemini-3.8-flash,gemini-3.6-flash,gemini-3.5-flash-lite,gemini-3.1-flash-lite';
const env = (k) => (typeof Deno !== 'undefined' ? Deno.env.get(k) : (globalThis.process && process.env[k])) || '';
const list = (v) => v.split(',').map((m) => m.trim()).filter(Boolean);
const MODELS = () => list(env('GEMINI_MODEL') || DEFAULT_MODELS);
const OR_MODELS = () => list(env('OPENROUTER_MODEL') || 'openrouter/free');   // OpenRouter's free router: picks a free model that reads images and returns JSON
const OR_PDF_ENGINE = () => env('OPENROUTER_PDF_ENGINE') || 'cloudflare-ai';  // free; 'mistral-ocr' reads scans better ($2 per 1000 pages, needs credits)
const MAX_BYTES = 14 * 1024 * 1024;     // all files of one request together (Gemini takes about 20 MB per request once encoded)
const CORS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
};
const json = (body, status = 200) => new Response(JSON.stringify(body), { status, headers: { ...CORS, 'Content-Type': 'application/json' } });

export const DOC_TYPES = ['Invoice', 'Bill of Lading', 'Packing List', 'Health Certificate', 'Certificate of Origin', 'Catch Certificate',
  'Phytosanitary Certificate', 'Customs Declaration', 'Insurance Certificate', 'Fumigation Certificate', 'Weight Note', 'Survey Report', 'Other'];

const b64 = (buf) => { let s = ''; const a = new Uint8Array(buf); for (let i = 0; i < a.length; i += 0x8000) s += String.fromCharCode(...a.subarray(i, i + 0x8000)); return btoa(s); };
// parts are written once and turned into each provider's format when sent
function block(mime, data, name) {
  if (/pdf/i.test(mime)) return { file: { mime: 'application/pdf', data, name: name || 'document.pdf' } };
  const m = /png|webp|heic/i.exec(mime || '');
  return { file: { mime: m ? 'image/' + m[0].toLowerCase() : 'image/jpeg', data, name: name || 'image' } };
}
const text = (t) => ({ text: t });
const toGemini = (parts) => parts.map((p) => p.text != null ? { text: p.text } : { inlineData: { mimeType: p.file.mime, data: p.file.data } });
const toOpenRouter = (parts) => parts.map((p) => p.text != null ? { type: 'text', text: p.text }
  : /pdf/.test(p.file.mime) ? { type: 'file', file: { filename: p.file.name, file_data: `data:application/pdf;base64,${p.file.data}` } }
  : { type: 'image_url', image_url: { url: `data:${p.file.mime};base64,${p.file.data}` } });

/* ---------- the two questions ---------- */
const SPLIT_TOOL = {
  name: 'report_documents',
  description: 'Report every separate document contained in the PDF, in page order.',
  input_schema: {
    type: 'object', required: ['documents'],
    properties: {
      documents: { type: 'array', items: { type: 'object', required: ['type', 'first_page', 'last_page'], properties: {
        type: { type: 'string', enum: DOC_TYPES },
        first_page: { type: 'integer', minimum: 1 }, last_page: { type: 'integer', minimum: 1 },
        number: { type: 'string', description: 'The document\'s own number: invoice no, B/L no, certificate no…' },
        issuer: { type: 'string' },
        confidence: { type: 'string', enum: ['high', 'medium', 'low'] },
      } } },
    },
  },
};
const SPLIT_PROMPT = (pages) => `This PDF${pages ? ` (${pages} pages)` : ''} is a set of shipping documents scanned or saved together: for example a commercial invoice, a packing list, a bill of lading and a health certificate.
Find where each separate document starts and ends. Every page belongs to exactly one document, the documents are in page order, and together they cover every page from 1 to the last.
A document can run over several pages (continuation pages, annexes, attached lists belong to the document before them). Two documents of the same type with different numbers are two documents.
Give each document's type from the list, its first and last page (1-based), and its own number when you can read it. Answer only with JSON in the given shape.`;

const STR = { type: 'string' };
const EXTRACT_TOOL = {
  name: 'report_shipment',
  description: 'Report the shipment details read from the documents. Use "" for anything not found.',
  input_schema: {
    type: 'object', required: ['invoice', 'bill_of_lading', 'products', 'processing'],
    properties: {
      invoice: { type: 'object', properties: { invoice_no: STR, invoice_date: STR, purchase_order_no: STR, exporter_name: STR, exporter_country: STR,
        importer_name: STR, importer_country: STR, incoterms: STR, currency: STR, total_value: STR } },
      bill_of_lading: { type: 'object', properties: { bl_no: STR, shipping_line: STR, vessel_name: STR, voyage_no: STR, port_of_loading: STR, port_of_discharge: STR,
        departure_date: STR, arrival_date: STR, container_no: STR, seal_no: STR, number_of_packages: STR, gross_weight_kg: STR, net_weight_kg: STR } },
      products: { type: 'array', items: { type: 'object', properties: { product_name: STR, species_name: STR, hs_code: STR, number_of_packages: STR,
        gross_weight_kg: STR, net_weight_kg: STR, batch_codes: { type: 'array', items: STR } } } },
      processing: { type: 'object', properties: { processor_name: STR, processing_country: STR, processing_date: STR, expiry_date: STR } },
      health_certificate: { type: 'object', properties: { certificate_no: STR, issuing_authority: STR, establishment_no: STR, date: STR } },
      documents_read: { type: 'array', items: STR, description: 'Which documents were read, e.g. "Invoice INV-482"' },
      conflicts: { type: 'array', items: STR, description: 'Values that disagree between documents, e.g. "Container number: MSKU123 on the B/L, MSKU128 on the packing list"' },
    },
  },
};
/* read: a plain transcription of one document, for testing what the AI can see */
const READ_TOOL = {
  name: 'report_document',
  description: 'Everything printed on the document, copied as printed.',
  input_schema: {
    type: 'object', required: ['document_type', 'fields'],
    properties: {
      document_type: { type: 'string', description: 'The title printed on the document, e.g. "Commercial Invoice", "Bill of Lading", "Health Certificate".' },
      document_number: STR,
      document_date: STR,
      issued_by: { type: 'string', description: 'Company or authority that issued it, with address if printed.' },
      issued_to: { type: 'string', description: 'Consignee, buyer or addressee, with address if printed.' },
      fields: {
        type: 'array', description: 'Every labelled value on the document, in reading order.',
        items: { type: 'object', required: ['label', 'value'], properties: { label: STR, value: STR } },
      },
      tables: {
        type: 'array', description: 'Every table: item lines, packing details, containers, totals.',
        items: { type: 'object', required: ['columns', 'rows'], properties: {
          title: STR, columns: { type: 'array', items: STR }, rows: { type: 'array', items: { type: 'array', items: STR } } } },
      },
      notes: { type: 'string', description: 'Stamps, seals, signatures, handwriting, and anything unreadable.' },
    },
  },
};
const READ_PROMPT = (name, type) => `Read this document${name ? ` ("${name}"` + (type ? `, filed as ${type}` : '') + ')' : ''} and copy what is printed on it.
Rules:
- Copy labels and values exactly as printed: same words, same language, same number and date format. Do not translate, convert, round or reformat.
- Include every labelled value: reference numbers, dates, parties and addresses, ports and places, vessel and voyage, containers and seals, marks and numbers, weights, quantities, amounts and totals, terms, certificate statements.
- Put item lines and any other grid into tables: one row per printed line, columns as printed.
- Do not guess and do not invent. Leave out anything you cannot read, and say so in notes.
- Cover every page.
Answer only with JSON in the given shape.`;

const EXTRACT_PROMPT = `These are the shipping documents of one shipment (invoice, packing list, bill of lading or air waybill, health certificate…).
Read them together and answer only with JSON in the given shape. Use "" for anything not found.
Rules: dates as YYYY-MM-DD; weights in kg (convert when needed); "" for anything you cannot find, never a guess.
Exporter = seller / shipper; importer = buyer / consignee. Purchase order = the customer's order number (PO, order no, customer ref).
Give every product line separately. batch_codes are the lot or batch numbers, usually on the packing list or health certificate.
For an air waybill, put the AWB number in bl_no and the airline in shipping_line.
When two documents disagree on the same value, use the bill of lading for transport details and the invoice for commercial ones, and list the disagreement in conflicts.`;

const fail = (msg, status = 502) => Object.assign(new Error(msg), { status });
const parseJson = (out) => JSON.parse(String(out).trim().replace(/^```(?:json)?\s*|\s*```$/g, '').replace(/^[^{[]*/, '').replace(/[^}\]]*$/, ''));

async function geminiCall(model, key, parts, tool, maxTokens, withSchema) {
  const generationConfig = { responseMimeType: 'application/json', maxOutputTokens: maxTokens };
  if (withSchema) generationConfig.responseJsonSchema = tool.input_schema;
  const prompt = withSchema ? parts : [...parts, text('The JSON must follow this JSON schema:\n' + JSON.stringify(tool.input_schema))];
  const r = await fetch(GEMINI_API(model), {
    method: 'POST', headers: { 'content-type': 'application/json', 'x-goog-api-key': key },
    body: JSON.stringify({ contents: [{ role: 'user', parts: toGemini(prompt) }], generationConfig }),
  });
  return { r, body: await r.json().catch(() => ({})) };
}
/* one provider: returns the answer, or { busy } / { skip } to let the next one try */
async function viaGemini(key, parts, tool, maxTokens) {
  let busy = false, last = '';
  for (const model of MODELS()) {
    let { r, body } = await geminiCall(model, key, parts, tool, maxTokens, true);
    const msg = (body.error && body.error.message) || '';
    if (r.status === 400 && /responseJsonSchema|response_json_schema|schema/i.test(msg)) ({ r, body } = await geminiCall(model, key, parts, tool, maxTokens, false));
    if (r.status === 429) { busy = true; last = msg; continue; }          // this model's free allowance is used up: try the next
    if (r.status === 404) { last = msg; continue; }                        // model name not offered (any more): try the next
    if (r.status === 400 && /API key/i.test(msg)) return { error: 'The Gemini API key is not valid. Check the GEMINI_API_KEY secret.' };
    if (!r.ok) return { error: 'The AI could not read the documents: ' + (msg || ('HTTP ' + r.status)) };
    const cand = (body.candidates || [])[0] || {};
    const out = ((cand.content && cand.content.parts) || []).filter((p) => p.text && !p.thought).map((p) => p.text).join('');
    if (!out) return { error: cand.finishReason === 'SAFETY' || cand.finishReason === 'RECITATION' ? 'The AI declined to read this file.' : 'The AI gave no answer. Try again.' };
    try { return { result: parseJson(out), usage: body.usageMetadata || null, model }; }
    catch (_) { return { error: cand.finishReason === 'MAX_TOKENS' ? 'The answer was too long. Try fewer documents at a time.' : 'The AI answer could not be read. Try again.' }; }
  }
  return busy ? { busy: true } : { skip: 'No Gemini model answered' + (last ? ': ' + last : '.') };
}

async function openRouterCall(model, key, parts, tool, maxTokens, mode) {
  const content = toOpenRouter(mode === 'schema' ? parts : [...parts, text('Answer only with JSON that follows this JSON schema:\n' + JSON.stringify(tool.input_schema))]);
  const body = { model, max_tokens: maxTokens, messages: [{ role: 'user', content }] };
  if (mode === 'schema') body.response_format = { type: 'json_schema', json_schema: { name: tool.name, strict: false, schema: tool.input_schema } };
  else if (mode === 'object') body.response_format = { type: 'json_object' };
  if (parts.some((p) => p.file && /pdf/.test(p.file.mime))) body.plugins = [{ id: 'file-parser', pdf: { engine: OR_PDF_ENGINE() } }];
  const r = await fetch(OPENROUTER_API, {
    method: 'POST',
    headers: { 'content-type': 'application/json', authorization: 'Bearer ' + key, 'X-Title': 'SmarTuna' },
    body: JSON.stringify(body),
  });
  return { r, body: await r.json().catch(() => ({})) };
}
async function viaOpenRouter(key, parts, tool, maxTokens) {
  let busy = false, last = '';
  for (const model of OR_MODELS()) {
    let mode = 'schema', res;
    for (;;) {                                  // JSON schema → plain JSON mode → JSON asked for in words
      res = await openRouterCall(model, key, parts, tool, maxTokens, mode);
      const msg = (res.body.error && res.body.error.message) || '';
      if ((res.r.status === 400 || res.r.status === 404) && /response_format|json_schema|structured|json mode|No endpoints found/i.test(msg) && mode !== 'words') { mode = mode === 'schema' ? 'object' : 'words'; continue; }
      break;
    }
    const { r, body } = res, msg = (body.error && body.error.message) || '';
    if (r.status === 429) { busy = true; last = msg; continue; }
    if (r.status === 404) { last = msg; continue; }
    if (r.status === 401) return { error: 'The OpenRouter API key is not valid. Check the OPENROUTER_API_KEY secret.' };
    if (r.status === 402) return { error: 'OpenRouter needs credits for this request' + (OR_PDF_ENGINE() === 'mistral-ocr' ? ' (the mistral-ocr PDF reader is paid).' : '.') };
    if (!r.ok || body.error) return { error: 'The AI could not read the documents: ' + (msg || ('HTTP ' + r.status)) };
    const choice = (body.choices || [])[0] || {}, out = choice.message && choice.message.content;
    const textOut = Array.isArray(out) ? out.map((c) => c.text || '').join('') : (out || '');
    if (!textOut) return { error: 'The AI gave no answer. Try again.' };
    try { return { result: parseJson(textOut), usage: body.usage || null, model: body.model || model }; }
    catch (_) { return { error: choice.finish_reason === 'length' ? 'The answer was too long. Try fewer documents at a time.' : 'The AI answer could not be read. Try again.' }; }
  }
  return busy ? { busy: true } : { skip: 'No OpenRouter model answered' + (last ? ': ' + last : '.') };
}

/* ---------- Groq: pictures only, a few per request ---------- */
// join answers read in batches: strings keep the first answer that has one, lists are put together
function joinAnswers(a, b) {
  if (Array.isArray(a) || Array.isArray(b)) return [...(Array.isArray(a) ? a : []), ...(Array.isArray(b) ? b : [])];
  if (a && typeof a === 'object' && b && typeof b === 'object') {
    const out = { ...a };
    for (const k of Object.keys(b)) out[k] = !(k in a) ? b[k]
      : /^(notes?|conflicts)$/.test(k) && typeof a[k] === 'string' && typeof b[k] === 'string' && a[k] && b[k] && a[k] !== b[k] ? a[k] + ' ' + b[k]
      : joinAnswers(a[k], b[k]);
    return out;
  }
  return (a === '' || a == null) ? b : a;
}
// split answers read in batches: a document that runs over a batch edge comes back twice; join those
function joinSplit(docs) {
  const out = [];
  for (const d of [...docs].sort((x, y) => (x.first_page || 0) - (y.first_page || 0))) {
    const prev = out[out.length - 1];
    if (prev && prev.type === d.type && (d.first_page || 0) <= (prev.last_page || 0) + 1 && (!d.number || !prev.number || d.number === prev.number)) {
      prev.last_page = Math.max(prev.last_page || 0, d.last_page || 0); prev.number = prev.number || d.number;
    } else out.push({ ...d });
  }
  return out;
}
async function groqCall(model, key, content, tool, maxTokens, hide) {
  const body = { model, max_tokens: maxTokens, temperature: 0.2, response_format: { type: 'json_object' },
    messages: [{ role: 'user', content: [...content, { type: 'text', text: 'Answer only with JSON that follows this JSON schema:\n' + JSON.stringify(tool.input_schema) }] }] };
  if (hide) body.reasoning_format = 'hidden';
  for (let tries = 0; ; tries++) {
    const r = await fetch(GROQ_API, { method: 'POST', headers: { 'content-type': 'application/json', authorization: 'Bearer ' + key }, body: JSON.stringify(body) });
    const j = await r.json().catch(() => ({}));
    // tokens-per-minute limit: a short wait beats giving up (the free plan allows about one 3-page request a minute)
    if (r.status === 429 && tries < 2) {
      const ra = Number(r.headers.get('retry-after')) || Number((/try again in ([\d.]+)s/i.exec((j.error && j.error.message) || '') || [])[1]) || 0;
      if (ra > 0 && ra <= 45 && !/per day|TPD|RPD/i.test((j.error && j.error.message) || '')) { await new Promise((res) => setTimeout(res, ra * 1000 + 400)); continue; }
    }
    return { r, body: j };
  }
}
async function viaGroq(key, parts, tool, maxTokens) {
  if (parts.some((p) => p.file && /pdf/.test(p.file.mime))) return { skip: 'Groq reads pictures, not PDFs.' };
  // units: a label followed by its picture ("Page 4" + image); the last text is the instruction
  const units = [], lead = []; let pending = null;
  const prompt = [...parts].reverse().find((p) => p.text != null);
  for (const p of parts) {
    if (p === prompt) continue;
    if (p.text != null) { if (pending) lead.push(pending); pending = p; continue; }
    units.push(pending ? [pending, p] : [p]); pending = null;
  }
  const batches = [];
  for (let i = 0; i < units.length; i += GROQ_MAX_IMAGES) batches.push(units.slice(i, i + GROQ_MAX_IMAGES));
  if (!batches.length) batches.push([]);
  let busy = false, last = '';
  for (const model of GROQ_MODELS()) {
    let joined = null, usage = null, failed = null;
    for (const [n, batch] of batches.entries()) {
      const note = batches.length > 1 ? `\n(You are seeing part ${n + 1} of ${batches.length} of the pages. Use the page numbers as labelled. A document may have started before these pages or go on after them: report only what you see here.)` : '';
      const content = [...lead, ...batch.flat(), text(prompt.text + note)].map((p) => p.text != null ? { type: 'text', text: p.text } : { type: 'image_url', image_url: { url: `data:${p.file.mime};base64,${p.file.data}` } });
      let { r, body } = await groqCall(model, key, content, tool, maxTokens, true);
      if (r.status === 400 && /reasoning_format/i.test((body.error && body.error.message) || '')) ({ r, body } = await groqCall(model, key, content, tool, maxTokens, false));
      const msg = (body.error && body.error.message) || '';
      if (r.status === 429) { busy = true; last = msg; failed = 'busy'; break; }
      if (r.status === 404 || (r.status === 400 && /model/i.test(msg) && /not found|decommissioned|does not exist/i.test(msg))) { last = msg; failed = 'skip'; break; }
      if (r.status === 401) return { error: 'The Groq API key is not valid. Check the GROQ_API_KEY secret.' };
      if (!r.ok) return { error: 'The AI could not read the documents: ' + (msg || ('HTTP ' + r.status)) };
      const out = String((((body.choices || [])[0] || {}).message || {}).content || '').replace(/<think>[\s\S]*?<\/think>/g, '');
      let part;
      try { part = parseJson(out); } catch (_) { return { error: 'The AI answer could not be read. Try again.' }; }
      joined = joined == null ? part : joinAnswers(joined, part);
      usage = body.usage || usage;
    }
    if (failed) continue;
    if (tool === SPLIT_TOOL && joined && Array.isArray(joined.documents)) joined.documents = joinSplit(joined.documents);
    return { result: joined || {}, usage, model: 'groq/' + model + (batches.length > 1 ? ` (${batches.length} batches)` : '') };
  }
  return busy ? { busy: true } : { skip: 'No Groq model answered' + (last ? ': ' + last : '.') };
}

/* parts: what every provider gets; imageParts: the same pages as pictures, for providers that cannot open PDFs */
export async function ask(parts, tool, maxTokens, imageParts) {
  const providers = [];
  if (env('GEMINI_API_KEY')) providers.push(() => viaGemini(env('GEMINI_API_KEY'), parts, tool, maxTokens));
  if (env('GROQ_API_KEY')) providers.push(() => viaGroq(env('GROQ_API_KEY'), imageParts || parts, tool, maxTokens));
  if (env('OPENROUTER_API_KEY')) providers.push(() => viaOpenRouter(env('OPENROUTER_API_KEY'), imageParts || parts, tool, maxTokens));
  if (!providers.length) throw fail('The AI key is not set (secret GROQ_API_KEY, OPENROUTER_API_KEY or GEMINI_API_KEY).', 500);
  let busy = false, skip = '', error = '';
  for (const p of providers) {
    const res = await p();
    if (res.result) return res;
    if (res.busy) busy = true; else if (res.skip) skip = res.skip; else if (res.error && !error) error = res.error;
  }
  if (error) throw fail(error, /key is not valid/.test(error) ? 500 : 502);
  if (busy) throw fail('The free AI allowance is used up for now. Try again later (Gemini resets at 1:30 pm India time; Groq and OpenRouter limit requests per minute and per day).', 429);
  if (/pictures, not PDFs/.test(skip)) throw fail('Groq reads page pictures, not PDFs. Use the AI button on a document (it sends the pages as pictures), or add a Gemini or OpenRouter key for this step.', 400);
  throw fail(skip + ' Check the model secrets.');
}

/* read: drop empty or junk values (a stray "]}}," is not a value) */
const junk = (v) => v == null || /^[\s\[\]{}(),.:;"'`|\\/-]*$/.test(String(v));
export function cleanRead(r) {
  r = r && typeof r === 'object' ? r : {};
  const str = (v) => (junk(v) ? '' : String(v).trim());
  const fields = (Array.isArray(r.fields) ? r.fields : []).map((f) => ({ label: str(f && f.label), value: str(f && f.value) })).filter((f) => f.value);
  const tables = (Array.isArray(r.tables) ? r.tables : []).map((t) => {
    const columns = (Array.isArray(t && t.columns) ? t.columns : []).map(str);
    const rows = (Array.isArray(t && t.rows) ? t.rows : []).map((row) => (Array.isArray(row) ? row : row && typeof row === 'object' ? Object.values(row) : [row]).map(str)).filter((row) => row.some(Boolean));
    return { title: str(t && t.title), columns, rows };
  }).filter((t) => t.rows.length);
  return { document_type: str(r.document_type), document_number: str(r.document_number), document_date: str(r.document_date),
    issued_by: str(r.issued_by), issued_to: str(r.issued_to), fields, tables, notes: str(r.notes) };
}

/* split: make the answer a clean cover of pages 1..N */
export function cleanSplit(docs, pages) {
  let list = (docs || []).filter((d) => d && d.first_page >= 1).map((d) => ({ ...d, last_page: Math.max(d.first_page, d.last_page || d.first_page) }))
    .sort((a, b) => a.first_page - b.first_page);
  if (pages) list = list.filter((d) => d.first_page <= pages).map((d) => ({ ...d, last_page: Math.min(d.last_page, pages) }));
  const out = [];
  for (const d of list) {
    const prev = out[out.length - 1];
    if (prev && d.first_page <= prev.last_page) { if (d.last_page > prev.last_page) d.first_page = prev.last_page + 1; else continue; }
    if (prev && d.first_page > prev.last_page + 1) prev.last_page = d.first_page - 1;      // a gap joins the document before it
    out.push(d);
  }
  if (out.length) { out[0].first_page = 1; if (pages) out[out.length - 1].last_page = pages; }
  return out;
}

export async function handle(req, env, userClient) {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: CORS });
  if (req.method !== 'POST') return json({ error: 'Use POST.' }, 405);
  const sb = await userClient(req);
  if (!sb) return json({ error: 'Sign in to use document reading.' }, 401);
  let b; try { b = await req.json(); } catch (_) { return json({ error: 'Bad request.' }, 400); }

  try {
    if (b.action === 'split') {
      const path = String(b.path || '');
      if (!path) return json({ error: 'No file given.' }, 400);
      const { data, error } = await sb.storage.from('evidence').download(path);
      if (error || !data) return json({ error: 'That file could not be opened.' }, 404);
      const buf = await data.arrayBuffer();
      if (buf.byteLength > MAX_BYTES) return json({ error: 'The file is larger than 14 MB. Split it by hand, or save it smaller.' }, 413);
      const pages = Number(b.pages) || null;
      const imgs = Array.isArray(b.images) ? b.images.slice(0, 40) : [];
      const pageParts = imgs.length ? [...imgs.flatMap((d, i) => [text(`Page ${i + 1}`), block('image/jpeg', String(d).replace(/^data:[^,]*,/, ''))]), text(SPLIT_PROMPT(imgs.length))] : null;
      const { result, usage, model } = await ask([block('application/pdf', b64(buf), path.split('/').pop()), text(SPLIT_PROMPT(pages))], SPLIT_TOOL, 8000, pageParts);
      return json({ documents: cleanSplit(result.documents, pages), usage, model });
    }

    if (b.action === 'extract' || b.action === 'scan') {
      const parts = [], read = [];
      let total = 0;
      if (b.action === 'extract') {
        const { data: docs, error } = await sb.from('evidence_documents').select('id,doc_type,file_name,mime_type,storage_path').eq('bucket_id', b.bucket_id);
        if (error) return json({ error: 'The bucket could not be read.' }, 404);
        // doc_ids: read only these (a combined "Document set" too, when picked on purpose)
        const pick = Array.isArray(b.doc_ids) && b.doc_ids.length ? new Set(b.doc_ids.map(String)) : null;
        const use = (docs || []).filter((d) => d.storage_path && !/^split-placeholder\//.test(d.storage_path) && (pick ? pick.has(String(d.id)) : d.doc_type !== 'Document set'));
        if (!use.length) return json({ error: pick ? 'That document could not be found in this bucket.' : 'This bucket has no documents to read yet.' }, 400);
        for (const d of use) {
          const { data } = await sb.storage.from('evidence').download(d.storage_path);
          if (!data) continue;
          const buf = await data.arrayBuffer(); total += buf.byteLength;
          if (total > MAX_BYTES) break;
          parts.push(text(`Document: ${d.doc_type || 'type not set'} · ${d.file_name || ''}`), block(d.mime_type || (/\.pdf$/i.test(d.file_name || '') ? 'application/pdf' : 'image/jpeg'), b64(buf), d.file_name));
          read.push(d.id);
        }
      } else {
        for (const f of (b.files || []).slice(0, 12)) {
          const data = String(f.data || '').replace(/^data:[^,]*,/, '');
          total += data.length * 0.75; if (total > MAX_BYTES) break;
          parts.push(text(`Document: ${f.type || 'type not set'} · ${f.name || ''}`), block(f.mime || '', data, f.name));
          read.push(f.name);
        }
      }
      if (!parts.length) return json({ error: 'None of the documents could be opened.' }, 400);
      parts.push(text(EXTRACT_PROMPT));
      const { result, usage, model } = await ask(parts, EXTRACT_TOOL, 16000);
      return json({ shipment: result, read, usage, model });
    }
    if (b.action === 'read') {
      const { data: d, error } = await sb.from('evidence_documents').select('id,doc_type,file_name,mime_type,storage_path').eq('id', b.doc_id).eq('bucket_id', b.bucket_id).maybeSingle();
      if (error || !d || !d.storage_path) return json({ error: 'That document could not be found in this bucket.' }, 404);
      const { data: f } = await sb.storage.from('evidence').download(d.storage_path);
      if (!f) return json({ error: 'The file could not be opened.' }, 404);
      const buf = await f.arrayBuffer();
      if (buf.byteLength > MAX_BYTES) return json({ error: 'The file is larger than 14 MB.' }, 413);
      const mime = d.mime_type || (/\.pdf$/i.test(d.file_name || '') ? 'application/pdf' : 'image/jpeg');
      const prompt = text(READ_PROMPT(d.file_name, d.doc_type));
      // the pages as pictures, for models that cannot open a PDF (scans included)
      const imgs = Array.isArray(b.images) ? b.images.slice(0, 15) : [];
      const pageParts = imgs.length ? [...imgs.flatMap((x, i) => [text(`Page ${i + 1}`), block('image/jpeg', String(x).replace(/^data:[^,]*,/, ''))]), prompt] : null;
      const { result, usage, model } = await ask([block(mime, b64(buf), d.file_name), prompt], READ_TOOL, 12000, pageParts);
      return json({ document: cleanRead(result), usage, model, pages: imgs.length || null });
    }
    return json({ error: 'Unknown action.' }, 400);
  } catch (e) {
    return json({ error: e.message || 'Document reading failed.' }, e.status || 500);
  }
}

// the caller's own client: every read uses their sign-in and their organisation's rules
async function userClient(req) {
  const auth = req.headers.get('Authorization') || '';
  if (!/^Bearer\s+\S+/.test(auth)) return null;
  const sb = createClient(Deno.env.get('SUPABASE_URL'), Deno.env.get('SUPABASE_ANON_KEY'), { global: { headers: { Authorization: auth } }, auth: { persistSession: false } });
  const { data, error } = await sb.auth.getUser(auth.replace(/^Bearer\s+/, ''));
  return error || !data || !data.user ? null : sb;
}

if (typeof Deno !== 'undefined' && Deno.serve) Deno.serve((req) => handle(req, (k) => Deno.env.get(k), userClient));
