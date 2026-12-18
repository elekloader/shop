// Exercise the actual page handoff without any Elektron files or network.
import { readFileSync } from 'node:fs';
import assert from 'node:assert/strict';
import test from 'node:test';

const source = readFileSync(new URL('../site/app.js', import.meta.url), 'utf8');
const code = source.slice(source.indexOf('async function ttHash'), source.indexOf('function taktGuide'));
const bytes = n => Uint8Array.of(n).buffer;

async function setup() {
  let stopped = false;
  class Worker {
    constructor(url, options) { assert.equal(url, './worker.js'); assert.equal(options.type, 'module'); }
    postMessage({input, reference, digitone}) {
      assert.deepEqual(input, bytes(1));
      assert.deepEqual(reference, bytes(2));
      assert.deepEqual(digitone, bytes(3));
      this.onmessage({data: reply});
    }
    terminate() { stopped = true; }
  }
  const {convertTaktone, ttHash} = new Function('Worker', 'site', code +
    ';return {convertTaktone, ttHash}')(Worker, path => path);
  const pin = {revision: 'abc', updateMax: 0x200000, digitakt: {'1.54': await ttHash(bytes(2))}, digitone: {sha256: await ttHash(bytes(3))}};
  const r = {converter: {key: 'taktone'}, os: '1.54', files: [{name: 'custom.syx', data: bytes(1)}],
    sha256: await ttHash(bytes(1)), reference: bytes(2)};
  const reply = {outputs: [], report: {output_files: {}, container_checks: {}}};
  for (const [i, role] of ['install', 'update'].entries()) {
    const name = 'taktone-custom-' + role + '.syx';
    const data = bytes(4 + i);
    reply.outputs.push({name, data, bytes: 1, sha256: await ttHash(data)});
    reply.report.output_files[role] = name;
    reply.report.container_checks[name] = {container_len: 0x200000 - 8};
  }
  return {r, reply, run: () => convertTaktone(r, bytes(3), pin, () => {}), stopped: () => stopped};
}

test('publishes only the verified pair and report', async () => {
  const x = await setup();
  await x.run();
  assert.deepEqual(x.r.files.map(f => f.name), ['taktone-custom-install.syx', 'taktone-custom-update.syx', 'taktone-report.json']);
  assert.ok(x.stopped());
  assert.equal(x.r.taktone.revision, 'abc');
});
for (const [name, corrupt] of Object.entries({
  'wrong Digitakt reference': x => { x.r.reference = bytes(9); },
  'wrong intermediate': x => { x.r.files[0].data = bytes(9); },
  'oversized final update': x => { x.reply.report.container_checks['taktone-custom-update.syx'].container_len++; },
  'missing final size': x => { delete x.reply.report.container_checks; },
  'missing install': x => x.reply.outputs.shift(),
  'incorrect update checksum': x => { x.reply.outputs[1].data = bytes(9); },
  'converter rejection': x => { x.reply.error = 'rejected'; },
})) test(name, async () => {
  const x = await setup();
  corrupt(x);
  await assert.rejects(x.run());
  assert.equal(x.r.taktone, undefined);
});

test('shared heap patches work in the catalog and local library', () => {
  const functions = source.slice(source.indexOf('function footprint('), source.indexOf('const siteCores'))
  const [footprint, clash] = Function('shopItem', functions + '\nreturn [footprint, clash]')(() => null)
  const a = footprint({id: 'scenes', format: 2, sites: [[42, 8]], literals: {42: 'digest'}})
  const b = footprint({id: 'voices', footprint: {...a, id: 'voices'}})
  assert.equal(clash(a, b), '')
  for (const change of [{literals: undefined}, {literals: {42: 'different'}}, {spans: [[42, 49]]},
    {spans: [[43, 51]]}, {conflicts: ['scenes']}]) assert.ok(clash(a, {...b, ...change}))
})
