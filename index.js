/**
 * dsh-artcraft-guard — DSH policy layer for the ArtCraft MCP suite.
 *
 * The fourteen ArtCraft craft plugins (`dsh-artcraft-plugin-*`) each expose their
 * app's own MCP server as `«craft»_mcp_tools` / `«craft»_mcp_call`. This plugin adds
 * the missing half: a standing instruction in the system prompt that those tools
 * are the default and required route for document/audio/image/video work, so the
 * agent does not silently fall back to hand-rolled scripts, `pandoc`, `ffmpeg`,
 * LibreOffice or ad-hoc PIL/zip manipulation when a modelled app command exists.
 *
 * It also exposes one diagnostics tool, `artcraft_media_router_status`, listing
 * which craft MCP bridges (and which official `«craft»_*` tools) are registered
 * in the live session, so the routing table can be checked at runtime.
 *
 * @module dsh-artcraft-guard
 */

import { defineTool } from '@deepseek-ai/dsh-tools'
import { readdirSync } from 'node:fs'
import { join } from 'node:path'
import { homedir } from 'node:os'

/** Plugin identity. */
export const name = 'artcraft-guard'

/** The services this plugin reads: the prompt registry and the tool registry. */
export const inject = ['systemPrompt', 'tools']

/** Craft id → product name, in the suite's catalog order. */
export const CRAFTS = Object.freeze({
  wordcraft: 'WordCraft',
  photocraft: 'PhotoCraft',
  filmcraft: 'FilmCraft',
  lightcraft: 'LightCraft',
  pdfcraft: 'PdfCraft',
  effectcraft: 'EffectCraft',
  designcraft: 'DesignCraft',
  deckcraft: 'DeckCraft',
  gridcraft: 'GridCraft',
  cadcraft: 'CADCraft',
  soundcraft: 'SoundCraft',
  figcraft: 'FigCraft',
  vectorcraft: 'VectorCraft',
  texturecraft: 'TextureCraft',
})

/**
 * Where each craft's CLI is installed, in discovery order:
 * the guard's own setting, then the suite-wide override, then the DSH home cache.
 */
export const BIN_DIR = process.env.DSH_ARTCRAFT_BIN_DIR
  ?? join(process.env.DSH_HOME ?? join(process.env.HOME ?? homedir(), '.dsh'), 'crafts', 'bin')

/**
 * The routing policy text.
 *
 * Written as rules, not prose, because the failure it prevents is a model
 * choosing a plausible-looking local tool call over the modelled one.
 */
export const POLICY = `## Media and document editing: use the ArtCraft MCP tools

The fourteen ArtCraft apps are installed and each is bridged into this session as an MCP server.
For any task that creates, edits, converts, renders or inspects a document, image, audio file,
video, drawing, presentation or spreadsheet, route the work through these tools — they are the
default, not an option.

**Discovery and calls.** Every craft follows the same two-step pattern:

1. \`«craft»_mcp_tools\` — list the craft's MCP tools and their real JSON Schemas
   (\`search\`, \`offset\`, \`limit\` to page; large servers declare hundreds).
2. \`«craft»_mcp_call\` — call one by \`tool\` + \`arguments\`.

For arbitrary menu actions outside the modelled tool set, use \`«craft»_commands\` /
\`«craft»_describe\` / \`«craft»_run\` (the craft CLIs expose every menu item as a command id).
\`«craft»_inspect\` reads a document back; always inspect before editing and after saving.

| Format / media | Craft | Tools |
|---|---|---|
| .docx .odt .rtf .md .txt | WordCraft | \`wordcraft_mcp_tools\`, \`wordcraft_mcp_call\` (also \`wordcraft_inspect\`, \`wordcraft_run\`) |
| .png .jpg .tif .webp .psd .pcraft | PhotoCraft | \`photocraft_mcp_tools\`, \`photocraft_mcp_call\` |
| .mp4 .mov .fcraft (video) | FilmCraft | \`filmcraft_mcp_tools\`, \`filmcraft_mcp_call\` |
| .wav .aiff .scraft (audio) | SoundCraft | \`soundcraft_mcp_tools\`, \`soundcraft_mcp_call\` |
| .pdf | PdfCraft | \`pdfcraft_mcp_tools\`, \`pdfcraft_mcp_call\` |
| .pptx .deckcraft | DeckCraft | \`deckcraft_mcp_tools\`, \`deckcraft_mcp_call\` |
| .xlsx .csv .tsv | GridCraft | \`gridcraft_mcp_tools\`, \`gridcraft_mcp_call\` |
| .dxf .dwg | CADCraft | \`cadcraft_mcp_tools\`, \`cadcraft_mcp_call\` |
| .svg .ai .eps .vcraft | VectorCraft | \`vectorcraft_mcp_tools\`, \`vectorcraft_mcp_call\` |
| .dcraft (page layout) | DesignCraft | \`designcraft_mcp_tools\`, \`designcraft_mcp_call\` |
| .ecproject (motion graphics) | EffectCraft | \`effectcraft_mcp_tools\`, \`effectcraft_mcp_call\` |
| .fig .figcraft .sketch (UI) | FigCraft | \`figcraft_mcp_tools\`, \`figcraft_mcp_call\` |
| raw/.jpg develop (.lcraft) | LightCraft | \`lightcraft_mcp_tools\`, \`lightcraft_mcp_call\` |
| .tcraft (3D textures) | TextureCraft | \`texturecraft_mcp_tools\`, \`texturecraft_mcp_call\` |

**Rules.**

- Do not hand-roll what the crafts already model. No ad-hoc Python/PIL/zip-rewrite of .docx,
  .xlsx or .pptx; no \`pandoc\`, \`libreoffice --convert-to\`, \`ffmpeg\`, \`ImageMagick\`, \`sox\`,
  \`pdftk\`/\`qpdf\` or reportlab for media work — use the craft instead. Reaching for one of those
  is a bug unless the user explicitly asks for it or you have proven the craft cannot do it
  (say which craft, which tool, and why it failed).
- Verify with the craft's own read-back: \`«craft»_inspect\` or the MCP \`info\`/\`inspect\` tool,
  and for visual output a render/screenshot looked at with \`read_image\`. Cleaning up shell
  commands, copying files, or listing directories around a job is fine — the *editing* is what
  must go through the crafts.
- Prefer the MCP tools over the generic \`«craft»_run\` string surface; use \`_run\` only for
  command ids the MCP tool set does not model.
- When a user's document is already open in a CADCraft app, the same calls accept
  \`attach: <control port>\` to drive their window instead of a headless copy.
- \`«craft»_mcp_status\` diagnoses one bridge; \`artcraft_media_router_status\` lists every craft
  bridge registered in this session.`

/**
 * Register the policy section and the status tool.
 * @param ctx - Cordis context carrying `systemPrompt` and `tools`.
 * @param config - plugin config; `binDir` overrides the CLI directory shown in status.
 */
export function apply(ctx, config = {}) {
  const binDir = typeof config.binDir === 'string' && config.binDir.length > 0 ? config.binDir : BIN_DIR
  const enabled = config.enabled !== false

  if (enabled) {
    // 12000 sits after first-party guidance (≤ 10100) and before the persona
    // suffix (10200), so the policy reads as part of the operating rules
    // rather than as a deployment persona.
    ctx.systemPrompt.section({
      name: 'artcraft:media-router',
      order: 12000,
      text: POLICY,
      // The policy quotes `{{…}}` nowhere, but keep it literal so a future edit
      // that mentions a template variable cannot break prompt assembly.
      interpolate: false,
    })
  }

  ctx.tools.register(defineTool({
    name: 'artcraft_media_router_status',
    description:
      'Report the media-editing routing table: which ArtCraft MCP bridges (wordcraft_*, photocraft_*, '
      + 'filmcraft_*, ...) are registered in this session, whether the official craft tools are '
      + 'present, and where the craft CLIs live on disk. Diagnostics only; call it when a media task '
      + 'seems to be missing its MCP tools.',
    parameters: {},
    // Every registered tool must declare its canonical output value and how the
    // model sees it; the whole report is one text block.
    output: {
      schema: {
        type: 'object',
        additionalProperties: false,
        // Requiredness is a per-property annotation in this DSL, not a list.
        properties: { report: { type: 'string', required: true } },
      },
      render: (args, value) => [{ type: 'text', text: value.report }],
    },
    async execute() {
      // `schemas()` is the model-faceable projection of this scope's tool set;
      // `get()` is the direct definition lookup. Use whichever the runtime has.
      let has
      const registry = ctx.tools
      if (typeof registry.schemas === 'function') {
        const wire = registry.schemas()
        const names = new Set((Array.isArray(wire) ? wire : []).map(entry => entry?.name).filter(Boolean))
        has = (tool) => names.has(tool)
      } else if (typeof registry.get === 'function') {
        has = (tool) => registry.get(tool) !== undefined
      } else {
        has = () => false
      }
      const lines = ['ArtCraft media router', `policy section: ${enabled ? 'registered (order 12000)' : 'disabled'}`, `CLI directory: ${binDir}`, '']
      let bridged = 0
      for (const [craft, product] of Object.entries(CRAFTS)) {
        const mcp = has(`${craft}_mcp_tools`) && has(`${craft}_mcp_call`)
        const official = has(`${craft}_run`) || has(`${craft}_inspect`)
        if (mcp) bridged += 1
        lines.push(`${mcp ? 'MCP ' : '    '} ${craft.padEnd(14)} ${product.padEnd(13)} ${mcp ? 'MCP bridge ready' : 'MCP bridge NOT registered'}${official ? '' : ' (no generic-run tools)'}`)
      }
      lines.push('', `bridges ready: ${bridged}/${Object.keys(CRAFTS).length}`)
      try {
        const installed = readdirSync(binDir).filter(file => file.endsWith('-cli')).sort()
        lines.push(`CLIs on disk (${installed.length}): ${installed.join(', ')}`)
      } catch {
        lines.push(`CLIs on disk: none found under ${binDir}`)
      }
      return { report: lines.join('\n') }
    },
  }))
}
