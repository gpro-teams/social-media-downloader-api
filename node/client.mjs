// FetchPan API client: every endpoint of https://api.fetchpan.com/v1, Node 18+ (or any runtime with fetch), no
// dependencies. Docs: https://developer.fetchpan.com/docs · Reference: https://developer.fetchpan.com/reference
//
//   import { FetchPan } from "fetchpan"
//   const fp = new FetchPan()                       // FETCHPAN_API_KEY (or FETCHPAN_TOKEN) from the environment
//   const job = await fp.jobs.create({ url: "https://pan.quark.cn/s/abc123 提取码：8k2d" })
//   const done = await fp.jobs.wait(job.id)
//   const link = await fp.jobs.createLink(done.id, { tier: "free" })

export const API_BASE = "https://api.fetchpan.com/v1"
export const VERSION = "1.4.0"

/** A problem answer (RFC 9457) or a failed request. Branch on `code`: it is stable; `detail` is for people. */
export class FetchPanError extends Error {
  constructor(status, problem = {}, headers) {
    const code = problem.code ?? (status ? `http_${status}` : "network_error")
    super(`FetchPan ${status || ""} ${code}${problem.detail ? `: ${problem.detail}` : ""}`.replace("  ", " "))
    this.name = "FetchPanError"
    this.status = status
    this.code = code
    this.detail = problem.detail ?? null
    this.requestId = problem.request_id ?? headers?.get?.("x-request-id") ?? null
    const after = Number(headers?.get?.("retry-after") ?? problem.retry_after_s)
    this.retryAfter = Number.isFinite(after) && after >= 0 ? after : null
    /** The whole answer: share_id and files for pick_required, links for several_links, and so on. */
    this.problem = problem
  }
}

const sleep = (s) => new Promise((resolve) => setTimeout(resolve, s * 1000))
// transcription_offered is not here: it waits for you (subtitles.transcribe), not for FetchPan.
const WAITING = new Set(["queued", "running", "transcribing", "saving"])

export class FetchPan {
  /**
   * @param {object} [options]
   * @param {string} [options.apiKey] an API key from https://developer.fetchpan.com/console/keys
   * @param {string} [options.baseUrl]
   * @param {number} [options.maxRetries] how many times a 429 or 503 is sent again after its Retry-After
   * @param {number} [options.timeoutMs] per request; long polls (`wait`) get their wait on top
   */
  constructor({ apiKey, baseUrl = API_BASE, maxRetries = 2, timeoutMs = 60_000, userAgent } = {}) {
    const env = globalThis.process?.env ?? {}
    this.apiKey = (apiKey || env.FETCHPAN_API_KEY || env.FETCHPAN_TOKEN || "").trim()
    this.baseUrl = baseUrl.replace(/\/+$/, "")
    this.maxRetries = maxRetries
    this.timeoutMs = timeoutMs
    this.userAgent = userAgent ?? `fetchpan-node/${VERSION} (+https://github.com/gpro-teams/social-media-downloader-api)`

    this.jobs = {
      /** Start a job from a link or a whole share text. 422 answers (pick_required, password_required,
       *  several_links) are FetchPanErrors whose `problem` holds what to send next. */
      create: (body, { wait, idempotencyKey } = {}) =>
        this.request("POST", "/jobs", { body, query: { wait }, idempotencyKey }),
      get: (id, { wait } = {}) => this.request("GET", `/jobs/${enc(id)}`, { query: { wait } }),
      list: ({ limit, cursor, status } = {}) => this.request("GET", "/jobs", { query: { limit, cursor, status } }),
      /** Every job, newest first, page by page. */
      all: (filters = {}) => this.#pages((cursor) => this.jobs.list({ ...filters, cursor })),
      cancel: (id) => this.request("POST", `/jobs/${enc(id)}/cancel`),
      createLink: (id, body = { tier: "free" }, { idempotencyKey } = {}) =>
        this.request("POST", `/jobs/${enc(id)}/links`, { body, idempotencyKey }),
      /** Long-polls until the job is no longer queued or running (or `timeoutS` passes). */
      wait: (id, { timeoutS = 1800 } = {}) => this.#until(() => this.jobs.get(id, { wait: 20 }), timeoutS),
    }
    this.shares = {
      open: (body) => this.request("POST", "/shares", { body }),
      files: (id, { folderId, cursor } = {}) =>
        this.request("GET", `/shares/${enc(id)}/files`, { query: { folder_id: folderId, cursor } }),
    }
    this.folders = {
      /** What a whole folder of a Quark share holds and the traffic it uses. Downloads nothing; up to a minute. */
      quote: (shareId, { folderId } = {}) =>
        this.request("POST", `/shares/${enc(shareId)}/quote`, { body: folderId ? { folder_id: folderId } : {}, extraS: 60 }),
      create: (body, { idempotencyKey } = {}) => this.request("POST", "/folders", { body, idempotencyKey, extraS: 60 }),
      /** The download and one page of its files. */
      get: (id, { limit, cursor } = {}) => this.request("GET", `/folders/${enc(id)}`, { query: { limit, cursor } }),
      cancel: (id) => this.request("POST", `/folders/${enc(id)}/cancel`),
      /** Every file as it stands now, page by page. */
      files: (id) => this.#folderFiles(id),
      /** Each file once it is ready to download, until the folder is done (or `timeoutS` passes). */
      ready: (id, { timeoutS = 6 * 3600 } = {}) => this.#folderReady(id, timeoutS),
      /** A file's fast link, for no more traffic than its part of the quote. */
      createLink: async (file, { maxCostBytes = file.cost_bytes, idempotencyKey } = {}) => {
        if (maxCostBytes === null || maxCostBytes === undefined) {
          throw new FetchPanError(0, { code: "cost_unknown", detail: "The share gives no size for this file: pass maxCostBytes." })
        }
        return this.jobs.createLink(file.job_id, { tier: "fast", max_cost_bytes: maxCostBytes }, { idempotencyKey })
      },
    }
    this.social = {
      createPost: (body, { idempotencyKey } = {}) => this.request("POST", "/social/posts", { body, idempotencyKey }),
      getPost: (id, { wait } = {}) => this.request("GET", `/social/posts/${enc(id)}`, { query: { wait } }),
      /** The post once its files are ready (or `timeoutS` passes). */
      download: async (url, { tier, timeoutS = 300 } = {}) => {
        const post = await this.social.createPost({ url, ...(tier ? { tier } : {}), wait: 20 })
        return WAITING.has(post.status) ? this.#until(() => this.social.getPost(post.id, { wait: 20 }), timeoutS) : post
      },
    }
    this.subtitles = {
      create: (body, { wait, idempotencyKey } = {}) =>
        this.request("POST", "/subtitles", { body, query: { wait }, idempotencyKey }),
      get: (id, { wait } = {}) => this.request("GET", `/subtitles/${enc(id)}`, { query: { wait } }),
      /** Agree to have the speech written out, when the video has no subtitles of its own. */
      transcribe: (id, { idempotencyKey } = {}) =>
        this.request("POST", `/subtitles/${enc(id)}/transcription`, { idempotencyKey }),
      /** `format`: srt, vtt, txt or json; `language` for a translation. */
      content: (id, { format, language } = {}) =>
        this.request("GET", `/subtitles/${enc(id)}/content`, { query: { format, language } }),
      translate: (id, language, { idempotencyKey } = {}) =>
        this.request("POST", `/subtitles/${enc(id)}/translations`, { body: { language }, idempotencyKey }),
      translation: (id, language) => this.request("GET", `/subtitles/${enc(id)}/translations/${enc(language)}`),
      wait: (id, { timeoutS = 1800 } = {}) => this.#until(() => this.subtitles.get(id, { wait: 20 }), timeoutS),
    }
    this.ocr = {
      /** The text on a picture. `image`: bytes (Buffer, Uint8Array, ArrayBuffer, Blob); `type` its media type,
       *  read from a Blob when left out. JPEG, PNG, WebP, GIF or AVIF, at most 5 MB. */
      read: (image, { type, idempotencyKey } = {}) =>
        this.request("POST", "/ocr", { raw: image, contentType: type ?? image?.type ?? "image/png", idempotencyKey }),
    }
    this.pdf = {
      /** Start a translation: `language`, and first_page, last_page, password, filename or source_id if needed.
       *  Its `upload_url` takes the PDF. */
      create: (body, { idempotencyKey } = {}) => this.request("POST", "/pdf_translations", { body, idempotencyKey }),
      /** Send the PDF (bytes or a Blob, at most 100 MB) to a translation's `upload_url`. */
      upload: (translation, pdf) => this.#upload(translation.upload_url, pdf),
      get: (id, { wait } = {}) => this.request("GET", `/pdf_translations/${enc(id)}`, { query: { wait } }),
      list: () => this.request("GET", "/pdf_translations"),
      /** Once more for the paragraphs that kept the original (`incomplete`). */
      retry: (id, { idempotencyKey } = {}) => this.request("POST", `/pdf_translations/${enc(id)}/retry`, { idempotencyKey }),
      delete: async (id) => void (await this.request("DELETE", `/pdf_translations/${enc(id)}`)),
      wait: (id, { timeoutS = 1800 } = {}) => this.#until(() => this.pdf.get(id, { wait: 20 }), timeoutS),
      /** All of it: create, upload, wait. `files.translated` and `files.side_by_side` are the results. */
      translate: async (pdf, body, { timeoutS = 1800 } = {}) => {
        const made = await this.pdf.create(body)
        await this.pdf.upload(made, pdf)
        return this.pdf.wait(made.id, { timeoutS })
      },
    }
    this.drive = {
      /** The room of the member's drive and its folders. */
      get: () => this.request("GET", "/drive"),
      files: ({ folderId, limit, cursor } = {}) =>
        this.request("GET", "/drive/files", { query: { folder_id: folderId, limit, cursor } }),
      /** Every file, newest first, page by page. */
      all: (filters = {}) => this.#pages((cursor) => this.drive.files({ ...filters, cursor })),
      /** Keep a job's file. Uses the traffic of one fast download, once. */
      save: (jobId, { folderId, idempotencyKey } = {}) =>
        this.request("POST", "/drive/files", { body: { job_id: jobId, ...(folderId ? { folder_id: folderId } : {}) }, idempotencyKey }),
      file: (id, { wait } = {}) => this.request("GET", `/drive/files/${enc(id)}`, { query: { wait } }),
      /** Long-polls until the file is in the drive, or failed. */
      wait: (id, { timeoutS = 1800 } = {}) => this.#until(() => this.drive.file(id, { wait: 20 }), timeoutS),
      /** A download URL that uses no traffic and works for 12 hours. */
      createLink: (id, { idempotencyKey } = {}) => this.request("POST", `/drive/files/${enc(id)}/links`, { idempotencyKey }),
      delete: async (id) => void (await this.request("DELETE", `/drive/files/${enc(id)}`)),
    }
    this.sites = { list: () => this.request("GET", "/sites") }
    this.packages = { list: () => this.request("GET", "/packages") }
    this.account = { get: () => this.request("GET", "/me") }
    this.checkout = {
      /** A payment page for a person to open: pass `url` on to them. */
      create: (body, { idempotencyKey } = {}) => this.request("POST", "/checkout_sessions", { body, idempotencyKey }),
      get: (id) => this.request("GET", `/checkout_sessions/${enc(id)}`),
    }
  }

  /** One request; the parsed JSON answer, or a FetchPanError. */
  async request(method, path, { query, body, raw, contentType, idempotencyKey, extraS = 0 } = {}) {
    if (!this.apiKey && !["/sites", "/packages"].includes(path)) {
      throw new FetchPanError(401, {
        code: "invalid_token",
        detail: "Set FETCHPAN_API_KEY to an API key from https://developer.fetchpan.com/console/keys.",
      })
    }
    const url = new URL(this.baseUrl + path)
    for (const [k, v] of Object.entries(query ?? {})) if (v !== undefined && v !== null) url.searchParams.set(k, String(v))
    const headers = { Accept: "application/json", "User-Agent": this.userAgent }
    if (this.apiKey) headers.Authorization = `Bearer ${this.apiKey}`
    if (idempotencyKey) headers["Idempotency-Key"] = idempotencyKey
    let payload
    if (raw !== undefined) {
      headers["Content-Type"] = contentType
      payload = raw
    } else if (body !== undefined) {
      headers["Content-Type"] = "application/json"
      payload = JSON.stringify(body)
    }
    const wait = Number(query?.wait ?? body?.wait ?? 0) + extraS
    // A POST without an Idempotency-Key is not sent again after a network error: it may have gone through.
    const retryNetwork = method === "GET" || Boolean(idempotencyKey)
    for (let attempt = 0; ; attempt++) {
      let res
      try {
        res = await fetch(url, { method, headers, body: payload, signal: AbortSignal.timeout(this.timeoutMs + wait * 1000) })
      } catch (error) {
        if (retryNetwork && attempt < this.maxRetries) {
          await sleep(2 ** attempt)
          continue
        }
        throw Object.assign(new FetchPanError(0, { code: "network_error", detail: String(error?.message ?? error) }), { cause: error })
      }
      const type = res.headers.get("content-type") ?? ""
      const data = type.includes("json") ? await res.json().catch(() => ({})) : await res.text()
      if (res.ok) return data
      const error = new FetchPanError(res.status, typeof data === "object" ? data : { detail: String(data).slice(0, 200) }, res.headers)
      if ((res.status === 429 || res.status === 503) && attempt < this.maxRetries && error.retryAfter !== null && error.retryAfter <= 60) {
        await sleep(error.retryAfter || 1)
        continue
      }
      throw error
    }
  }

  /** The address is the permission: the API key is not sent there. Not sent again on an error: it may have arrived. */
  async #upload(url, body) {
    if (!url) throw new FetchPanError(0, { code: "no_upload_url", detail: "This translation takes no PDF any more: create a new one." })
    let res
    try {
      res = await fetch(url, { method: "PUT", headers: { "User-Agent": this.userAgent }, body, signal: AbortSignal.timeout(15 * 60_000) })
    } catch (error) {
      throw Object.assign(new FetchPanError(0, { code: "network_error", detail: String(error?.message ?? error) }), { cause: error })
    }
    const answer = await res.json().catch(() => ({}))
    if (!res.ok) throw new FetchPanError(res.status, { code: answer.detail?.code, detail: answer.detail?.message }, res.headers)
  }

  async #until(poll, timeoutS) {
    const end = Date.now() + timeoutS * 1000
    for (;;) {
      const asked = Date.now()
      const it = await poll()
      if (!WAITING.has(it.status) || Date.now() >= end) return it
      // The API holds each poll open while it works; one that comes back at once is not asked again at once.
      if (Date.now() - asked < 1000) await sleep(2)
    }
  }

  async *#folderFiles(id, first) {
    let page = first ?? (await this.folders.get(id, { limit: 500 }))
    for (;;) {
      yield* page.files
      if (!page.next_cursor) return
      page = await this.folders.get(id, { limit: 500, cursor: page.next_cursor })
    }
  }

  async *#folderReady(id, timeoutS) {
    const end = Date.now() + timeoutS * 1000
    const given = new Set()
    for (;;) {
      // The status is read before the files, so once it says done no file can still change after this round.
      const first = await this.folders.get(id, { limit: 500 })
      for await (const file of this.#folderFiles(id, first)) {
        if (file.status !== "succeeded" || given.has(file.index)) continue
        given.add(file.index)
        yield file
      }
      if (first.status !== "running" || Date.now() >= end) return
      await sleep(5)
    }
  }

  async *#pages(page) {
    let cursor
    do {
      const list = await page(cursor)
      yield* list.data
      cursor = list.has_more ? list.next_cursor : undefined
    } while (cursor)
  }
}

const enc = encodeURIComponent

export default FetchPan
