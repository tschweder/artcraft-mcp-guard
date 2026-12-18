// Unit test with a fake DSH context. The real `@deepseek-ai/dsh-tools` comes with
// the harness at runtime; here it resolves to a stub so the test runs without the harness.
import { test } from 'node:test'
import { registerHooks } from 'node:module'
import assert from 'node:assert/strict'
import { mkdtempSync, writeFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

const stub = new URL('./stubs/dsh-tools.js', import.meta.url).href
registerHooks({
  resolve: (specifier, context, next) =>
    specifier === '@deepseek-ai/dsh-tools' ? { url: stub, shortCircuit: true } : next(specifier, context),
})
const guard = await import('../index.js')

function fakeContext(existingTools = []) {
  const sections = []
  const tools = new Map(existingTools.map((name) => [name, { name }]))
  return {
    sections,
    tools,
    ctx: {
      systemPrompt: { section: (s) => sections.push(s) },
      tools: {
        register: (def) => tools.set(def.name, def),
        schemas: () => [...tools.values()].map(({ name }) => ({ name })),
      },
    },
  }
}

test('plugin declares what it injects', () => {
  assert.equal(guard.name, 'artcraft-guard')
  assert.deepEqual(guard.inject, ['systemPrompt', 'tools'])
  assert.equal(Object.keys(guard.CRAFTS).length, 14)
})

test('registers the routing policy as a literal prompt section after first-party guidance', () => {
  const { ctx, sections } = fakeContext()
  guard.apply(ctx)
  assert.equal(sections.length, 1)
  const [s] = sections
  assert.equal(s.name, 'artcraft:media-router')
  assert.equal(s.order, 12000)
  assert.equal(s.interpolate, false)
  for (const craft of Object.keys(guard.CRAFTS)) assert.match(s.text, new RegExp(`${craft}_mcp_call`))
  assert.match(s.text, /no `pandoc`/)
})

test('enabled: false keeps the status tool but drops the prompt rule', () => {
  const { ctx, sections, tools } = fakeContext()
  guard.apply(ctx, { enabled: false })
  assert.equal(sections.length, 0)
  assert.ok(tools.has('artcraft_media_router_status'))
})

test('status tool reports which craft bridges are live and which CLIs are on disk', async () => {
  const bin = mkdtempSync(join(tmpdir(), 'crafts-'))
  writeFileSync(join(bin, 'wordcraft-cli'), '')
  writeFileSync(join(bin, 'photocraft-cli'), '')
  writeFileSync(join(bin, 'notes.txt'), '')
  try {
    const { ctx, tools } = fakeContext(['wordcraft_mcp_tools', 'wordcraft_mcp_call', 'wordcraft_run', 'photocraft_mcp_tools'])
    guard.apply(ctx, { binDir: bin })
    const tool = tools.get('artcraft_media_router_status')
    const { report } = await tool.execute()
    assert.match(report, /wordcraft\s+WordCraft\s+MCP bridge ready\n/)
    assert.match(report, /photocraft\s+PhotoCraft\s+MCP bridge NOT registered/) // only half the pair
    assert.match(report, /bridges ready: 1\/14/)
    assert.match(report, /CLIs on disk \(2\): photocraft-cli, wordcraft-cli/)
    assert.deepEqual(tool.output.render({}, { report: 'x' }), [{ type: 'text', text: 'x' }])
  } finally {
    rmSync(bin, { recursive: true, force: true })
  }
})

test('status tool survives a missing CLI directory', async () => {
  const { ctx, tools } = fakeContext()
  guard.apply(ctx, { binDir: '/nonexistent/crafts/bin' })
  const { report } = await tools.get('artcraft_media_router_status').execute()
  assert.match(report, /CLIs on disk: none found under \/nonexistent\/crafts\/bin/)
  assert.match(report, /bridges ready: 0\/14/)
})
