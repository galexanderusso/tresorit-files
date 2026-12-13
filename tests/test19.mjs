// 1.5.2: a stored text and its line in the catalog always belong to the same reading. Every part here was seen to
// fail on the code of 1.5.1.
//
// Several copies of the connector share one search index. Up to 1.5.1 a copy wrote the text of a document at once
// and its line in the catalog (with the length of that text) a few seconds later. When two copies read the same
// document at about the same time, the text of one reading could stay beside the line of the other. Scans show it
// most, because text recognition gives slightly different text each time.
import fs from 'node:fs';
import path from 'node:path';
import { Client, StdioClientTransport, MOCK, SERVER, serverLib } from './lib/env.mjs';
let pass = 0, fail = 0;
const check = (l, c, d = '') => { if (c) { pass++; console.log('  ok  ', l); } else { fail++; console.log('  FAIL', l, '\n       ' + String(d).slice(0, 600)); } };
const BASE = `${MOCK}/data-r152`;
fs.rmSync(BASE, { recursive: true, force: true });
const ROOT = `${MOCK}/Tresors`; const W = 'Birch Labs/t19'; const T = (rel) => `${ROOT}/${rel}`;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
fs.rmSync(T(W), { recursive: true, force: true });
const catalogAt = (dir) => { try { return JSON.parse(fs.readFileSync(`${dir}/catalog.json`, 'utf8')).entries; } catch { return {}; } };
const { TextIndex } = await serverLib('textindex.js');
const { foldText, displayText } = await serverLib('textutil.js');

// What the index holds for one document: its line, its stored text, and whether the two agree.
function held(dir, key) {
  const e = catalogAt(dir)[key] || null;
  let text = null; try { text = fs.readFileSync(TextIndex.prototype._file.call({ textDir: `${dir}/text` }, key), 'utf8'); } catch { /* none */ }
  return { e, text, agree: Boolean(e && text !== null && e.c === text.length), say: `line: ${e ? `${e.c} characters, "${e.n}"` : 'none'}; text on disk: ${text === null ? 'none' : `${text.length} characters`}` };
}

console.log('A. Two copies of the connector read the same document at the same time');
{
  const st = { size: 1000, mtimeMs: 1700000000000 };
  const one = 'Invoice 4711 of 3 March, total 1.250,00 EUR';            // the first reading
  const two = 'Invoice 47l1 of 3 March, tota1 1.250,0O EUR, page 2';    // the second: recognised a little differently
  const key = 'Birch Labs/scan.pdf';

  // The order seen at a first sync on a Mac: both read, then the second saves, then the first.
  let dir = `${BASE}/a1`; let A = new TextIndex(dir); let B = new TextIndex(dir);
  await A.put(key, st, { status: 'ok', text: one, note: 'reading one' });
  await B.put(key, st, { status: 'ok', text: two, note: 'reading two' });
  B.save(); A.save();
  let h = held(dir, key);
  check('the copy that saves last does not put its line beside the text of the other reading', h.agree && h.e.n === 'reading two' && h.text === two, h.say);

  // The other order. At no moment may a line stand beside the text of another reading, also not while only one of
  // the two copies has saved.
  dir = `${BASE}/a2`; A = new TextIndex(dir); B = new TextIndex(dir);
  await A.put(key, st, { status: 'ok', text: one, note: 'reading one' });
  await B.put(key, st, { status: 'ok', text: two, note: 'reading two' });
  A.save();
  const between = held(dir, key);
  B.save();
  h = held(dir, key);
  check('while the copy whose text was replaced has saved and the other has not yet, its line is not in the catalog; afterwards the line of the text on disk is', !between.e && h.agree && h.e.n === 'reading two', `in between: ${between.say} | afterwards: ${h.say}`);

  // A reading that was not overtaken keeps its line, as before.
  dir = `${BASE}/a3`; A = new TextIndex(dir);
  await A.put(key, st, { status: 'ok', text: one, note: 'reading one' }); A.save();
  h = held(dir, key);
  check('a reading that no other copy overtook is kept with its line, as before', h.agree && h.e.n === 'reading one' && h.e.f > 0, h.say);

  // The search form (the text prepared for searching) of the other reading, put in place after this copy's text.
  // The two texts have the same length here, so a check by size alone would take the foreign form for the right one.
  dir = `${BASE}/a4`; A = new TextIndex(dir);
  const same = 'Invoice 47l1 of 3 March, tota1 1.250,0O EUR';
  await A.put(key, st, { status: 'ok', text: one, note: 'reading one' });
  const foreign = Buffer.from(foldText(displayText(same)), 'utf8'); const tmp = `${A._foldFile(key)}.other.tmp`;
  fs.writeFileSync(tmp, foreign); fs.renameSync(tmp, A._foldFile(key));
  A.save();
  let R = new TextIndex(dir); let line = R.map.get(key); let form = await R.readFold(key, line);
  const ownForm = Buffer.from(foldText(displayText(one)), 'utf8');
  h = held(dir, key);
  check('a search form of another reading is never used with this line: the line is kept without it, and a search reads the stored text', h.agree && foreign.length === ownForm.length && (form === null || form.equals(ownForm)), `form used: ${form === null ? 'none' : form.toString('utf8')}`);
  const renewed = await R.refoldAll(); R.save();
  R = new TextIndex(dir); line = R.map.get(key); form = await R.readFold(key, line);
  check('the search form is then made again from the stored text, without the document being read', renewed === 1 && form !== null && form.equals(ownForm) && held(dir, key).agree, `renewed: ${renewed}; form: ${form === null ? 'none' : form.toString('utf8')}`);

  // A search form made again from the stored text (as above) by one copy, while another copy reads a newer version
  // of the document. The newer reading stands: the line of the older one does not come back with the new form.
  dir = `${BASE}/a5`; const A0 = new TextIndex(dir);
  await A0.put(key, st, { status: 'ok', text: one, note: 'older version' }); A0.save();
  const cat = JSON.parse(fs.readFileSync(`${dir}/catalog.json`, 'utf8')); delete cat.entries[key].f; delete cat.entries[key].fv;
  fs.writeFileSync(`${dir}/catalog.json`, JSON.stringify(cat));
  A = new TextIndex(dir); B = new TextIndex(dir);
  const made = await A.refold(key);
  await B.put(key, { size: 1200, mtimeMs: st.mtimeMs + 60000 }, { status: 'ok', text: two, note: 'newer version' }); B.save();
  A.save();
  h = held(dir, key);
  check('a search form made again from an older text does not bring back the line of that text over a newer reading', made && h.agree && h.e.n === 'newer version', h.say);
}

console.log('B. What 1.5.1 has already left behind is mended');
{
  // An index as 1.5.1 could leave it: for one document the text of one reading beside the line of another; for a
  // document opened with a password the same. The first is read again. The second cannot be (the password is not
  // kept), and its text must not be lost: its line is made to agree with the text on disk.
  {
    // The mending is done by one copy while another may just be reading the same document: the newer reading stands.
    const st = { size: 1000, mtimeMs: 1700000000000 }; const key = 'Birch Labs/scan.pdf'; const dir = `${BASE}/b0`;
    const A0 = new TextIndex(dir); await A0.put(key, st, { status: 'ok', text: 'An older reading of the scan.', note: 'older' }); A0.save();
    fs.writeFileSync(A0._file(key), 'The text of another reading, left beside the older line by 1.5.1.');
    const A = new TextIndex(dir); const B = new TextIndex(dir);
    const found = typeof A.checkTexts === 'function' ? await A.checkTexts() : { again: [] }; // (1.5.1 has no such step)
    await B.put(key, st, { status: 'ok', text: 'A new reading by another copy, made while the mending ran.', note: 'newer' }); B.save();
    A.save();
    const h = held(dir, key);
    check('the mending takes out only the line it found wrong, never a newer reading that another copy has saved meanwhile', found.again.length === 1 && h.agree && h.e.n === 'newer', `${JSON.stringify(found)} | ${h.say}`);
  }
  {
    // Found in a test build of 1.5.2: the copy that mends works from the catalog it read at the start
    // of its pass. Another copy has meanwhile read the changed document again and saved. The mending sees the newer
    // text beside the older line it knows: the line it takes out is only its own view, and the newer text on disk,
    // with its search form, must stay. (That test build deleted them at once, which left a fresh line with no text.)
    const key = 'Birch Labs/changed.pdf'; const dir = `${BASE}/b1`;
    const v1 = { size: 1000, mtimeMs: 1700000000000 }; const v2 = { size: 1200, mtimeMs: 1700000600000 };
    const seed = new TextIndex(dir); await seed.put(key, v1, { status: 'ok', text: 'first version of the document', note: 'first' }); seed.save();
    const A = new TextIndex(dir); A.refresh(true);
    const B = new TextIndex(dir); B.refresh(true);
    await B.put(key, v2, { status: 'ok', text: 'second version of the document, a little longer', note: 'second' }); B.save();
    const found = typeof A.checkTexts === 'function' ? await A.checkTexts() : { again: [] }; // (1.5.1 has no such step)
    await sleep(100);
    A.refresh(true); A.dirty = true; A.save();
    const h = held(dir, key);
    const form = await new TextIndex(dir).readFold(key, h.e);
    check('the mending never deletes the text of a newer reading that another copy saved before it looked: that reading stands whole, text, line and search form', found.again.length === 1 && h.agree && h.e.n === 'second' && form !== null, `${JSON.stringify(found)} | ${h.say} | search form: ${form === null ? 'none' : `${form.length} bytes`}`);
  }
  fs.mkdirSync(T(`${W}/b`), { recursive: true });
  fs.writeFileSync(T(`${W}/b/plain.txt`), 'A plain note about the harbour project. PLAIN-MARKER-5701.');
  fs.writeFileSync(T(`${W}/b/locked.txt`), 'A note standing in for a document opened with a password. LOCKED-MARKER-5702.');
  fs.writeFileSync(T(`${W}/b/good.txt`), 'A note whose text and line agree. GOOD-MARKER-5703.');
  const DATA = `${BASE}/mend`;
  const env = { ...process.env, TRESORIT_ROOT: ROOT, TRESORIT_DATA_DIR: DATA, TRESORIT_BACKGROUND_INDEX: 'true', TRESORIT_INDEX_DELAY_MS: '200', TRESORIT_INDEX_INTERVAL_MS: '600000', TRESORIT_PREFLIGHT_GATE: 'off', TRESORIT_OCR: 'false', TRESORIT_HOLDING_DAYS: '0' };
  const passDone = async (since) => { for (let i = 0; i < 360; i++) { await sleep(500); try { const b = JSON.parse(fs.readFileSync(`${DATA}/index/background.json`, 'utf8')); if (!b.running && b.lastPass > since) return true; } catch { /* not yet */ } } return false; };
  const run = async () => {
    const since = Date.now();
    const transport = new StdioClientTransport({ command: process.execPath, args: [SERVER], env, stderr: 'ignore' });
    const client = new Client({ name: 't', version: '1' }, { capabilities: {} }); await client.connect(transport);
    await client.callTool({ name: 'tresorit_connector_status', arguments: {} });
    const done = await passDone(since);
    await client.close(); await sleep(400);
    return done;
  };
  const logText = () => { try { return fs.readdirSync(`${DATA}/logs`).map((f) => fs.readFileSync(`${DATA}/logs/${f}`, 'utf8')).join(''); } catch { return ''; } };
  const idx = `${DATA}/index`; const k = (name) => `${W}/b/${name}`;
  const first = await run();
  const ready = ['plain.txt', 'locked.txt', 'good.txt'].every((n) => held(idx, k(n)).agree);
  // What a second reading by another copy left: another text on disk, beside the line of the first reading.
  const ix = new TextIndex(idx);
  fs.writeFileSync(ix._file(k('plain.txt')), 'A plain note about the harbour project. PLAIN-MARKER-5701. And words of another reading.');
  const cat = JSON.parse(fs.readFileSync(`${idx}/catalog.json`, 'utf8')); cat.entries[k('locked.txt')].pw = 1; fs.writeFileSync(`${idx}/catalog.json`, JSON.stringify(cat));
  const pwText = 'Text read with a password typed on this Mac. LOCKED-MARKER-5702. It is longer than the line says.';
  fs.writeFileSync(ix._file(k('locked.txt')), pwText);
  const goodBefore = held(idx, k('good.txt')).text;
  const logBefore = logText().length;
  const second = await run();
  const plain = held(idx, k('plain.txt')); const locked = held(idx, k('locked.txt')); const good = held(idx, k('good.txt'));
  const said = logText().slice(logBefore);
  check('the test index was made and the pass after the damage ran', first && ready && second, `first pass: ${first}; all three agreed: ${ready}; second pass: ${second}`);
  check('a document whose stored text does not have the length its line records is read again: text and line agree, and the text is the document\'s own', plain.agree && plain.text === fs.readFileSync(T(k('plain.txt')), 'utf8'), plain.say);
  check('a document opened with a password is not read again: its text is kept as it was, and its line is made to agree with it', locked.agree && locked.text === pwText && locked.e.pw === 1, locked.say);
  check('a document whose text and line agree is left as it was', good.agree && good.text === goodBefore, good.say);
  check('the access log says what was mended', /1 document\(s\) whose stored text did not match the search index are read again/.test(said) && /the search index record of 1 document\(s\) opened with a password was made to match its stored text/.test(said), said.slice(0, 600));

  // A later pass finds nothing more to mend, and reads nothing again.
  const logMiddle = logText().length;
  const stamps = () => ['plain.txt', 'locked.txt', 'good.txt'].map((n) => fs.statSync(ix._file(k(n))).mtimeMs).join(',');
  const before3 = stamps();
  const third = await run();
  const said3 = logText().slice(logMiddle);
  check('a later pass finds nothing more to mend and reads none of the three again', third && !/stored text did not match|was made to match its stored text/.test(said3) && stamps() === before3 && ['plain.txt', 'locked.txt', 'good.txt'].every((n) => held(idx, k(n)).agree), `${said3.slice(0, 400)} | text files changed: ${stamps() !== before3}`);
}

fs.rmSync(T(W), { recursive: true, force: true });
console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
