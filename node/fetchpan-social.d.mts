import type { SocialPostOut } from "./types.js"

export * from "./client.mjs"
export { default } from "./client.mjs"

export interface PostItem {
  item: number
  status: string
  filename: string | null
  size_bytes: number | null
  /** On fetchpan.com; supports HTTP Range (resume). */
  download_url: string | null
  expires_at: string | null
  type: "video" | "photo" | "file"
}

export interface Post {
  status: SocialPostOut["status"]
  post_url: string
  site: string | null
  title: string | null
  items: PostItem[]
  /** The API's own answer. */
  post: SocialPostOut
}

/** The post's files once ready. `url` may be the whole share text an app copies. */
export declare function getPost(url: string, options?: { wait?: number; token?: string }): Promise<Post>
/** Download one file of the post into `folder`; resolves to its path. */
export declare function save(item: PostItem, folder?: string): Promise<string>
export declare function main(args?: string[]): Promise<void>
