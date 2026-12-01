# FetchPan MCP server: setup per app

Server: `https://fetchpan.com/mcp` (remote MCP, Streamable HTTP).

Social media posts (X, Douyin, Xiaohongshu, Instagram) work right away, without signing in: the tool
`download_social` returns the post's videos and photos as download URLs, and the photos as images inside its
answer. Cloud drives and file hosts use your FetchPan account: the app opens fetchpan.com once to sign you in.

## Claude Code

```bash
claude mcp add --transport http --scope user fetchpan https://fetchpan.com/mcp
```

## Claude (claude.ai) and ChatGPT

Settings → Connectors → Add custom connector → `https://fetchpan.com/mcp`

## Cursor

`~/.cursor/mcp.json`

```json
{
  "mcpServers": {
    "fetchpan": { "url": "https://fetchpan.com/mcp" }
  }
}
```

## VS Code

`.vscode/mcp.json`

```json
{
  "servers": {
    "fetchpan": { "type": "http", "url": "https://fetchpan.com/mcp" }
  }
}
```

## Codex

`~/.codex/config.toml`

```toml
[mcp_servers.fetchpan]
url = "https://fetchpan.com/mcp"
```

## Claude Desktop

`claude_desktop_config.json`

```json
{
  "mcpServers": {
    "fetchpan": { "command": "npx", "args": ["-y", "mcp-remote", "https://fetchpan.com/mcp"] }
  }
}
```

## Everything on one computer at once

macOS / Linux: connects Claude Code, Codex, Cursor and WorkBuddy, after one click in the browser.

```bash
curl -fsSL https://fetchpan.com/setup.sh | sh
```

## Tools

| Tool | What it does |
| --- | --- |
| `download_social` | A post on X, Douyin, Xiaohongshu or Instagram → its videos and photos (photos also as images). No sign-in. |
| `download` | Any supported link → a download URL; a social link answers as `download_social`. |
| `get_subtitles` | A YouTube, Bilibili or Douyin video → its subtitles as timed text. |
| `get_job`, `get_download_link`, `cancel_job` | Follow a file that is still being fetched. |
| `list_files` | Open a folder of a Quark, PikPak or Baidu share. |
| `check_link`, `list_supported_sites` | Is a site supported and working right now. |

Full docs: [fetchpan.com/mcp-server](https://fetchpan.com/mcp-server)
