// Generated from https://api.fetchpan.com/v1/openapi.json (API 1.0.0) by scripts/types.mjs. Do not edit by hand.

export interface AccountOut {
  object?: "account"
  email?: string | null
  /** Traffic for fast downloads, a member's month included */
  balance_bytes: number
  /** null: not a member */
  membership?: MembershipOut | null
  free: FreeOut
  social: SocialAllowanceOut
  ocr: OcrAllowanceOut
  pdf: PdfAllowanceOut
}

export interface CheckoutIn {
  /** From GET /v1/packages */
  package_code: string
  method?: "card" | "crypto"
}

export interface CheckoutOut {
  id: string
  object?: "checkout_session"
  status: string
  package_code: string
  url?: string | null
  amount_usd?: number | null
  created_at?: string | null
}

export interface DownloadLinkOut {
  object?: "download_link"
  tier: "free" | "fast"
  /** On fetchpan.com; supports HTTP Range (resume) */
  url: string
  expires_at: string
  max_rate_bps?: number | null
  /** Traffic held for this link by this request (0 when it already existed) */
  cost_bytes?: number
}

export interface DriveFileList {
  object?: "list"
  data: Array<DriveFileOut>
  has_more: boolean
  next_cursor?: string | null
}

export interface DriveFileOut {
  id: string
  object?: "drive_file"
  status: "saving" | "ready" | "failed"
  name: string
  size_bytes?: number | null
  /** video · audio · image · archive · file */
  type: string
  folder_id?: string | null
  job_id?: string | null
  progress?: DriveProgressOut | null
  error?: Record<string, unknown> | null
  created_at?: string | null
  /** Only for files extracted from an archive: when they are deleted */
  expires_at?: string | null
}

export interface DriveFolderOut {
  id: string
  name: string
  /** The folder it is in; null at the top */
  parent_id?: string | null
}

export interface DriveLinkOut {
  object?: "drive_link"
  url: string
  expires_at: string
}

export interface DriveOut {
  object?: "drive"
  used_bytes: number
  quota_bytes: number
  file_count: number
  folders: Array<DriveFolderOut>
}

export interface DriveProgressOut {
  /** fetching · saving */
  stage?: string | null
  percent?: number | null
  done_bytes?: number | null
  total_bytes?: number | null
}

export interface DriveSaveIn {
  /** A job of this account, finished or on its way */
  job_id: string
  /** Left out: the top of the drive */
  folder_id?: string | null
}

export interface FastOfferOut {
  available: boolean
  cost_bytes: number
  balance_bytes: number
}

export interface FileOut {
  name: string | null
  size_bytes: number | null
}

export interface FolderFileOut {
  index: number
  name: string
  /** Its folders inside the downloaded one, joined with /; empty at the top */
  path: string
  size_bytes?: number | null
  /** Its part of the quote: send it as max_cost_bytes with its link. null: the share gives no size */
  cost_bytes?: number | null
  status: "waiting" | "queued" | "running" | "succeeded" | "failed" | "skipped"
  /** Make its link with POST /v1/jobs/{job_id}/links; null while waiting */
  job_id?: string | null
  error_code?: string | null
}

export interface FolderIn {
  /** From POST /v1/shares */
  share_id: string
  /** A folder's file_id; 0 is everything in the share */
  folder_id?: string
  /** Refuse (409 quote_changed) if the quote is higher, or a size is unknown */
  max_cost_bytes?: number | null
}

export interface FolderOut {
  id: string
  object?: "folder"
  status: "running" | "finished" | "canceled"
  name?: string | null
  file_count: number
  size_bytes: number
  /** Files by status */
  counts: Record<string, number>
  created_at: string
  /** One page of its files, in folder order */
  files: Array<FolderFileOut>
  next_cursor?: string | null
}

export interface FolderQuoteIn {
  /** A folder's file_id; 0 is everything in the share */
  folder_id?: string
}

export interface FolderQuoteOut {
  object?: "folder_quote"
  share_id: string
  folder_id: string
  /** false: the listing stopped early, so the totals are partial */
  complete: boolean
  /** Why it stopped (time, site_trouble, too_many_files, …) */
  stopped?: string | null
  file_count: number
  folder_count: number
  size_bytes: number
  /** Files the share gives no size for: not in size_bytes and cost_bytes */
  unknown_sizes: number
  /** Traffic that downloading every file uses */
  cost_bytes: number
  balance_bytes: number
}

export interface FreeOfferOut {
  available: boolean
  /** Why not, when not available (daily_limit, too_big, …) */
  reason?: string | null
  retry_after_s?: number | null
  max_rate_bps?: number | null
}

export interface FreeOut {
  files_per_day: number
  files_left_today: number
  max_file_bytes: number
  max_rate_bps: number
  resets_at?: string | null
}

export interface HTTPValidationError {
  detail?: Array<ValidationError>
}

export interface JobIn {
  /** A link, or the whole share text as the user pasted it (link and code) */
  url?: string | null
  /** The share's extraction code */
  password?: string | null
  /** From POST /v1/shares, with file_id */
  share_id?: string | null
  /** A file of that share */
  file_id?: string | null
}

export interface JobList {
  object?: "list"
  data: Array<JobOut>
  has_more: boolean
  next_cursor?: string | null
}

export interface JobOut {
  id: string
  object?: "job"
  status: "queued" | "running" | "succeeded" | "failed" | "canceled"
  /** The link's host, such as pan.quark.cn */
  site?: string | null
  file?: FileOut | null
  progress?: ProgressOut | null
  error?: Record<string, unknown> | null
  offers?: OffersOut | null
  links?: Array<DownloadLinkOut>
  /** A torrent's main file came: its other files, such as subtitles */
  more_files?: MoreFilesOut | null
  created_at?: string | null
}

export interface LinkIn {
  tier: "free" | "fast"
  /** Fast: refuse (409 quote_changed) if it would cost more */
  max_cost_bytes?: number | null
}

export interface MediaOut {
  index: number
  type: "video" | "photo" | "file"
  job_id?: string | null
  status: "queued" | "running" | "succeeded" | "failed" | "canceled"
  filename?: string | null
  size_bytes?: number | null
  url?: string | null
  expires_at?: string | null
  error?: string | null
}

export interface MembershipOut {
  plan: "month" | "year"
  /** canceled: paid until period_end, not renewed */
  status: "active" | "past_due" | "canceled"
  renews: boolean
  period_end?: string | null
  traffic_per_month_bytes: number
  /** Part of balance_bytes */
  traffic_left_this_month_bytes: number
  month_ends_at?: string | null
  /** Speech written out without traffic */
  transcription_seconds_per_month?: number | null
  transcription_seconds_left_this_month?: number | null
}

export interface MoreFilesOut {
  /** How many other files the torrent holds */
  count: number
  /** Lists them (GET /v1/shares/{share_id}/files), to pick from */
  share_id?: string | null
}

export interface OcrAllowanceOut {
  /** Free pictures a day; null for a member */
  pictures_per_day: number | null
  /** Free pictures left today; null for a member */
  pictures_left_today: number | null
  /** A member's pictures a month (UTC); null for other accounts */
  pictures_per_month?: number | null
  /** A member's pictures left this month; null for other accounts */
  pictures_left_this_month?: number | null
}

export interface OcrOut {
  object?: "ocr_result"
  /** The picture's text in reading order, tables as Markdown; empty when it has none */
  text: string
  /** True when the text was too long and only its first part is here */
  partial: boolean
  /** Free pictures left today after this one; null for a member */
  free_left?: number | null
  /** A member's pictures left this month after this one; null for other accounts */
  member_left?: number | null
}

export interface OffersOut {
  free?: FreeOfferOut | null
  fast?: FastOfferOut | null
}

export interface PackageList {
  object?: "list"
  data: Array<PackageOut>
}

export interface PackageOut {
  code: string
  title: string
  bytes: number
  price_usd: number
}

export interface PdfAllowanceOut {
  /** Free pages a day (UTC), shared with fetchpan.com; null for a member */
  pages_per_day?: number | null
  pages_left_today?: number | null
  /** A member's pages a month (UTC); null for other accounts */
  pages_per_month?: number | null
  pages_left_this_month?: number | null
}

export interface PdfFilesOut {
  translated: string
  /** Each page of the original beside its translation */
  side_by_side: string
  /** The chosen pages as they were */
  original: string
}

export interface PdfIncompleteOut {
  page: number
  paragraphs: number
}

export interface PdfProgressOut {
  percent: number
  pages_done: number
}

export interface PdfTranslationIn {
  /** The language to translate into */
  language: "zh" | "zh-Hant" | "en" | "ja" | "ko" | "vi" | "es" | "fr" | "de" | "pt" | "ru" | "id"
  /** Names the translated file */
  filename?: string
  first_page?: number
  /** Left out: to the end of the document, or as far as the pages left allow, at most 300 */
  last_page?: number | null
  /** Opens a locked PDF; not kept */
  password?: string | null
  /** A finished translation: the same pages into another language, with no upload */
  source_id?: string | null
}

export interface PdfTranslationList {
  object?: "list"
  data: Array<PdfTranslationOut>
}

export interface PdfTranslationOut {
  id: string
  object?: "pdf_translation"
  status: "awaiting_upload" | "queued" | "running" | "succeeded" | "failed"
  title: string
  language: "zh" | "zh-Hant" | "en" | "ja" | "ko" | "vi" | "es" | "fr" | "de" | "pt" | "ru" | "id"
  first_page: number
  /** The last page asked for; once finished, the last one translated */
  last_page: number
  /** How many pages the whole document has, known once finished */
  document_pages?: number | null
  progress: PdfProgressOut
  /** PUT the PDF here within an hour, up to 100 MB; no key is needed */
  upload_url?: string | null
  files?: PdfFilesOut | null
  /** Pages where some paragraphs kept the original: POST …/retry asks for them again, free */
  incomplete?: Array<PdfIncompleteOut>
  /** Pages left as they were */
  unchanged_pages?: Array<number>
  error?: Record<string, unknown> | null
  created_at: string
  /** When the files are deleted */
  expires_at?: string | null
}

/** RFC 9457 problem details. ``code`` is stable; other fields depend on it. */
export interface ProblemOut {
  type: string
  title: string
  status: number
  code: string
  detail?: string | null
  request_id?: string | null
  retry_after_s?: number | null
}

export interface ProgressOut {
  /** opening · cloud · fetching · packing · saving · queued */
  stage?: string | null
  percent?: number
  done_bytes?: number | null
  total_bytes?: number | null
  queue_ahead?: number | null
  eta_s?: number | null
  stalled?: boolean
}

export interface Segment {
  start_ms: number
  end_ms: number
  text: string
}

export interface ShareFileOut {
  id: string
  name: string
  is_folder: boolean
  size_bytes?: number | null
  /** What its author says of the file, on GameBanana: which game version it is for, or that it is outdated */
  note?: string | null
}

export interface ShareFiles {
  object?: "list"
  share_id: string
  folder_id: string
  data: Array<ShareFileOut>
  has_more: boolean
  next_cursor?: string | null
}

export interface ShareIn {
  url: string
  password?: string | null
}

export interface ShareOut {
  id: string
  object?: "share"
  /** The site's id, such as quark */
  site?: string | null
  folder_id: string
  files: Array<ShareFileOut>
  next_cursor?: string | null
  expires_at?: string | null
}

export interface SiteList {
  object?: "list"
  data: Array<SiteOut>
}

export interface SiteOut {
  id: string
  title: string
  status: "working" | "slow" | "down" | "unknown"
  free: boolean
  /** A fast download here uses file size × this */
  multiplier?: number
  checked_at?: string | null
}

export interface SocialAllowanceOut {
  posts_per_day: number
  posts_left_today: number
}

export interface SocialIn {
  /** The post's link, or the text the app copied */
  url: string
  tier?: "free" | "fast"
  /** Seconds to wait for the files */
  wait?: number
}

export interface SocialPostOut {
  id: string
  object?: "social_post"
  status: "running" | "succeeded" | "failed"
  url: string
  platform?: string | null
  title?: string | null
  text?: string | null
  media: Array<MediaOut>
}

export interface SubtitleContent {
  object?: "list"
  subtitles_id: string
  language?: string | null
  data: Array<Segment>
}

export interface SubtitlesIn {
  /** A video's link (YouTube, Bilibili, Douyin, TikTok, …) */
  url: string
}

export interface SubtitlesOut {
  id: string
  object?: "subtitles"
  status: "queued" | "running" | "transcription_offered" | "transcribing" | "succeeded" | "failed" | "canceled"
  url: string
  platform: string
  title?: string | null
  duration_s?: number | null
  source?: "captions" | "speech" | null
  language?: string | null
  partial?: boolean
  reason?: string | null
  offer?: TranscriptionOfferOut | null
  created_at: string
  finished_at?: string | null
}

export interface TranscriptionOfferOut {
  seconds: number
  free_seconds_left: number
  traffic_bytes: number
  needed_bytes: number
  balance_bytes: number
  enough: boolean
}

export interface TranslationIn {
  language: "zh" | "en" | "ja" | "ko" | "vi"
}

export interface TranslationOut {
  object?: "translation"
  subtitles_id: string
  language: string
  status: "not_started" | "queued" | "running" | "succeeded" | "failed"
}

export interface ValidationError {
  loc: Array<string | number>
  msg: string
  type: string
}

