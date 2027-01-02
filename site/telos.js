// SPDX-License-Identifier: GPL-2.0-or-later
// The TELOS mods view (#telos): TELOS's store on a unit over Web MIDI (docs/WEB.md, "The TELOS view"). app.js imports
// this module the first time the view opens, and calls open() each time it does. The engine is js/'s TypeScript as
// the site serves it (engine/): telos.js, TELOS's tools/telos.py `unit` commands byte for byte, and drive.js, the
// build-checker. TELOS's protocol carries no build descriptor, so a file is checked against a build only when the
// user gives this view the build's .syx; the unit's boot checks every file again and shows its code (E<n>). On the
// Analog Rytm MKII and Analog Four MKII (telos.DEVICES' `drive`) TELOS is the Drive Loader, which answers the same
// requests on the +Drive's /mods: no store to format first, a file replaced where it is, and an on its build would not
// load with refused. The A4's (`driveStore`) is over the loader's own store: INFO gives its free room and largest run.

const V = new URL(import.meta.url).search;
const ENGINE = document.querySelector('meta[name="engine"]')?.content || 'engine';
const site = path => new URL(path + V, import.meta.url);
const [telos, drive, driveStore] = await Promise.all(['telos', 'drive', 'drivestore'].map(n => import(site(`./${ENGINE}/${n}.js`).href)));

const $ = id => document.getElementById(id);
function el(tag, attrs = {}, ...kids) {
  const e = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs)) {
    if (v === null || v === undefined || v === false) continue;
    if (k.startsWith('on')) e.addEventListener(k.slice(2), v);
    else e.setAttribute(k, v === true ? '' : v);
  }
  for (const k of kids.flat()) if (k !== null && k !== undefined && k !== false) e.append(k instanceof Node ? k : String(k));
  return e;
}
const kb = n => (n >= 10240 ? `${Math.round(n / 1024)} KB` : n >= 1024 ? `${(n / 1024).toFixed(1)} KB` : `${n} B`);
const say = (id, text, cls = '') => { const e = $(id); e.textContent = text; e.className = `small ${cls}`; };

// ---- the port ------------------------------------------------------------------------------------------------

/** A Web MIDI input and output as telos.Unit's port: SysEx messages only, whole (F0 to F7). */
class MidiPort {
  constructor(input, output) {
    this.input = input; this.output = output; this.queue = []; this.waiting = null;
    input.onmidimessage = e => {
      if (e.data[0] !== 0xf0) return;
      const raw = new Uint8Array(e.data);
      if (this.waiting) { const w = this.waiting; this.waiting = null; w(raw); } else this.queue.push(raw);
    };
  }
  send(raw) { this.output.send(raw); }
  receive(ms) {
    if (this.queue.length) return Promise.resolve(this.queue.shift());
    return new Promise(res => {
      const t = setTimeout(() => { this.waiting = null; res(null); }, ms);
      this.waiting = raw => { clearTimeout(t); res(raw); };
    });
  }
  close() { this.input.onmidimessage = null; }
}

// ---- the state -------------------------------------------------------------------------------------------------

const WANTED = 'elekloader.telos.device';             // the device last chosen or connected, in this browser
const S = {
  access: null, port: null, unit: null, portName: '',
  info: null, entries: [],
  build: null,            // drive.Build from the user's .syx, for the check before a send
  pending: null,          // {files, device, title}: a shop card's files, sent once a unit is connected (sendShop)
  shop: [], fileUrl: null, // the shop's files (app.js shopList), for the updates; none on the builder's page
  updates: [], stale: [],  // findUpdates()
  busy: false,
  wanted: (() => { try { return localStorage.getItem(WANTED) || ''; } catch { return ''; } })(),
};

async function busy(f) {
  if (S.busy) return;
  S.busy = true;
  $('view-telos').dataset.busy = '1';                    // for tests: a request is under way
  const held = [...$('view-telos').querySelectorAll('button, select')].filter(b => !b.disabled);
  for (const b of held) b.disabled = true;
  try { return await f(); } finally {
    S.busy = false;
    delete $('view-telos').dataset.busy;
    for (const b of held) b.disabled = false;
  }
}

const deviceKey = () => $('tm-device').value;

// ---- connect ---------------------------------------------------------------------------------------------------

function listDevices() {
  $('tm-device').replaceChildren(...telos.DEVICES.map(d => el('option', { value: d.key }, d.name)));
}

/** The device the user chose or last connected: it wins when several units' ports are there. */
function want(key) {
  S.wanted = key;
  try { localStorage.setItem(WANTED, key); } catch { /* storage off: this page only */ }
}

/** A unit's own USB port: its name starts "Elektron", maybe after Windows's "2 - " (an emulator's or a
 * virtual port's, loopMIDI's "rytm-emu in", doesn't). */
const unitPort = name => /^(\d+\s*-\s*)?elektron\b/i.test(name.trim());

/** The outputs a device matches (telos.deviceForPort), best first: the wanted device's, then a unit's own port. */
function ranked(outs) {
  const rank = ([o, d]) => (d.key === S.wanted ? 0 : 2) + (unitPort(o.name) ? 0 : 1);
  return outs.map(o => [o, telos.deviceForPort(o.name)]).filter(([, d]) => d).sort((a, b) => rank(a) - rank(b));
}

/** The chosen device's best output (a unit's own port first), if it has one. */
function pickPort() {
  const outs = S.access ? [...S.access.outputs.values()] : [];
  const hit = ranked(outs).find(([, d]) => d.key === deviceKey());
  if (hit) $('tm-port').value = hit[0].id;
}

async function listPorts() {
  const sel = $('tm-port');
  if (!navigator.requestMIDIAccess) {
    say('tm-conn', 'This browser has no Web MIDI. Chrome, Edge, Opera and Firefox have it.', 'bad');
    $('tm-connect-btn').disabled = true;
    return;
  }
  try {
    S.access = await navigator.requestMIDIAccess({ sysex: true });
  } catch (e) {
    say('tm-conn', `MIDI with SysEx was not allowed (${e.message || e}).`, 'bad');
    return;
  }
  const outs = [...S.access.outputs.values()];
  sel.replaceChildren(...outs.map(o => el('option', { value: o.id }, o.name)));
  const best = ranked(outs)[0];
  if (best) $('tm-device').value = best[1].key;
  pickPort();
  if (!outs.length) say('tm-conn', 'No MIDI ports. Connect the unit over USB, with USB CONFIG set to a mode with MIDI.', 'warn');
  S.access.onstatechange = () => { if (!S.port) listPorts(); };
}

function inputFor(out, access = S.access) {
  const ins = [...access.inputs.values()];
  return ins.find(i => i.name === out.name) || ins.find(i => i.manufacturer === out.manufacturer && i.name.split(' ')[0] === out.name.split(' ')[0]);
}

async function connect() {
  const out = S.access && S.access.outputs.get($('tm-port').value);
  if (!out) return;
  const input = inputFor(out);
  if (!input) { say('tm-conn', `No input port goes with ${out.name}.`, 'bad'); return; }
  if (S.port) S.port.close();
  S.port = new MidiPort(input, out);
  S.portName = out.name;
  S.unit = new telos.Unit(S.port, deviceKey());
  await busy(async () => {
    say('tm-conn', `Asking ${out.name}…`);
    try {
      await refresh();
    } catch (e) {
      $('tm-store').hidden = true;
      say('tm-conn', `${out.name}: ${e.message}`, 'bad');
      return;
    }
    want(S.unit.dev.key);
    say('tm-conn', `Connected: ${out.name}, TELOS ${S.info.version}`, 'ok');
  });
  if (S.info && S.pending) sendPending();
}

// ---- the store -------------------------------------------------------------------------------------------------

async function refresh() {
  S.info = await S.unit.info();
  S.entries = S.info.store ? await S.unit.read() : [];
  render();
}

function stateText(e) {
  const st = telos.STATE[e.state] ?? '?';
  if (!e.code) return st || 'not loaded';
  if (telos.HINT[e.code]) return `${st} E${e.code}: ${telos.HINT[e.code]}`;
  const c = drive.CODES[e.code];              // the unit gives the code alone, not the detail
  return `${st} E${e.code}` + (c ? `: ${c[1].replace('{detail}', '…').replace('{arg}', '?').replace('{why}', '…')}` : '');
}

function render() {
  const i = S.info, onDrive = S.unit.dev.drive;
  ({ updates: S.updates, stale: S.stale } = findUpdates());
  const upd = new Map(S.updates.map(u => [u.entry.name, u]));
  const known = new Map(S.entries.map(e => [e.name, shopFileOf(e)]));
  $('tm-store').hidden = false;
  $('tm-save-store').hidden = !(onDrive && i.protocol >= telos.READ_PROTOCOL);
  $('tm-store-title').textContent = onDrive ? 'The mods in /mods' : 'The store';
  $('tm-info').replaceChildren(
    el('dt', {}, 'TELOS'), el('dd', {}, i.version),
    ...(onDrive ? [
      el('dt', {}, 'Mods'), el('dd', {}, `${i.entries} .elemod files below the +Drive's /mods`),
      ...(S.unit.dev.driveStore
        ? [el('dt', {}, 'Free'), el('dd', {}, `${kb(i.free * 512)} of ${kb(i.sectors * 512)} (largest run ${kb(i.largest * 512)}, the largest upload)`)]
        : [el('dt', {}, 'Uploads'), el('dd', {}, `up to ${kb(i.largest * 512)} each`)])] : [
      el('dt', {}, 'Store'), el('dd', {}, i.store ? `${i.entries} of ${i.most} mods` : 'none yet: the first send formats it'),
      ...(i.store ? [el('dt', {}, 'Free'), el('dd', {}, `${kb(i.free * 512)} of ${kb((i.sectors - telos.DATA) * 512)} (largest run ${kb(i.largest * 512)})`)] : [])]));
  const rows = S.entries.map(e => el('tr', { 'data-name': e.name },
    el('td', { title: e.title }, el('code', {}, e.name)),
    el('td', {}, e.title),
    el('td', {}, shopCell(known.get(e.name), upd.get(e.name))),
    el('td', { class: 'dm-num' }, kb(e.size)),
    el('td', { class: e.code ? 'bad' : e.state === 1 ? 'ok' : 'muted' }, stateText(e)),
    el('td', {},
      el('button', { type: 'button', class: 'dm-mini', 'aria-label': `Switch ${e.name} ${e.on ? 'off' : 'on'}`, onclick: () => toggle(e) }, e.on ? 'ON' : 'off'), ' ',
      el('button', { type: 'button', class: 'dm-mini dm-danger', 'aria-label': `Remove ${e.name}`, onclick: () => remove(e) }, 'Remove'))));
  if (!rows.length) rows.push(el('tr', {}, el('td', { colspan: 6, class: 'muted' }, onDrive ? 'No mods in /mods yet.' : 'No mods in the store yet.')));
  $('tm-list').replaceChildren(
    el('tr', {}, el('th', {}, 'File'), el('th', {}, 'Title'), el('th', {}, 'Shop'), el('th', { class: 'dm-num' }, 'Size'), el('th', {}, 'Last boot'), el('th', {}, 'Next boot')),
    ...rows);
  renderUpdates();
}

async function toggle(e) {
  await busy(async () => {
    try { await S.unit.set(e.name, !e.on); } catch (x) { say('tm-msg', `${e.name}: ${x.message}`, 'bad'); return; }
    await refresh();
    say('tm-msg', `${e.name} is ${e.on ? 'OFF' : 'ON'} from the next boot.`, 'ok');
  });
}

/** Remove a mod from the store at once (no second press). */
async function remove(e) {
  await busy(async () => {
    try { await S.unit.remove(e.name); } catch (x) { say('tm-msg', `${e.name}: ${x.message}`, 'bad'); return; }
    await refresh();
    say('tm-msg', `Removed ${e.name}.`, 'ok');
  });
}

async function restart() {
  const onDrive = S.unit?.dev.drive;
  await busy(async () => {
    try { await S.unit.restart(); } catch (x) { say('tm-msg', x.message, 'bad'); return; }
    $('tm-store').hidden = true;
    if (S.port) S.port.close();
    S.port = S.unit = null;
    say('tm-conn', onDrive
      ? 'The unit restarts as the MODS page\'s APPLY & RESTART does, keeping the working project. Connect again once it is up to see what loaded.'
      : 'The unit restarts and links the store\'s mods that are on. Connect again once it is up to see what loaded.', 'ok');
  });
}

async function format() {
  const onDrive = S.unit?.dev.drive;
  if (!window.confirm(onDrive
    ? `Remove everything under /mods on ${S.portName}? Every mod file and folder in it is gone, and /mods/active with them. The unit refuses while +Drive mods run: switch them off and restart first.`
    : `Format TELOS's store on ${S.portName}? Every mod in it is gone (the unit keeps running the ones it loaded until it restarts).`)) return;
  await busy(async () => {
    try { await S.unit.format(); } catch (x) { say('tm-msg', x.message, 'bad'); return; }
    await refresh();
    say('tm-msg', onDrive ? 'Removed everything under /mods: it is empty.' : 'Formatted the store: it is empty.', 'ok');
  });
}

// ---- updates from the shop ------------------------------------------------------------------------------------
// The unit lists each file's name, size and CRC-32, not its mod's id or version, so a file is known as the shop's by
// its bytes: the index (build_web.py) gives each shop file's size and crc32. A newer version of the same mod (id and
// repository) for the same device and OS is offered when the shop's TELOS check (elekloader.telos_ready) says the store
// takes it: one that is refused or needs a new flash is named with why, with no button.

const cmpVer = (a, b) => String(a).localeCompare(String(b), undefined, { numeric: true });

/** The shop's files (app.js, from shop/index.json: every item, the opt-in groups' too) and each one's address. */
export function shopList(items, fileUrl) {
  S.shop = Array.isArray(items) ? items : [];
  S.fileUrl = fileUrl;
  if (S.unit && S.info && !S.busy) render();
}

/** The shop file a store entry is, or null: the unit's device, the same size, and the same CRC-32 when the unit gives
 * one (a TELOS store always; the Drive Loaders for a file in /mods/active, 0 for the rest), else the same store name. */
function shopFileOf(e) {
  const dk = S.unit.dev.key;
  return S.shop.find(x => x.available && x.device === dk && typeof x.size === 'number' && x.size === e.size &&
    (e.crc ? x.crc32 === e.crc : telos.storeName(x.file) === e.name)) || null;
}

const sameMod = (a, b) => a.id === b.id && a.repo === b.repo && a.device === b.device && a.os === b.os;

/** The shop's newest file of x's mod, device and OS, if it is newer than x. */
function newerOf(x) {
  return S.shop.filter(y => y.available && sameMod(y, x) && cmpVer(y.version, x.version) > 0)
    .sort((a, b) => cmpVer(a.version, b.version)).pop() || null;
}

/** Why the store can't take the shop file y (its 'telos'), or ''. */
function cannot(y) {
  const t = y.telos;
  if (!t) return 'the shop has not checked it against TELOS';
  if (t.state === 'refused') return `TELOS refuses it${t.why ? ` (${t.why})` : ''}`;
  if (t.state === 'needs-flashed') return `it needs a new flash${t.flash && t.flash.length ? ` with ${t.flash.join(', ')}` : ''}`;
  return '';
}

/** -> {updates: [{entry, from, to, why}], stale: [{entry, from}]}: a stale entry is an older copy of a mod whose newer
 * version is on the unit too (an update leaves it, off, where the unit keeps a file that ran until a restart). */
function findUpdates() {
  const have = S.entries.map(e => [e, shopFileOf(e)]).filter(([, x]) => x);
  const updates = [], stale = [];
  for (const [e, x] of have) {
    if (have.some(([e2, x2]) => e2 !== e && sameMod(x2, x) && cmpVer(x2.version, x.version) > 0)) { stale.push({ entry: e, from: x }); continue; }
    const y = newerOf(x);
    if (y) updates.push({ entry: e, from: x, to: y, why: cannot(y) });
  }
  return { updates, stale };
}

const label = u => `${u.from.title || u.entry.title || u.entry.name} ${u.from.version} to ${u.to.version}`;

/** A row's Shop cell: the version it is, and its update (a button, or why there is none). */
function shopCell(x, u) {
  if (!x) return el('span', { class: 'muted' }, '');
  if (!u) return el('span', { class: 'muted', title: 'The newest the shop has' }, 'v' + x.version);
  if (u.why) return el('span', { class: 'muted', title: `v${u.to.version} is in the shop, but ${u.why}` }, `v${x.version} (v${u.to.version}: ${u.why})`);
  return el('span', {}, 'v' + x.version, ' ', el('button', { type: 'button', class: 'dm-mini', 'aria-label': `Update ${u.entry.name} to ${u.to.version}`,
    onclick: () => runUpdates([u]) }, `Update to v${u.to.version}`));
}

function renderUpdates() {
  const box = $('tm-updates'), ok = S.updates.filter(u => !u.why), off = S.stale.filter(s => !s.entry.on);
  box.hidden = !S.shop.length || !S.entries.length;
  if (box.hidden) return;
  box.replaceChildren(
    ok.length ? `${ok.length === 1 ? 'An update' : `${ok.length} updates`} from the Mod Shop: ` : 'The shop has no newer versions of these mods. ',
    ok.length ? el('button', { type: 'button', class: 'dm-mini', id: 'tm-update-all', title: ok.map(label).join(', '), onclick: () => runUpdates(ok) },
      ok.length > 1 ? `Update all (${ok.length})` : 'Update') : '',
    off.length ? el('span', {}, ` ${off.length === 1 ? 'An older copy' : `${off.length} older copies`} left by an update (${off.map(s => s.entry.name).join(', ')}): `,
      el('button', { type: 'button', class: 'dm-mini', id: 'tm-remove-old', onclick: () => removeStale(off) }, 'Remove old copies')) : '');
}

async function fetchShop(y) {
  const r = await fetch(S.fileUrl(y.file));
  if (!r.ok) throw new Error(`${y.file} could not be read from the site (${r.status} ${r.statusText})`);
  const raw = new Uint8Array(await r.arrayBuffer());
  const sum = [...new Uint8Array(await crypto.subtle.digest('SHA-256', raw))].map(b => b.toString(16).padStart(2, '0')).join('');
  if (sum !== y.sha256) throw new Error(`${y.file} from the site is not the file the shop lists`);
  return raw;
}

const failText = e => e instanceof telos.NoRoom
  ? `no free run on the unit holds its ${e.kb} KB; remove a mod you no longer need, then update again` : e.message;

/** One update: the shop's newer file for the old, on or off as the old one was. The old goes off first (two copies on
 * would not load together), then the new is sent, then the old is removed. A send that fails or is left off puts the
 * old one back on. A file that ran this boot stays until a restart on the Drive Loaders (S_IN_USE): it is kept, off,
 * for Remove old copies. -> {ok, text, kept} */
async function updateOne(u) {
  const e = u.entry, y = u.to;
  const ne = telos.modEntry(y.file, await fetchShop(y), S.unit.dev.key, e.on);
  const swap = ne.name !== e.name, back = async () => { if (e.on && swap) try { await S.unit.set(e.name, true); } catch { /* said below */ } };
  if (e.on && swap) await S.unit.set(e.name, false);
  const progress = (_, d, n) => say('tm-msg', `Updating ${label(u)}: ${Math.round(100 * d / n)}%`);
  let left = [];
  try {
    if (S.unit.dev.drive) left = await telos.sendDrive(S.unit, [ne], progress);
    else await telos.send(S.unit, [ne], progress);
  } catch (x) {
    await back();
    return { ok: false, text: `${label(u)} not done: ${failText(x)}${e.on && swap ? `; ${e.name} is on again` : ''}` };
  }
  if (left.length) {
    await back();
    return { ok: false, text: `${label(u)}: ${ne.name} was sent but left off, the build would not load with it (${left[0].why})${e.on && swap ? `; ${e.name} is on again` : ''}` };
  }
  if (!swap) return { ok: true, text: label(u) };
  try {
    await S.unit.remove(e.name);
  } catch (x) {
    if (x instanceof telos.UnitRefused && x.status === telos.S_IN_USE) return { ok: true, text: label(u), kept: e.name };
    return { ok: true, text: `${label(u)} (${e.name} could not be removed: ${x.message})` };
  }
  return { ok: true, text: label(u) };
}

/** Update, and Update all: one at a time, then the list again and one message. */
async function runUpdates(list) {
  if (!S.unit || !S.fileUrl) return;
  await busy(async () => {
    const done = [];
    for (const u of list) {
      try { done.push(await updateOne(u)); } catch (x) { done.push({ ok: false, text: `${label(u)} not done: ${failText(x)}` }); }
    }
    try { await refresh(); } catch { /* the message says what happened */ }
    const ok = done.filter(d => d.ok), bad = done.filter(d => !d.ok), kept = ok.filter(d => d.kept).map(d => d.kept);
    say('tm-msg', [
      ok.length ? `Updated ${ok.map(d => d.text).join(', ')}. Restart the unit to use the new version${ok.length === 1 ? '' : 's'}.` : '',
      kept.length ? `The unit keeps ${kept.join(', ')} (off) until it restarts: after a restart, connect again and press Remove old copies.` : '',
      ...bad.map(d => d.text + '.')].filter(Boolean).join(' '), bad.length ? 'bad' : 'ok');
  });
}

async function removeStale(list) {
  await busy(async () => {
    const gone = [], not = [];
    for (const s of list) {
      try { await S.unit.remove(s.entry.name); gone.push(s.entry.name); } catch (x) { not.push(`${s.entry.name}: ${x.message}`); }
    }
    try { await refresh(); } catch { /* said below */ }
    say('tm-msg', [gone.length ? `Removed ${gone.join(', ')}.` : '', not.length ? `Not removed: ${not.join('; ')}.` : ''].filter(Boolean).join(' '), not.length ? 'bad' : 'ok');
  });
}

// ---- the mods' data (.store) ------------------------------------------------------------------------------------

/** The Drive Loader's .store, and its .units where it keeps one, over READ. */
async function readFiles(unit) {
  if (unit.protocol < telos.READ_PROTOCOL) throw new Error('its Drive Loader is too old to send its .store over USB');
  const get = async name => {
    try { return await unit.readFile(name); } catch (e) {
      if (e instanceof telos.UnitRefused && e.status === 10) return null;    // not there
      throw e;
    }
  };
  const store = await get('.store');
  if (!store) throw new Error('it has no .store: no mod has run from its +Drive, so there is nothing to carry over');
  return { store, units: await get('.units') };
}

/** For the Build view (app.js, readKeep): the .store and .units of the unit connected here, or of the first port that
 * is `key`'s, asked once and let go. -> {store, units: bytes or null}. Nothing is written to the unit. */
export async function readStore(key) {
  if (S.busy) throw new Error('the TELOS view is busy with the unit: try again when it is done');
  if (S.unit && S.unit.dev.key === key) {
    return busy(async () => { await S.unit.info(); return readFiles(S.unit); });
  }
  const name = telos.deviceOf(key).name;
  if (!navigator.requestMIDIAccess) throw new Error('this browser has no Web MIDI (Chrome, Edge, Opera and Firefox have it)');
  let access;
  try { access = await navigator.requestMIDIAccess({ sysex: true }); } catch (e) {
    throw new Error(`MIDI with SysEx was not allowed (${e.message || e})`);
  }
  const hit = ranked([...access.outputs.values()]).find(([, d]) => d.key === key);
  const input = hit && inputFor(hit[0], access);
  if (!input) throw new Error(`no ${name} on USB: connect it, with USB CONFIG set to a mode with MIDI, and close Transfer and Overbridge`);
  if (S.port && S.port.input === input) throw new Error(`${input.name} is connected in the TELOS view as another device`);
  const port = new MidiPort(input, hit[0]);
  try {
    const unit = new telos.Unit(port, key, 5000);
    const slow = new telos.Unit(port, key).timeoutMs;
    await unit.info();                         // answered at once, or it runs no TELOS
    unit.timeoutMs = slow;
    return await readFiles(unit);
  } finally { port.close(); }
}

/** Save it as one file, which the desktop app takes (and this page, in another browser). */
async function saveStore() {
  await busy(async () => {
    try {
      const { store, units } = await readFiles(S.unit);
      const url = URL.createObjectURL(new Blob([driveStore.mergeUnits(store, units) || store], { type: 'application/octet-stream' }));
      const a = el('a', { href: url, download: `${S.unit.dev.key}.store` });
      a.click();
      setTimeout(() => URL.revokeObjectURL(url), 60000);
      say('tm-msg', `Saved ${a.download}: give it to a build that has these mods in the firmware.`, 'ok');
    } catch (e) { say('tm-msg', `${S.portName}: ${e.message}`, 'bad'); }
  });
}

// ---- sending ---------------------------------------------------------------------------------------------------

/** The user's build, for the check: its .syx. */
async function pickBuild(file) {
  try {
    const b = drive.loadBuild(new Uint8Array(await file.arrayBuffer()));
    const dk = S.unit ? S.unit.dev.key : deviceKey();
    if (b.deviceKey !== dk) throw new Error(`it is a build for ${b.deviceKey}, and the ${S.unit ? 'unit connected' : 'device chosen'} is ${dk}`);
    S.build = b;
    say('tm-build', b.label(), 'mono');
  } catch (e) {
    S.build = null;
    say('tm-build', `${file.name}: ${e.message}`, 'bad');
  }
}

/** Read each file as the store keeps it (telos.modEntry), check them against the build if one is given (each with the
 * others sent with it), then send them all, or none. */
async function send(list) {
  if (!S.unit) return;
  const off = $('tm-off').checked;
  await busy(async () => {
    const files = await Promise.all([...list].map(async f => ({ name: f.name, raw: new Uint8Array(await f.arrayBuffer()) })));
    const entries = [];
    for (const f of files) {
      if (!/\.(elemod|modwerk)$/i.test(f.name)) { say('tm-msg', `REFUSED: ${f.name} is not an .elemod file; nothing was sent`, 'bad'); return; }
      try { entries.push(telos.modEntry(f.name, f.raw, S.unit.dev.key, !off)); } catch (e) { say('tm-msg', `REFUSED: ${e.message}; nothing was sent`, 'bad'); return; }
    }
    if (S.build) {
      const r = drive.check(S.build, entries.map(e => [e.name, e.data]));   // under their store names
      const bad = r.choices.filter(c => c.state !== drive.LOADED);
      if (bad.length) {
        say('tm-msg', `REFUSED: nothing was sent. ${bad.map(c => `${c.name}: E${c.code} ${c.why()}${c.code === 15 ? ` (${telos.HINT[15]})` : ''}`).join('; ')}`, 'bad');
        return;
      }
    }
    const progress = (e, d, n) => say('tm-msg', `Sending ${e.name}: ${Math.round(100 * d / n)}%`);
    let left = [];
    try {
      if (S.unit.dev.drive) left = await telos.sendDrive(S.unit, entries, progress);
      else await telos.send(S.unit, entries, progress);
    } catch (e) {
      // no free run for it (the A4's store): the view's own words, not telos.py's command line
      say('tm-msg', e instanceof telos.NoRoom
        ? `${e.file} not sent: no free run on the unit holds its ${e.kb} KB. Nothing was removed: remove a mod you no longer need below, then send again.` +
          (e.sent.length ? ` Sent before it: ${e.sent.join(', ')}.` : '')
        : e.message, 'bad');
      try { await refresh(); } catch { /* the message above says enough */ }
      return;
    }
    await refresh();
    const leftOff = new Set(left.map(l => l.name)), sent = entries.filter(e => !leftOff.has(e.name));
    const sentOn = sent.filter(e => e.on), sentOff = sent.filter(e => !e.on);
    const text = (sent.length ? `Sent ${sent.map(e => `${e.name} (${e.on ? 'on' : 'off'})`).join(', ')}${S.build ? ', each checked against the build' : ''}.` +
      (sentOn.length ? ` ${sentOn.length === sent.length ? (sentOn.length === 1 ? 'It loads' : 'They load') : `${sentOn.map(e => e.name).join(', ')} ${sentOn.length === 1 ? 'loads' : 'load'}`} after a restart.` : '') +
      (sentOff.length ? ` Switch ${sentOff.length === sent.length ? (sentOff.length === 1 ? 'it' : 'them') : sentOff.map(e => e.name).join(', ')} on to load ${sentOff.length === 1 ? 'it' : 'them'} at a restart.` : '') : '') +
      (left.length ? `${sent.length ? ' ' : ''}Sent but left off, the build would not load with ${left.length === 1 ? 'it' : 'them'}: ${left.map(l => `${l.name} (${l.why})`).join('; ')}.` : '');
    say('tm-msg', text, left.length ? 'bad' : 'ok');
  });
}

/** The device the page's TELOS steps are about (app.js: step 1's device, or your stock file's): chosen here too, while
 * no unit is connected, so Connect looks for that unit's port. */
export function prefer(device) {
  if (S.unit || !device || !telos.DEVICES.some(d => d.key === device) || deviceKey() === device) return;
  $('tm-device').value = device;
  want(device);
  pickPort();
}

// ---- a shop card's files ---------------------------------------------------------------------------------------

/** A card's Send to your TELOS unit (app.js): `files` are Files the shop lists for `device`, sent as a dropped file
 * is, with the same checks. Not connected yet: they wait, the device is chosen, and they go once Connect succeeds. */
export function sendShop(files, device, title) {
  S.pending = { files, device, title };
  if (S.unit && S.info && S.unit.dev.key === device) { sendPending(); return; }
  if (!S.unit) {
    $('tm-device').value = device;
    want(device);
    pickPort();
  }
  showPending();
}

function showPending() {
  const p = S.pending, box = $('tm-pending');
  box.hidden = !p;
  if (!p) return;
  const dev = telos.DEVICES.find(d => d.key === p.device);
  box.replaceChildren(`Ready to send ${p.title} (${p.files.map(f => f.name).join(', ')}) to your ${dev ? dev.name : p.device}: `,
    S.unit && S.unit.dev.key !== p.device ? `the connected unit is ${/^[AEIOU]/.test(S.unit.dev.name) ? 'an' : 'a'} ${S.unit.dev.name}. Connect your ${dev ? dev.name : p.device} to send it. `
      : 'connect it below and it is sent. ',
    el('button', { type: 'button', class: 'linkish', onclick: () => { S.pending = null; showPending(); } }, 'Cancel'));
}

async function sendPending() {
  const p = S.pending;
  if (!p || !S.unit || S.unit.dev.key !== p.device) { showPending(); return; }
  S.pending = null;
  showPending();
  await send(p.files);
}

// ---- wiring ----------------------------------------------------------------------------------------------------

listDevices();
$('tm-device').addEventListener('change', () => { want(deviceKey()); pickPort(); S.build = null; say('tm-build', ''); });
$('tm-port').addEventListener('change', () => {
  const out = S.access && S.access.outputs.get($('tm-port').value), d = out && telos.deviceForPort(out.name);
  if (d) { $('tm-device').value = d.key; want(d.key); }
});
$('tm-connect-btn').addEventListener('click', connect);
$('tm-restart-btn').addEventListener('click', restart);
$('tm-format-btn').addEventListener('click', format);
$('tm-save-store').addEventListener('click', saveStore);
$('tm-build-pick').addEventListener('change', e => { const f = e.target.files[0]; e.target.value = ''; if (f) pickBuild(f); });
$('tm-pick').addEventListener('change', e => { const f = [...e.target.files]; e.target.value = ''; send(f); });
const drop = $('tm-drop');
drop.addEventListener('dragover', e => { e.preventDefault(); drop.classList.add('dm-over'); });
drop.addEventListener('dragleave', () => drop.classList.remove('dm-over'));
drop.addEventListener('drop', e => { e.preventDefault(); drop.classList.remove('dm-over'); send(e.dataTransfer.files); });
drop.addEventListener('keydown', e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); $('tm-pick').click(); } });
let started = false;
/** The view is open: ask for MIDI the first time (the browser's prompt comes then, not when the page loads). */
export function open() {
  if (started) return;
  started = true;
  listPorts();
}
