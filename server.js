const express = require('express');
const path = require('path');
const crypto = require('crypto');
const app = express();

// ------------------------------------------------------------------
// Settings (change these in Render > Environment, not in code)
//   ANTHROPIC_API_KEY  required
//   CLAUDE_MODEL       AI model to use. Every change must be recorded in CHANGELOG.md
//                      and the test pack re-run before release.
//   SELFTEST_KEY       optional; if set, /api/selftest needs ?key=<value>
//   RATE_LIMIT_PER_HOUR optional; default 30 checks per visitor per hour
// ------------------------------------------------------------------
const MODEL = process.env.CLAUDE_MODEL || 'claude-sonnet-5-5';
const ANTHROPIC_URL = process.env.ANTHROPIC_URL || 'https://api.anthropic.com/v1/messages';
const MAX_TOKENS = 8000;                 // was 4000: long reports were being cut off mid-answer
const MAX_IMAGE_B64 = 6_500_000;         // about 5 MB image (AI provider limit)
const MAX_PDF_B64 = 13_000_000;          // about 10 MB PDF
const RATE_LIMIT = parseInt(process.env.RATE_LIMIT_PER_HOUR || '30', 10);

app.use(express.json({ limit: '50mb' }));
app.use(express.static(path.join(__dirname, '.'), { index: false }));

function log(event) {
  // One line per event, no document content. Visible in Render > Logs.
  console.log(JSON.stringify({ ts: new Date().toISOString(), model: MODEL, ...event }));
}

// Simple per-visitor rate limit (protects the API key from misuse)
const hits = new Map();
function rateLimited(ip) {
  const now = Date.now(), hour = 3600_000;
  const list = (hits.get(ip) || []).filter(t => now - t < hour);
  list.push(now); hits.set(ip, list);
  return list.length > RATE_LIMIT;
}

async function callModel(body) {
  const response = await fetch(ANTHROPIC_URL, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'anthropic-version': '2023-06-01',
      'x-api-key': (process.env.ANTHROPIC_API_KEY || '').trim()
    },
    body: JSON.stringify(body)
  });
  const data = await response.json();
  return { status: response.status, data };
}

app.get('/api/version', (req, res) => res.json({ model: MODEL }));

app.post('/api/proxy', async (req, res) => {
  const started = Date.now();
  const ip = (req.headers['x-forwarded-for'] || req.ip || '').split(',')[0].trim();
  if (!process.env.ANTHROPIC_API_KEY) return res.status(500).json({ error: { message: 'API key not configured' } });
  if (rateLimited(ip)) {
    log({ event: 'check_rejected', reason: 'rate_limit' });
    return res.status(429).json({ error: { message: 'Too many checks from this connection. Please try again in an hour.' } });
  }

  // Accept only the app's own request shape: one user message of images, PDFs and text
  const msgs = req.body && req.body.messages;
  if (!Array.isArray(msgs) || msgs.length !== 1 || msgs[0].role !== 'user' || !Array.isArray(msgs[0].content)) {
    return res.status(400).json({ error: { message: 'Unsupported request.' } });
  }
  const docHashes = [];
  for (const block of msgs[0].content) {
    if (!['image', 'document', 'text'].includes(block.type)) {
      return res.status(400).json({ error: { message: 'Unsupported content.' } });
    }
    const data = block.source && block.source.data;
    if (data) {
      const limit = block.type === 'document' ? MAX_PDF_B64 : MAX_IMAGE_B64;
      if (data.length > limit) {
        // Previously the data was silently cut off, corrupting the file. Now we refuse clearly.
        log({ event: 'check_rejected', reason: 'file_too_large', size: data.length });
        return res.status(413).json({ error: { message: 'A file is too large. Please upload a smaller scan or photo (under 5 MB per image, 10 MB per PDF).' } });
      }
      docHashes.push(crypto.createHash('sha256').update(data).digest('hex').slice(0, 12));
    }
  }

  const body = { model: MODEL, max_tokens: MAX_TOKENS, messages: msgs };
  try {
    const { status, data } = await callModel(body);
    log({
      event: 'check', http: status, docs: docHashes.length, doc_hashes: docHashes,
      stop_reason: data.stop_reason || null,
      in_tokens: data.usage && data.usage.input_tokens, out_tokens: data.usage && data.usage.output_tokens,
      ms: Date.now() - started, error: data.error ? data.error.message : undefined
    });
    res.status(status).json(data);
  } catch (err) {
    log({ event: 'check', http: 500, error: err.message, ms: Date.now() - started });
    res.status(500).json({ error: { message: err.message } });
  }
});

// ------------------------------------------------------------------
// Daily self-test: a tiny invoice with one planted error (28% GST on
// brake pads, HSN 8708, should be 18%). Passes only if the AI answers,
// the answer can be read, and the error is caught. Called every
// morning by .github/workflows/daily-check.yml; a failure emails the owner.
// ------------------------------------------------------------------
app.get('/api/selftest', async (req, res) => {
  const started = Date.now();
  if (process.env.SELFTEST_KEY && req.query.key !== process.env.SELFTEST_KEY) {
    return res.status(403).json({ ok: false, reason: 'forbidden' });
  }
  const prompt = `You are checking a GST tax invoice. Reference: HSN 8708 (motor vehicle parts) attracts 18% GST.
INVOICE INV/TEST/001, 13 Dec 2026, supplier GSTIN 27ABCDE1234F1Z5.
Line 1: Brake pad set, HSN 8708, qty 6, rate Rs 1,680, taxable Rs 10,080, GST 28% = Rs 2,822.40, total Rs 12,902.40.
Return ONLY this JSON: {"gstErrorFound": true or false, "appliedRate": number, "correctRate": number}`;
  try {
    const { status, data } = await callModel({ model: MODEL, max_tokens: 200, messages: [{ role: 'user', content: prompt }] });
    if (status !== 200 || data.error) throw new Error('AI call failed: ' + (data.error ? data.error.message : 'HTTP ' + status));
    const text = (data.content || []).map(c => c.text || '').join('');
    const m = text.match(/\{[\s\S]*\}/);
    if (!m) throw new Error('AI reply could not be read');
    const out = JSON.parse(m[0]);
    if (out.gstErrorFound !== true || Number(out.correctRate) !== 18) throw new Error('Planted GST error was not caught: ' + m[0]);
    log({ event: 'selftest', ok: true, ms: Date.now() - started });
    res.json({ ok: true, model: MODEL, ms: Date.now() - started });
  } catch (err) {
    log({ event: 'selftest', ok: false, error: err.message, ms: Date.now() - started });
    res.status(500).json({ ok: false, model: MODEL, reason: err.message });
  }
});

app.get('*', (req, res) => {
  res.sendFile(path.join(__dirname, 'index.html'));
});

const PORT = process.env.PORT || 3000;
app.listen(PORT, () => log({ event: 'startup', port: PORT }));
