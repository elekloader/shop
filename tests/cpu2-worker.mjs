// Optional integration test with local firmware. No device access or network.
import { readFileSync } from 'node:fs'
import { resolve, join } from 'node:path'
import { pathToFileURL } from 'node:url'
import assert from 'node:assert/strict'

const [site, stock, digitone, combined, expected] = process.argv.slice(2)
if (!expected) throw Error('Supply staged site, stock DT, stock DN, combined DT and CLI output directory')
const root = resolve(site)
const source = readFileSync(join(root, 'worker.js'), 'utf8')
const code = source.slice(source.indexOf('async function convertTaktone('), source.indexOf('self.onmessage'))
const indexURL = join(root, 'pyodide') + '/'
const { loadPyodide } = await import(pathToFileURL(join(indexURL, 'pyodide.mjs')))
const runtime = () => loadPyodide({indexURL, env: {HOME: '/work'}})
const bytes = file => Uint8Array.from(readFileSync(file)).buffer
let result
const self = {postMessage(value) { if (value.outputs) result = value }}
const run = Function('self', 'bytes', 'runtime', 'let py, bridge;\n' + code + '\nreturn convertTaktone')
const convert = run(self, file => bytes(join(root, file)), runtime)
await convert({name: 'combined.syx', input: bytes(combined), reference: bytes(stock), digitone: bytes(digitone),
  sha256: JSON.parse(readFileSync(join(root, 'build.json'))).taktone.sha256})
assert.equal(result.report.dn_serial6_injected.secondary_bytes, 1022977)
assert.equal(result.outputs.length, 2)
for (const f of result.outputs) {
  assert.ok(Buffer.from(f.data).equals(readFileSync(join(expected, f.name))), f.name)
}
console.log('Both worker receivers match CLI output', result.report.base_version)
