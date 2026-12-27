// The client against a local stand-in for the API: headers, retries, problems, pages, uploads, waiting.
//   node --test
import assert from "node:assert/strict"
import { createServer } from "node:http"
import { after, before, test } from "node:test"

import { FetchPan, FetchPanError } from "../client.mjs"

const seen = []
let busy = 1
let polls = 0
let server
let fp

before(async () => {
  server = createServer(async (req, res) => {
    const chunks = []
    for await (const c of req) chunks.push(c)
    const body = Buffer.concat(chunks)
    const url = new URL(req.url, "http://x")
    seen.push({ method: req.method, path: url.pathname, query: Object.fromEntries(url.searchParams), headers: req.headers, body })
    const json = (status, data, headers = {}) => {
      res.writeHead(status, { "Content-Type": status >= 400 ? "application/problem+json" : "application/json", ...headers })
      res.end(JSON.stringify(data))
    }
    if (url.pathname === "/v1/me" && busy-- > 0) return json(429, { code: "rate_limited", status: 429 }, { "Retry-After": "0" })
    if (url.pathname === "/v1/me") return json(200, { object: "account", balance_bytes: 5 })
    if (url.pathname === "/v1/jobs" && req.method === "POST")
      return json(422, { code: "pick_required", status: 422, detail: "Pick a file", share_id: "s1", files: [{ id: "f1" }], request_id: "req_1" })
    if (url.pathname === "/v1/jobs")
      return url.searchParams.get("cursor") ? json(200, { object: "list", data: [{ id: "j3" }], has_more: false })
        : json(200, { object: "list", data: [{ id: "j1" }, { id: "j2" }], has_more: true, next_cursor: "c2" })
    if (url.pathname === "/v1/jobs/j1") return json(200, { id: "j1", status: ++polls < 3 ? "running" : "succeeded" })
    if (url.pathname === "/v1/ocr") return json(200, { object: "ocr_result", text: `${body.length} bytes`, partial: false })
    if (url.pathname === "/v1/pdf_translations") return json(201, { id: "p1", status: "awaiting_upload", upload_url: `http://${req.headers.host}/put/p1` })
    if (url.pathname === "/put/p1") return body.length > 4 ? json(200, { ok: true }) : json(415, { detail: { code: "not_pdf", message: "Not a PDF." } })
    if (url.pathname === "/v1/pdf_translations/p1")
      return req.method === "DELETE" ? (res.writeHead(204), res.end()) : json(200, { id: "p1", status: "succeeded", files: { translated: "https://x/t" } })
    if (url.pathname === "/v1/subtitles/s1/content") return res.end("1\n00:00:00,000 --> 00:00:01,000\nhi\n")
    if (url.pathname === "/v1/folders/d1")
      return url.searchParams.get("cursor")
        ? json(200, { id: "d1", status: "finished", files: [{ index: 2, status: "failed" }, { index: 3, status: "succeeded", job_id: "j3", cost_bytes: null }] })
        : json(200, { id: "d1", status: "finished", files: [{ index: 1, status: "succeeded", job_id: "j9", cost_bytes: 7 }], next_cursor: "1" })
    if (url.pathname === "/v1/jobs/j9/links") return json(201, { url: "https://x/1" })
    json(404, { code: "not_found", status: 404 })
  })
  await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve))
  fp = new FetchPan({ apiKey: "fp_test", baseUrl: `http://127.0.0.1:${server.address().port}/v1` })
})

after(() => server.close())

test("sends the key, and a 429 again after its Retry-After", async () => {
  assert.equal((await fp.account.get()).balance_bytes, 5)
  const calls = seen.filter((s) => s.path === "/v1/me")
  assert.equal(calls.length, 2)
  assert.equal(calls[1].headers.authorization, "Bearer fp_test")
  assert.match(calls[1].headers["user-agent"], /^fetchpan-node\//)
})

test("a problem becomes a FetchPanError with the whole answer", async () => {
  const error = await fp.jobs.create({ url: "https://pan.baidu.com/s/1x" }, { idempotencyKey: "k1" }).catch((e) => e)
  assert.ok(error instanceof FetchPanError)
  assert.deepEqual([error.status, error.code, error.requestId, error.problem.share_id], [422, "pick_required", "req_1", "s1"])
  const sent = seen.findLast((s) => s.path === "/v1/jobs" && s.method === "POST")
  assert.equal(sent.headers["idempotency-key"], "k1")
  assert.deepEqual(JSON.parse(sent.body), { url: "https://pan.baidu.com/s/1x" })
})

test("all() follows next_cursor", async () => {
  const ids = []
  for await (const job of fp.jobs.all({ status: "succeeded" })) ids.push(job.id)
  assert.deepEqual(ids, ["j1", "j2", "j3"])
  assert.equal(seen.findLast((s) => s.path === "/v1/jobs").query.cursor, "c2")
})

test("wait() long-polls until the job is done", async () => {
  assert.equal((await fp.jobs.wait("j1")).status, "succeeded")
  assert.equal(seen.filter((s) => s.path === "/v1/jobs/j1").at(-1).query.wait, "20")
})

test("folders: every ready file on every page, and a link never costs more than its quote", async () => {
  const ready = []
  for await (const file of fp.folders.ready("d1")) ready.push(file)
  assert.deepEqual(ready.map((f) => f.index), [1, 3])
  await fp.folders.createLink(ready[0])
  assert.deepEqual(JSON.parse(seen.at(-1).body), { tier: "fast", max_cost_bytes: 7 })
  const sent = seen.length
  assert.equal((await fp.folders.createLink(ready[1]).catch((e) => e)).code, "cost_unknown")
  assert.equal(seen.length, sent)
})

test("ocr.read sends the picture as the body with its type", async () => {
  const out = await fp.ocr.read(new Uint8Array([137, 80, 78, 71, 1]), { type: "image/png" })
  assert.equal(out.text, "5 bytes")
  assert.equal(seen.at(-1).headers["content-type"], "image/png")
})

test("pdf.translate creates, sends the file without the key, and waits; a refused file says why", async () => {
  const pdf = new TextEncoder().encode("%PDF-1.7")
  assert.equal((await fp.pdf.translate(pdf, { language: "en" })).files.translated, "https://x/t")
  const put = seen.find((s) => s.path === "/put/p1")
  assert.equal(put.headers.authorization, undefined)
  const error = await fp.pdf.upload(await fp.pdf.create({ language: "en" }), new Uint8Array(1)).catch((e) => e)
  assert.deepEqual([error.status, error.code], [415, "not_pdf"])
  assert.equal(await fp.pdf.delete("p1"), undefined)
})

test("a text answer comes back as text", async () => {
  assert.match(await fp.subtitles.content("s1", { format: "srt" }), /-->/)
})

test("no key: a clear error before any request", async () => {
  const before = seen.length
  const error = await new FetchPan({ apiKey: " ", baseUrl: "http://127.0.0.1:9/v1" }).account.get().catch((e) => e)
  assert.equal(error.code, "invalid_token")
  assert.equal(seen.length, before)
})
