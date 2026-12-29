// SmarTuna · doc-ai
// Claude reads shipping documents for SmarTuna:
//   split    { path, pages }          one consolidated PDF in the Evidence storage → the documents inside it
//                                      (type, first and last page, document number)
//   extract  { bucket_id }            the documents of an Evidence bucket → shipment details for the shipment form
//   scan     { files:[{name, mime, data}] }   files picked in the shipment form (base64) → the same shipment details
// The Anthropic key stays here (secret ANTHROPIC_API_KEY). Files are read with the caller's own sign-in,
// so a user can only send documents their organisation may already open.
import { createClient } from 'jsr:@supabase/supabase-js@2';

const API = 'https://api.anthropic.com/v1/messages';
const MODEL = () => Deno.env.get('DOC_AI_MODEL') || 'claude-sonnet-5-5';
const MAX_BYTES = 30 * 1024 * 1024;     // all files of one request together
const CORS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
};
const json = (body, status = 200) => new Response(JSON.stringify(body), { status, headers: { ...CORS, 'Content-Type': 'application/json' } });

export const DOC_TYPES = ['Invoice', 'Bill of Lading', 'Packing List', 'Health Certificate', 'Certificate of Origin', 'Catch Certificate',
  'Phytosanitary Certificate', 'Customs Declaration', 'Insurance Certificate', 'Fumigation Certificate', 'Weight Note', 'Survey Report', 'Other'];

const b64 = (buf) => { let s = ''; const a = new Uint8Array(buf); for (let i = 0; i < a.length; i += 0x8000) s += String.fromCharCode(...a.subarray(i, i + 0x8000)); return btoa(s); };
function block(mime, data) {
  if (/pdf/i.test(mime)) return { type: 'document', source: { type: 'base64', media_type: 'application/pdf', data } };
  const m = /png|gif|webp/i.exec(mime || '');
  return { type: 'image', source: { type: 'base64', media_type: m ? 'image/' + m[0].toLowerCase() : 'image/jpeg', data } };
}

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
Give each document's type from the list, its first and last page (1-based), and its own number when you can read it. Report with the tool.`;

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
const EXTRACT_PROMPT = `These are the shipping documents of one shipment (invoice, packing list, bill of lading or air waybill, health certificate…).
Read them together and report the shipment with the tool.
Rules: dates as YYYY-MM-DD; weights in kg (convert when needed); "" for anything you cannot find, never a guess.
Exporter = seller / shipper; importer = buyer / consignee. Purchase order = the customer's order number (PO, order no, customer ref).
Give every product line separately. batch_codes are the lot or batch numbers, usually on the packing list or health certificate.
For an air waybill, put the AWB number in bl_no and the airline in shipping_line.
When two documents disagree on the same value, use the bill of lading for transport details and the invoice for commercial ones, and list the disagreement in conflicts.`;

async function ask(content, tool, maxTokens) {
  const key = Deno.env.get('ANTHROPIC_API_KEY');
  if (!key) throw Object.assign(new Error('The AI key is not set (secret ANTHROPIC_API_KEY).'), { status: 500 });
  const r = await fetch(API, {
    method: 'POST',
    headers: { 'content-type': 'application/json', 'x-api-key': key, 'anthropic-version': '2023-06-01' },
    body: JSON.stringify({ model: MODEL(), max_tokens: maxTokens, temperature: 0, tools: [tool], tool_choice: { type: 'tool', name: tool.name },
      messages: [{ role: 'user', content }] }),
  });
  const body = await r.json().catch(() => ({}));
  if (!r.ok) throw Object.assign(new Error('The AI could not read the documents: ' + ((body.error && body.error.message) || ('HTTP ' + r.status))), { status: 502 });
  const use = (body.content || []).find((c) => c.type === 'tool_use');
  if (!use) throw Object.assign(new Error('The AI gave no answer. Try again.'), { status: 502 });
  return { result: use.input, usage: body.usage || null };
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
      if (buf.byteLength > MAX_BYTES) return json({ error: 'The file is larger than 30 MB.' }, 413);
      const pages = Number(b.pages) || null;
      const { result, usage } = await ask([block('application/pdf', b64(buf)), { type: 'text', text: SPLIT_PROMPT(pages) }], SPLIT_TOOL, 2000);
      return json({ documents: cleanSplit(result.documents, pages), usage });
    }

    if (b.action === 'extract' || b.action === 'scan') {
      const parts = [], read = [];
      let total = 0;
      if (b.action === 'extract') {
        const { data: docs, error } = await sb.from('evidence_documents').select('id,doc_type,file_name,mime_type,storage_path').eq('bucket_id', b.bucket_id);
        if (error) return json({ error: 'The bucket could not be read.' }, 404);
        const use = (docs || []).filter((d) => d.storage_path && !/^split-placeholder\//.test(d.storage_path) && d.doc_type !== 'Document set');
        if (!use.length) return json({ error: 'This bucket has no documents to read yet.' }, 400);
        for (const d of use) {
          const { data } = await sb.storage.from('evidence').download(d.storage_path);
          if (!data) continue;
          const buf = await data.arrayBuffer(); total += buf.byteLength;
          if (total > MAX_BYTES) break;
          parts.push({ type: 'text', text: `Document: ${d.doc_type || 'type not set'} · ${d.file_name || ''}` }, block(d.mime_type || (/\.pdf$/i.test(d.file_name || '') ? 'application/pdf' : 'image/jpeg'), b64(buf)));
          read.push(d.id);
        }
      } else {
        for (const f of (b.files || []).slice(0, 12)) {
          const data = String(f.data || '').replace(/^data:[^,]*,/, '');
          total += data.length * 0.75; if (total > MAX_BYTES) break;
          parts.push({ type: 'text', text: `Document: ${f.type || 'type not set'} · ${f.name || ''}` }, block(f.mime || '', data));
          read.push(f.name);
        }
      }
      if (!parts.length) return json({ error: 'None of the documents could be opened.' }, 400);
      parts.push({ type: 'text', text: EXTRACT_PROMPT });
      const { result, usage } = await ask(parts, EXTRACT_TOOL, 6000);
      return json({ shipment: result, read, usage });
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
