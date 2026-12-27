import type {
  AccountOut, CheckoutIn, CheckoutOut, DownloadLinkOut, DriveFileList, DriveFileOut, DriveLinkOut, DriveOut, FolderFileOut, FolderIn, FolderOut,
  FolderQuoteOut, JobIn, JobList, JobOut, LinkIn, OcrOut, PackageList, PdfTranslationIn, PdfTranslationList, PdfTranslationOut,
  ShareFiles, ShareIn, ShareOut, SiteList, SocialIn, SocialPostOut, SubtitleContent, SubtitlesIn, SubtitlesOut,
  TranslationIn, TranslationOut,
} from "./types.js"

export * from "./types.js"

export declare const API_BASE: string
export declare const VERSION: string

export interface ClientOptions {
  /** An API key from https://developer.fetchpan.com/console/keys. Default: FETCHPAN_API_KEY, then FETCHPAN_TOKEN. */
  apiKey?: string
  baseUrl?: string
  /** How many times a 429 or 503 is sent again after its Retry-After. Default 2. */
  maxRetries?: number
  /** Per request, in milliseconds; long polls get their wait on top. Default 60000. */
  timeoutMs?: number
  userAgent?: string
}

export interface Sent { idempotencyKey?: string }
export interface Waits { wait?: number }

/** A problem answer (RFC 9457) or a failed request. Branch on `code`; `detail` is for people. */
export declare class FetchPanError extends Error {
  status: number
  code: string
  detail: string | null
  requestId: string | null
  /** Seconds to wait before sending it again, when the API said so. */
  retryAfter: number | null
  /** The whole answer: `share_id` and `files` for pick_required, `links` for several_links, and so on. */
  problem: Record<string, unknown>
}

export declare class FetchPan {
  constructor(options?: ClientOptions)
  jobs: {
    create(body: JobIn, options?: Waits & Sent): Promise<JobOut>
    get(id: string, options?: Waits): Promise<JobOut>
    list(options?: { limit?: number; cursor?: string; status?: JobOut["status"] }): Promise<JobList>
    all(filters?: { limit?: number; status?: JobOut["status"] }): AsyncGenerator<JobOut>
    cancel(id: string): Promise<JobOut>
    createLink(id: string, body?: LinkIn, options?: Sent): Promise<DownloadLinkOut>
    wait(id: string, options?: { timeoutS?: number }): Promise<JobOut>
  }
  shares: {
    open(body: ShareIn): Promise<ShareOut>
    files(id: string, options?: { folderId?: string; cursor?: string }): Promise<ShareFiles>
  }
  folders: {
    quote(shareId: string, options?: { folderId?: string }): Promise<FolderQuoteOut>
    create(body: FolderIn, options?: Sent): Promise<FolderOut>
    get(id: string, options?: { limit?: number; cursor?: string }): Promise<FolderOut>
    cancel(id: string): Promise<FolderOut>
    files(id: string): AsyncGenerator<FolderFileOut>
    ready(id: string, options?: { timeoutS?: number }): AsyncGenerator<FolderFileOut>
    /** Throws `cost_unknown` when the file has no `cost_bytes` and no `maxCostBytes` is given. */
    createLink(file: FolderFileOut, options?: { maxCostBytes?: number } & Sent): Promise<DownloadLinkOut>
  }
  social: {
    createPost(body: SocialIn, options?: Sent): Promise<SocialPostOut>
    getPost(id: string, options?: Waits): Promise<SocialPostOut>
    download(url: string, options?: { tier?: SocialIn["tier"]; timeoutS?: number }): Promise<SocialPostOut>
  }
  subtitles: {
    create(body: SubtitlesIn, options?: Waits & Sent): Promise<SubtitlesOut>
    get(id: string, options?: Waits): Promise<SubtitlesOut>
    transcribe(id: string, options?: Sent): Promise<SubtitlesOut>
    /** JSON segments by default; srt, vtt and txt come back as the file's text. */
    content(id: string, options?: { format?: "json"; language?: string }): Promise<SubtitleContent>
    content(id: string, options: { format: "srt" | "vtt" | "txt"; language?: string }): Promise<string>
    translate(id: string, language: TranslationIn["language"], options?: Sent): Promise<TranslationOut>
    translation(id: string, language: string): Promise<TranslationOut>
    wait(id: string, options?: { timeoutS?: number }): Promise<SubtitlesOut>
  }
  ocr: {
    read(image: ArrayBuffer | ArrayBufferView | Blob, options?: { type?: string } & Sent): Promise<OcrOut>
  }
  pdf: {
    create(body: PdfTranslationIn, options?: Sent): Promise<PdfTranslationOut>
    upload(translation: PdfTranslationOut, pdf: ArrayBuffer | ArrayBufferView | Blob): Promise<void>
    get(id: string, options?: Waits): Promise<PdfTranslationOut>
    list(): Promise<PdfTranslationList>
    retry(id: string, options?: Sent): Promise<PdfTranslationOut>
    delete(id: string): Promise<void>
    wait(id: string, options?: { timeoutS?: number }): Promise<PdfTranslationOut>
    /** create, upload and wait in one. */
    translate(pdf: ArrayBuffer | ArrayBufferView | Blob, body: PdfTranslationIn, options?: { timeoutS?: number }): Promise<PdfTranslationOut>
  }
  /** A member's drive. */
  drive: {
    get(): Promise<DriveOut>
    files(options?: { folderId?: string; limit?: number; cursor?: string }): Promise<DriveFileList>
    all(filters?: { folderId?: string; limit?: number }): AsyncGenerator<DriveFileOut>
    save(jobId: string, options?: { folderId?: string } & Sent): Promise<DriveFileOut>
    file(id: string, options?: Waits): Promise<DriveFileOut>
    wait(id: string, options?: { timeoutS?: number }): Promise<DriveFileOut>
    createLink(id: string, options?: Sent): Promise<DriveLinkOut>
    delete(id: string): Promise<void>
  }
  sites: { list(): Promise<SiteList> }
  packages: { list(): Promise<PackageList> }
  account: { get(): Promise<AccountOut> }
  checkout: {
    create(body: CheckoutIn, options?: Sent): Promise<CheckoutOut>
    get(id: string): Promise<CheckoutOut>
  }
  request<T = unknown>(method: string, path: string, options?: {
    query?: Record<string, unknown>; body?: unknown; raw?: unknown; contentType?: string; idempotencyKey?: string
    /** Seconds on top of timeoutMs, for a request that takes long. */
    extraS?: number
  }): Promise<T>
}

export default FetchPan
