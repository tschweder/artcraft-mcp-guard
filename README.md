# artcraft-mcp-guard

A small policy plugin for the DeepSeek Harness (DSH) agent runtime that makes the agent edit documents, images,
audio and video **through real application tools** instead of improvising with shell scripts.

## The problem

An AI agent asked to "put a logo on page 2 of this .docx" or "cut the first 10 seconds of this video" will usually
reach for whatever looks plausible: unzip the .docx and rewrite XML with Python, call `pandoc`, `ffmpeg`,
`libreoffice --convert-to`, ImageMagick. Sometimes that works. Often it silently breaks formatting, and nobody
checks the result.

On this setup the [ArtCraft](https://github.com/storytold) suite of 14 editors (WordCraft, PhotoCraft, FilmCraft,
PdfCraft, DeckCraft, GridCraft, …) is installed, and each app exposes its own MCP server with modelled commands
(between 12 and 397 tools per app). Fourteen separate bridge plugins make those MCP servers available to the agent.
What was missing was the *rule* that the agent must actually use them, plus a way to check at runtime that the
bridges are there.

## What this plugin does

1. **Adds a standing section to the system prompt** (`artcraft:media-router`, order 12000, after the first-party
   guidance and before the persona). It contains a routing table (file format → app → tool names), the two-step
   discovery pattern (`«craft»_mcp_tools`, then `«craft»_mcp_call`), and hard rules: no hand-rolled rewrites of
   Office files, no `pandoc`/`ffmpeg`/ImageMagick/`sox`/`qpdf` for media work unless the user asks or the app
   provably cannot do it, and always verify through the app's own read-back or a rendered image.
   The text is written as rules, not prose, because the failure it prevents is the model picking a plausible local
   command over the modelled one.
2. **Registers one diagnostics tool**, `artcraft_media_router_status`, that lists which of the 14 bridges are live in
   the current session and which CLIs are installed on disk:

```
ArtCraft media router
policy section: registered (order 12000)
CLI directory: ~/.dsh/crafts/bin

MCP  wordcraft      WordCraft     MCP bridge ready
MCP  photocraft     PhotoCraft    MCP bridge ready
…
bridges ready: 14/14
CLIs on disk (14): cadcraft-cli, deckcraft-cli, …
```

The policy can be switched off per profile (`config.enabled: false`) while the status tool stays.

## Files

| File | Purpose |
|---|---|
| `index.js` | The plugin: `name`, `inject`, `apply(ctx, config)`, the policy text and the status tool. ~200 lines, no runtime dependencies besides the harness itself. |
| `cordis.patch.yml` | The profile patch that inserts the plugin into a DSH profile. |
| `test/guard.test.js` | Unit tests with a fake harness context (prompt registry + tool registry). |

## Install into a DSH profile

```sh
dsh plugin --profile web add dsh-artcraft-plugin-<craft>@0.2.9   # one per craft (pin the version)
dsh plugin --profile web add file:/path/to/artcraft-mcp-guard    # this guard
```

Then in a session: `artcraft_media_router_status` should report `bridges ready: 14/14`.

Notes from running it:

- Pin the craft plugins to a version. A bare `dsh plugin add` resolved an older release from the mutable `latest` tag.
- Do not add `@deepseek-ai/dsh-mcp-client` to the profile: the public npm name resolves to a stale prerelease that
  does not match the runtime, and the craft plugins already provide the bridge.
- `@deepseek-ai/dsh-tools` is a peer dependency. It is provided by the harness; the version on the public npm
  registry is outdated.

## Tests

```sh
npm test      # node --test, Node >= 22.15, nothing to install
```

```
✔ plugin declares what it injects
✔ registers the routing policy as a literal prompt section after first-party guidance
✔ enabled: false keeps the status tool but drops the prompt rule
✔ status tool reports which craft bridges are live and which CLIs are on disk
✔ status tool survives a missing CLI directory
ℹ tests 5  pass 5  fail 0
```

The harness package is replaced by a two-line stub through a Node module resolve hook, so the tests run without DSH.

## Status

Used in a self-hosted DSH web profile (see [dsh-vm-gateway](https://github.com/tschweder/dsh-vm-gateway) for how that
runs). Small on purpose: the interesting part is the prompt design and the runtime check, not the amount of code.

## License

MIT
