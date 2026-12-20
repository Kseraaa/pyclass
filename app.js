'use strict';

/* =====================================================================
   PyClass Notebook — Colab-style Python notebook for classrooms.
   No AI features. Only text copied inside PyClass can be pasted (js/editor-kit.js).
   Python runs in the browser via Pyodide (no server needed).
   ===================================================================== */

const $ = (s) => document.querySelector(s);
const notebookEl = $('#notebook');

const MAX_OUTPUT_CHARS = 100000;  // per cell, to keep the page responsive
const SUBMIT_OUTPUT_CHARS = 3000; // per output, to keep submission links short
const INPUT_BYTES = 65536;        // max length of one input() answer
// input() and gentle Stop need SharedArrayBuffer, which needs the COOP/COEP headers in netlify.toml
const CAN_SHARE = self.crossOriginIsolated && typeof SharedArrayBuffer === 'function';

const DEFAULT_NB = {
  title: 'โน้ตบุ๊กไม่มีชื่อ',
  cells: [
    {
      type: 'markdown',
      source:
        '# ยินดีต้อนรับ\n\n' +
        'กด **Shift+Enter** เพื่อรันเซลล์แล้วไปเซลล์ถัดไป หรือ **Ctrl+Enter** เพื่อรันอย่างเดียว\n\n' +
        '> โน้ตบุ๊กนี้ไม่มี AI และไม่อนุญาตให้วางโค้ด — พิมพ์เองนะ!',
    },
    { type: 'code', source: 'name = input("ชื่ออะไร? ")\nprint("สวัสดี", name)' },
    { type: 'code', source: 'for i in range(1, 6):\n    print(i, "x 2 =", i * 2)' },
  ],
};

const state = {
  mode: 'normal',          // normal | assignment | submission
  storageKey: 'nb:main',
  assignmentId: null,
  assignmentNb: null,
  cells: [],
  active: null,
  execCount: 0,
};

let worker = null;
let interruptArr = null;
let inputBuf = null;
let pyReady = null;
let pendingRun = null;   // { resolve } for the cell currently running in the worker
let pendingInput = null; // { row, prompt, cell } while input() waits for an answer
let runGen = 0;          // bumped by Stop/Restart so queued cells are skipped
let runChain = Promise.resolve();
let currentCell = null;
let saveTimer = null;
let cellSeq = 0;

/* ---------------------------------------------------------------- utils */

function el(tag, attrs = {}, ...children) {
  const node = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs)) {
    if (k === 'class') node.className = v;
    else if (k.startsWith('on')) node.addEventListener(k.slice(2), v);
    else node.setAttribute(k, v);
  }
  for (const c of children) node.append(c);
  return node;
}

let toastTimer = null;
function toast(msg) {
  const t = $('#toast');
  t.textContent = msg;
  t.classList.add('show');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => t.classList.remove('show'), 2500);
}

function setStatus(text, kind = 'busy') {
  const s = $('#status');
  s.textContent = text;
  s.className = 'status ' + kind;
}

function hashStr(s) {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return (h >>> 0).toString(36).toUpperCase().padStart(6, '0').slice(-6);
}

const encode = (obj) => LZString.compressToEncodedURIComponent(JSON.stringify(obj));
function decode(s) {
  try { return JSON.parse(LZString.decompressFromEncodedURIComponent(s)); } catch { return null; }
}
const baseUrl = () => location.href.split('#')[0];

/* ---------------------------------------------------------------- cells */

function createCell(type, source = '', opts = {}) {
  const readOnly = state.mode === 'submission';
  const cell = { id: ++cellSeq, type, outputs: [], count: opts.count ?? null, editing: false };

  const root = el('div', { class: `cell ${type}` });
  const side = el('div', { class: 'cell-side' });
  const main = el('div', { class: 'cell-main' });
  const editorWrap = el('div', { class: 'editor-wrap' });
  main.append(editorWrap);

  if (type === 'code') {
    const runBtn = el('button', {
      class: 'run-btn',
      title: 'รัน (Shift+Enter)',
      onclick: () => (currentCell === cell ? stop() : runCell(cell)),
    });
    cell.countEl = el('span', { class: 'count' });
    side.append(runBtn, cell.countEl);
    cell.outputEl = el('div', { class: 'output' });
    main.append(cell.outputEl);
  } else {
    cell.mdView = el('div', { class: 'md-view' });
    cell.mdView.addEventListener('dblclick', () => { if (!readOnly) editMarkdown(cell); });
    main.append(cell.mdView);
  }

  const tools = el('div', { class: 'cell-tools' },
    el('button', { title: 'เลื่อนขึ้น', onclick: () => moveCell(cell, -1) }, '↑'),
    el('button', { title: 'เลื่อนลง', onclick: () => moveCell(cell, 1) }, '↓'),
    el('button', { title: 'ลบเซลล์', onclick: () => deleteCell(cell) }, '×'),
  );
  const adder = el('div', { class: 'adder' },
    el('button', { onclick: () => insertAfter(cell, 'code') }, '+ โค้ด'),
    el('button', { onclick: () => insertAfter(cell, 'markdown') }, '+ ข้อความ'),
  );
  root.append(side, main, tools, adder);
  root.addEventListener('mousedown', () => setActive(cell));
  cell.root = root;

  const runKeys = {
    'Shift-Enter': () => runAndAdvance(cell),
    'Ctrl-Enter': () => runCell(cell),
    'Cmd-Enter': () => runCell(cell),
  };
  cell.cm = CodeMirror(editorWrap, EditorKit.options({
    value: source,
    mode: type === 'code' ? 'python' : 'markdown',
    lineNumbers: type === 'code',
    lineWrapping: type !== 'code',
    indentUnit: 4,
    tabSize: 4,
    indentWithTabs: false,
    matchBrackets: true,
    autoCloseBrackets: type === 'code',
    viewportMargin: Infinity,
    dragDrop: false,
    readOnly,
    extraKeys: EditorKit.keys(runKeys),
  }));
  EditorKit.setup(cell.cm, { guides: type === 'code' });
  cell.cm.on('change', scheduleSave);
  cell.cm.on('focus', () => setActive(cell));

  if (type === 'code') {
    for (const o of opts.outputs || []) addOutput(cell, o.t, o.v);
    updateCount(cell);
  } else if (source.trim() === '' && !readOnly) {
    editMarkdown(cell);
  } else {
    renderMarkdown(cell);
  }
  return cell;
}

function mountCell(cell, index = state.cells.length) {
  const ref = state.cells[index]?.root || null;
  notebookEl.insertBefore(cell.root, ref);
  state.cells.splice(index, 0, cell);
  cell.cm.refresh();
}

function setActive(cell) {
  if (state.active === cell) return;
  state.active?.root.classList.remove('active');
  state.active = cell;
  cell?.root.classList.add('active');
}

function insertAfter(cell, type) {
  const idx = cell ? state.cells.indexOf(cell) + 1 : state.cells.length;
  const c = createCell(type);
  mountCell(c, idx);
  setActive(c);
  c.cm.focus();
  scheduleSave();
  return c;
}

function moveCell(cell, dir) {
  const i = state.cells.indexOf(cell);
  const j = i + dir;
  if (j < 0 || j >= state.cells.length) return;
  state.cells.splice(i, 1);
  state.cells.splice(j, 0, cell);
  notebookEl.insertBefore(cell.root, state.cells[j + 1]?.root || null);
  cell.cm.refresh();
  scheduleSave();
}

function deleteCell(cell) {
  if (cell.cm.getValue().trim() && !confirm('ลบเซลล์นี้?')) return;
  const i = state.cells.indexOf(cell);
  state.cells.splice(i, 1);
  cell.root.remove();
  if (state.active === cell) state.active = null;
  scheduleSave();
}

function editMarkdown(cell) {
  cell.editing = true;
  cell.mdView.hidden = true;
  cell.root.querySelector('.editor-wrap').hidden = false;
  cell.cm.refresh();
  cell.cm.focus();
}

function renderMarkdown(cell) {
  const src = cell.cm.getValue();
  cell.editing = false;
  cell.mdView.innerHTML = DOMPurify.sanitize(marked.parse(src));
  cell.mdView.hidden = false;
  cell.root.querySelector('.editor-wrap').hidden = src.trim() !== '' || state.mode === 'submission';
}

function updateCount(cell) {
  if (!cell.countEl) return;
  cell.countEl.textContent = cell.root.classList.contains('running') ? '[*]' : `[${cell.count ?? ' '}]`;
}

/* -------------------------------------------------------------- outputs */

function clearOutputs(cell) {
  cell.outputs = [];
  cell.outChars = 0;
  cell.outputEl.replaceChildren();
}

function addOutput(cell, kind, value) {
  if (kind === 'img') {
    cell.outputs.push({ t: 'img', v: value });
    cell.outputEl.append(el('img', { src: 'data:image/png;base64,' + value, alt: 'กราฟ' }));
    return;
  }
  cell.outChars = (cell.outChars || 0) + value.length;
  if (cell.outChars > MAX_OUTPUT_CHARS) {
    if (!cell.truncated) {
      cell.truncated = true;
      addOutputText(cell, 'err', '\n… ผลลัพธ์ยาวเกินไป ตัดส่วนที่เหลือทิ้ง\n');
    }
    return;
  }
  cell.truncated = false;
  addOutputText(cell, kind, value);
}

function addOutputText(cell, kind, value) {
  const last = cell.outputs[cell.outputs.length - 1];
  if (last && last.t === kind) {
    last.v += value;
    cell.outputEl.lastChild.textContent = last.v;
  } else {
    cell.outputs.push({ t: kind, v: value });
    cell.outputEl.append(el('pre', { class: kind }, value));
  }
}

/* ------------------------------------------------------------- runtime */

function startRuntime() {
  worker?.terminate();
  if (CAN_SHARE) {
    interruptArr = new Uint8Array(new SharedArrayBuffer(1));
    inputBuf = new SharedArrayBuffer(8 + INPUT_BYTES);
  }
  setStatus('กำลังโหลด Python…', 'busy');
  worker = new Worker('worker.js');
  pyReady = new Promise((resolve, reject) => {
    worker.onmessage = (e) => {
      const m = e.data;
      if (m.type === 'ready') {
        setStatus('พร้อม', 'ok');
        resolve();
      } else if (m.type === 'loaderror') {
        setStatus('โหลด Python ไม่สำเร็จ — ตรวจอินเทอร์เน็ตแล้วรีเฟรช', 'err');
        reject(new Error(m.error));
      } else {
        onWorkerMessage(m);
      }
    };
    worker.onerror = (e) => {
      setStatus('โหลด Python ไม่สำเร็จ — ตรวจอินเทอร์เน็ตแล้วรีเฟรช', 'err');
      reject(new Error(e.message || 'worker error'));
    };
  });
  pyReady.catch(() => {});
  worker.postMessage({ type: 'init', interruptBuffer: interruptArr?.buffer ?? null, inputBuffer: inputBuf });
}

function onWorkerMessage(m) {
  if (m.type === 'out') {
    if (currentCell) addOutput(currentCell, m.kind, m.text);
  } else if (m.type === 'status') {
    setStatus(m.text.replace(/^Loading/, 'กำลังโหลด'), 'busy');
  } else if (m.type === 'input') {
    showInputBox(m.prompt);
  } else if (m.type === 'done') {
    const p = pendingRun;
    pendingRun = null;
    p?.resolve(m);
  }
}

/* input() answers travel through inputBuf; see worker.js for the layout */
function answerInput(stateCode, bytes = new Uint8Array()) {
  const ctl = new Int32Array(inputBuf, 0, 2);
  new Uint8Array(inputBuf, 8, bytes.length).set(bytes);
  ctl[1] = bytes.length;
  Atomics.store(ctl, 0, stateCode);
  Atomics.notify(ctl, 0);
}

function showInputBox(prompt) {
  const cell = currentCell;
  if (!cell) return answerInput(2);
  const field = el('input', { type: 'text', class: 'stdin', autocomplete: 'off', spellcheck: 'false', 'aria-label': 'ป้อนข้อมูล' });
  const row = el('div', { class: 'stdin-row' }, el('span', { class: 'stdin-prompt' }, prompt), field,
    el('span', { class: 'stdin-hint' }, 'กด Enter'));
  cell.outputEl.append(row);
  pendingInput = { row, prompt, cell };
  field.addEventListener('keydown', (e) => {
    if (e.key !== 'Enter' || e.isComposing) return;
    e.preventDefault();
    pendingInput = null;
    row.remove();
    addOutput(cell, 'out', prompt + field.value + '\n');
    answerInput(1, new TextEncoder().encode(field.value).slice(0, INPUT_BYTES));
    setStatus('กำลังรัน…', 'busy');
  });
  field.focus();
  setStatus('รอให้พิมพ์คำตอบ…', 'busy');
}

function cancelInput() {
  if (!pendingInput) return;
  pendingInput.row.remove();
  pendingInput = null;
  answerInput(2);
}

function runCell(cell) {
  if (cell.type === 'markdown') {
    renderMarkdown(cell);
    return Promise.resolve();
  }
  const gen = runGen;
  runChain = runChain.then(() => execCell(cell, gen)).catch((err) => console.error(err));
  return runChain;
}

async function execCell(cell, gen) {
  if (gen !== runGen || !state.cells.includes(cell)) return;
  clearOutputs(cell);
  cell.root.classList.add('running');
  document.body.classList.add('busy');
  cell.count = ++state.execCount;
  updateCount(cell);
  setStatus('กำลังรัน…', 'busy');
  try {
    await pyReady;
    currentCell = cell;
    if (interruptArr) interruptArr[0] = 0;
    const res = await new Promise((resolve) => {
      pendingRun = { resolve };
      worker.postMessage({ type: 'run', code: cell.cm.getValue(), fname: `<cell ${cell.count}>` });
    });
    if (res.error) addOutput(cell, 'err', res.error + '\n');
    for (const b of res.images || []) addOutput(cell, 'img', b);
    if (res.result != null) addOutput(cell, 'res', res.result);
  } catch (err) {
    addOutput(cell, 'err', String(err.message || err) + '\n');
  } finally {
    currentCell = null;
    cell.root.classList.remove('running');
    document.body.classList.remove('busy');
    updateCount(cell);
    if (worker && !pendingRun) pyReady.then(() => setStatus('พร้อม', 'ok'), () => {});
    scheduleSave();
  }
}

// Throws away the Python process (and all variables) and starts a new one.
function hardRestart(reason) {
  runGen++;
  const p = pendingRun;
  pendingRun = null;
  if (pendingInput) {
    pendingInput.row.remove();
    pendingInput = null;
  }
  startRuntime();
  p?.resolve({ error: reason });
}

function stop() {
  runGen++;
  const p = pendingRun;
  if (!p) return;
  if (!interruptArr) {
    hardRestart('KeyboardInterrupt — หยุดแล้ว (ตัวแปรทั้งหมดถูกล้าง)');
    return;
  }
  if (pendingInput) cancelInput();
  else interruptArr[0] = 2; // SIGINT → KeyboardInterrupt inside Python
  setTimeout(() => {
    if (pendingRun === p) hardRestart('หยุดไม่ได้ — เริ่ม Python ใหม่แล้ว (ตัวแปรทั้งหมดถูกล้าง)');
  }, 3000);
}

function runAndAdvance(cell) {
  runCell(cell);
  const next = state.cells[state.cells.indexOf(cell) + 1];
  if (next) {
    setActive(next);
    if (next.type === 'code' || next.editing) next.cm.focus();
  } else if (state.mode !== 'submission') {
    insertAfter(cell, 'code');
  }
}

function runAll() {
  for (const c of state.cells) runCell(c);
}

function restart() {
  hardRestart('KeyboardInterrupt — รีสตาร์ท');
  state.execCount = 0;
  toast('รีสตาร์ทแล้ว — ตัวแปรทั้งหมดถูกล้าง');
}

/* ---------------------------------------------------- save & serialize */

function serialize(includeOutputs = true) {
  return {
    title: $('#title').value,
    cells: state.cells.map((c) => {
      const out = { type: c.type, source: c.cm.getValue() };
      if (includeOutputs && c.type === 'code') {
        out.outputs = c.outputs;
        out.count = c.count;
      }
      return out;
    }),
  };
}

function loadNotebook(nb) {
  notebookEl.replaceChildren();
  state.cells = [];
  state.active = null;
  state.execCount = 0;
  $('#title').value = nb.title || 'โน้ตบุ๊กไม่มีชื่อ';
  for (const c of nb.cells || []) {
    mountCell(createCell(c.type === 'markdown' ? 'markdown' : 'code', c.source || '', c));
  }
  if (!state.cells.length && state.mode !== 'submission') mountCell(createCell('code'));
}

function scheduleSave() {
  if (state.mode === 'submission') return;
  clearTimeout(saveTimer);
  saveTimer = setTimeout(save, 500);
}

let warnedQuota = false;
function save() {
  if (state.mode === 'cloud') cloudChanged();
  try {
    localStorage.setItem(state.storageKey, JSON.stringify(serialize()));
    // when this browser last changed it (keeps edits that never reached the account)
    if (state.mode === 'cloud') localStorage.setItem(state.storageKey + ':at', String(Date.now()));
  } catch {
    if (!warnedQuota) {
      warnedQuota = true;
      toast('บันทึกในเครื่องไม่ได้ (พื้นที่เต็ม) — ดาวน์โหลด .ipynb เก็บไว้');
    }
  }
}

function readSaved() {
  try {
    const raw = localStorage.getItem(state.storageKey);
    return raw ? JSON.parse(raw) : null;
  } catch {
    return null;
  }
}

/* ---------------------------------------------------------------- ipynb */

function toIpynb(nb) {
  return {
    nbformat: 4,
    nbformat_minor: 4,
    metadata: {
      kernelspec: { name: 'python3', display_name: 'Python 3', language: 'python' },
      language_info: { name: 'python' },
    },
    cells: nb.cells.map((c) => {
      const source = c.source.split(/(?<=\n)/);
      if (c.type === 'markdown') return { cell_type: 'markdown', metadata: {}, source };
      return {
        cell_type: 'code',
        metadata: {},
        execution_count: c.count ?? null,
        source,
        outputs: (c.outputs || []).map((o) => {
          if (o.t === 'img') return { output_type: 'display_data', metadata: {}, data: { 'image/png': o.v } };
          if (o.t === 'res') return { output_type: 'execute_result', metadata: {}, execution_count: c.count ?? null, data: { 'text/plain': o.v } };
          return { output_type: 'stream', name: o.t === 'err' ? 'stderr' : 'stdout', text: o.v };
        }),
      };
    }),
  };
}

function fromIpynb(data, fallbackTitle) {
  const join = (s) => (Array.isArray(s) ? s.join('') : s || '');
  const cells = (data.cells || [])
    .filter((c) => c.cell_type === 'code' || c.cell_type === 'markdown')
    .map((c) => {
      if (c.cell_type === 'markdown') return { type: 'markdown', source: join(c.source) };
      const outputs = [];
      for (const o of c.outputs || []) {
        if (o.output_type === 'stream') outputs.push({ t: o.name === 'stderr' ? 'err' : 'out', v: join(o.text) });
        else if (o.output_type === 'error') outputs.push({ t: 'err', v: `${o.ename}: ${o.evalue}\n` });
        else if (o.data?.['image/png']) outputs.push({ t: 'img', v: join(o.data['image/png']).replace(/\s/g, '') });
        else if (o.data?.['text/plain']) outputs.push({ t: 'res', v: join(o.data['text/plain']) });
      }
      return { type: 'code', source: join(c.source), outputs, count: c.execution_count };
    });
  return { title: fallbackTitle, cells };
}

function download() {
  const nb = serialize();
  const blob = new Blob([JSON.stringify(toIpynb(nb), null, 1)], { type: 'application/x-ipynb+json' });
  const a = el('a', { href: URL.createObjectURL(blob), download: (nb.title || 'notebook') + '.ipynb' });
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
}

$('#fileOpen').addEventListener('change', async (e) => {
  const file = e.target.files[0];
  e.target.value = '';
  if (!file) return;
  try {
    const data = JSON.parse(await file.text());
    const nb = fromIpynb(data, file.name.replace(/\.ipynb$/i, ''));
    if (signedIn()) { createCloud(nb); return; }
    loadNotebook(nb);
    save();
    toast('เปิดไฟล์แล้ว');
  } catch {
    toast('ไฟล์นี้ไม่ใช่ .ipynb ที่ถูกต้อง');
  }
});

/* --------------------------------------------------------------- dialog */

function openDialog(title, content, buttons) {
  const dlg = $('#dlg');
  $('#dlgTitle').textContent = title;
  $('#dlgContent').replaceChildren(...content);
  $('#dlgButtons').replaceChildren(...buttons);
  dlg.showModal();
}

async function copyText(text, input) {
  try {
    await navigator.clipboard.writeText(text);
    toast('คัดลอกลิงก์แล้ว');
  } catch {
    input.select();
    toast(document.execCommand('copy') ? 'คัดลอกลิงก์แล้ว' : 'กด Ctrl+C เพื่อคัดลอก');
  }
}

function linkRow(url) {
  const input = el('input', { type: 'text', readonly: '', value: url });
  input.addEventListener('focus', () => input.select());
  const btn = el('button', { type: 'button', class: 'primary', onclick: () => copyText(url, input) }, 'คัดลอก');
  return { row: el('div', { class: 'link-row' }, input, btn), input };
}

function lengthNote(url) {
  return url.length > 8000
    ? el('p', {}, `ลิงก์ยาว ${url.length.toLocaleString()} ตัวอักษร บางแอปอาจตัดลิงก์ — ถ้าเปิดไม่ได้ให้ส่งไฟล์ .ipynb แทน`)
    : '';
}

function makeAssignmentLink() {
  const payload = encode({ v: 1, nb: serialize(false) });
  const id = hashStr(payload);
  const url = `${baseUrl()}#a=${payload}`;
  const { row } = linkRow(url);
  openDialog('ลิงก์งานสำหรับนักเรียน', [
    el('p', {}, 'ส่งลิงก์นี้ให้นักเรียนทาง LINE / Google Classroom นักเรียนจะได้โจทย์ชุดนี้ (ไม่รวมผลลัพธ์)'),
    row,
    el('p', {}, `รหัสงาน: `, el('b', {}, id), ' — งานที่นักเรียนส่งกลับมาจะแสดงรหัสนี้ ถ้าไม่ตรงแปลว่าไม่ได้ทำจากลิงก์นี้'),
    lengthNote(url),
  ], [el('button', { value: 'close' }, 'ปิด')]);
}

function compactForSubmit(nb) {
  for (const c of nb.cells) {
    if (!c.outputs) continue;
    c.outputs = c.outputs
      .filter((o) => o.t !== 'img')
      .map((o) => ({ t: o.t, v: o.v.length > SUBMIT_OUTPUT_CHARS ? o.v.slice(0, SUBMIT_OUTPUT_CHARS) + '\n…(ตัด)\n' : o.v }));
  }
  return nb;
}

function submitWork() {
  let savedName = '';
  try { savedName = localStorage.getItem('student-name') || ''; } catch {}
  const nameInput = el('input', { type: 'text', id: 'stuName', placeholder: 'เช่น ด.ช.สมชาย ใจดี ม.2/1 เลขที่ 5', value: savedName });
  const result = el('div');
  const genBtn = el('button', { type: 'button', class: 'primary', onclick: generate }, 'สร้างลิงก์ส่งงาน');

  function generate() {
    const name = nameInput.value.trim();
    if (!name) { nameInput.focus(); toast('กรุณาพิมพ์ชื่อก่อน'); return; }
    try { localStorage.setItem('student-name', name); } catch {}
    const data = { v: 1, name, at: new Date().toISOString(), aid: state.assignmentId, nb: compactForSubmit(serialize()) };
    const url = `${baseUrl()}#s=${encode(data)}`;
    const { row, input } = linkRow(url);
    result.replaceChildren(
      el('p', {}, 'คัดลอกลิงก์นี้ไปส่งครูตามช่องทางที่ครูกำหนด (Google Form / Classroom / LINE)'),
      row,
      lengthNote(url),
    );
    copyText(url, input);
  }

  openDialog('ส่งงาน', [
    el('label', { for: 'stuName' }, 'ชื่อ-นามสกุล / ห้อง / เลขที่'),
    nameInput,
    el('p', {}, 'ลิงก์จะบันทึกโค้ดและผลลัพธ์ (ไม่รวมรูปกราฟ) ณ ตอนนี้ ถ้าแก้งานต่อ ต้องกดส่งใหม่'),
    result,
  ], [el('button', { value: 'close' }, 'ปิด'), genBtn]);
}

/* -------------------------------------------------------- mode & init */

function applyMode() {
  document.body.dataset.mode = state.mode;
  const student = API.session()?.user && API.session().user.role !== 'teacher';
  document.querySelectorAll('[data-modes]').forEach((n) => {
    n.hidden = !n.dataset.modes.split(' ').includes(state.mode) || (n.hasAttribute('data-teacher') && student);
  });
  renderAccount();
  $('#title').readOnly = state.mode === 'submission';
}

function showBanner(...parts) {
  const b = $('#banner');
  b.replaceChildren(...parts);
  b.hidden = false;
}

const actions = {
  new: () => {
    if (signedIn()) return createCloud({ title: 'โน้ตบุ๊กไม่มีชื่อ', cells: [{ type: 'code', source: '' }] });
    if (!confirm('เริ่มโน้ตบุ๊กใหม่? งานที่ยังไม่ได้ดาวน์โหลดจะหายไป (เข้าสู่ระบบเพื่อเก็บหลายโน้ตบุ๊กในบัญชี)')) return;
    loadNotebook({ title: 'โน้ตบุ๊กไม่มีชื่อ', cells: [{ type: 'code', source: '' }] });
    save();
  },
  myNotebooks: () => openList(),
  share: () => openShare(),
  saveCopy: () => createCloud(Object.assign(serialize(), { title: 'สำเนาของ ' + $('#title').value })),
  download,
  makeLink: makeAssignmentLink,
  submit: submitWork,
  resetAssignment: () => {
    if (!confirm('ล้างงานที่ทำไว้ทั้งหมดแล้วเริ่มจากโจทย์ใหม่?')) return;
    loadNotebook(state.assignmentNb);
    save();
  },
  addCode: () => insertAfter(state.active, 'code'),
  addText: () => insertAfter(state.active, 'markdown'),
  runAll,
  stop,
  restart,
};
document.querySelectorAll('[data-act]').forEach((b) => b.addEventListener('click', () => actions[b.dataset.act]()));
$('#title').addEventListener('input', scheduleSave);
window.addEventListener('hashchange', () => location.reload());

function init() {
  const h = location.hash.slice(1);
  const payload = h.slice(2);
  const data = h.length > 2 ? decode(payload) : null;

  if (h.startsWith('a=') && data?.nb) {
    state.mode = 'assignment';
    state.assignmentId = hashStr(payload);
    state.assignmentNb = data.nb;
    state.storageKey = 'nb:a:' + state.assignmentId;
    applyMode();
    loadNotebook(readSaved() || data.nb);
    showBanner('งานที่ได้รับมอบหมาย · รหัสงาน ', el('code', {}, state.assignmentId),
      ' · งานบันทึกอัตโนมัติในเครื่องนี้ ทำเสร็จแล้วกด “ส่งงาน”');
  } else if (h.startsWith('s=') && data?.nb) {
    state.mode = 'submission';
    applyMode();
    loadNotebook(data.nb);
    const when = new Date(data.at).toLocaleString('th-TH', { dateStyle: 'medium', timeStyle: 'short' });
    showBanner('งานของ ', el('b', {}, data.name || '(ไม่ระบุชื่อ)'), ` · ส่งเมื่อ ${when} · รหัสงาน `,
      el('code', {}, data.aid || 'ไม่ได้ทำจากลิงก์งาน'),
      ' · ดูได้อย่างเดียว กด “Run all” เพื่อตรวจได้');
  } else if (h.startsWith('nb=')) {
    openCloud(h.slice(3));
  } else if (signedIn()) {
    openLatest();
  } else {
    if (h) toast('ลิงก์ไม่ถูกต้องหรือไม่ครบ — เปิดโน้ตบุ๊กปกติแทน');
    applyMode();
    loadNotebook(readSaved() || DEFAULT_NB);
    showBanner('โน้ตบุ๊กนี้บันทึกไว้ในเครื่องนี้เท่านั้น · ',
      el('a', { href: loginUrl() }, 'เข้าสู่ระบบ'), ' เพื่อบันทึกในบัญชี เปิดจากเครื่องไหนก็ได้ และแชร์ลิงก์ได้');
  }

  startRuntime();
}

/* ----------------------------------------------- notebooks in the account

   Signed in, every notebook lives in the account (Notebooks sheet) at notebook.html#nb=<id>.
   Edits are kept in this browser at once and sent to the account a few seconds after typing
   stops, like Colab's "saving…/all changes saved". Content is compressed with lz-string.
   Someone else's shared notebook opens in "shared" mode: it can be run and changed, but only
   "save a copy" keeps it. */

const CLOUD_DELAY = 3000;     // ms after the last edit
const CLOUD_MIN_GAP = 10000;  // ms between two saves to the account
const CLOUD_MAX = 45000;      // characters, see MAX_NOTEBOOK in js/core.js

const cloud = { id: null, info: null, dirty: false, saving: false, timer: null, lastSent: 0 };

function signedIn() {
  return !!API.session()?.token;
}
function loginUrl() {
  return 'login.html?next=' + encodeURIComponent('notebook.html' + location.hash);
}

function renderAccount() {
  const box = $('#account');
  const u = API.session()?.user;
  if (!u) {
    box.replaceChildren(el('a', { class: 'btn', href: loginUrl() }, 'Sign in'));
    return;
  }
  const initials = (u.name || u.email).trim().split(/\s+/)
    .map((w) => (w.match(/\p{L}/u) || [''])[0]).filter(Boolean).slice(0, 2).join('').toUpperCase();
  box.replaceChildren(el('span', { class: 'avatar', title: `${u.name || ''} · ${u.email}` }, initials));
}

function setSaveState(text, kind = '') {
  const s = $('#saveState');
  s.textContent = text;
  s.className = 'save-state ' + kind;
}

function packNotebook() {
  // full notebook first; if too big, drop pictures, then cut long outputs, then drop outputs
  const tries = [
    (nb) => nb,
    (nb) => { nb.cells.forEach((c) => { if (c.outputs) c.outputs = c.outputs.filter((o) => o.t !== 'img'); }); return nb; },
    (nb) => compactForSubmit(nb),
    (nb) => { nb.cells.forEach((c) => { delete c.outputs; }); return nb; },
  ];
  let nb = serialize();
  for (const t of tries) {
    nb = t(nb);
    const packed = 'lz:' + LZString.compressToBase64(JSON.stringify(nb));
    if (packed.length <= CLOUD_MAX) return packed;
  }
  return null;
}

function unpackNotebook(text) {
  if (!text) return { title: '', cells: [] };
  const json = text.startsWith('lz:') ? LZString.decompressFromBase64(text.slice(3)) : text;
  return JSON.parse(json);
}

function cloudChanged() {
  cloud.dirty = true;
  setSaveState('ยังไม่ได้บันทึก…', 'pending');
  clearTimeout(cloud.timer);
  const wait = Math.max(CLOUD_DELAY, cloud.lastSent + CLOUD_MIN_GAP - Date.now());
  cloud.timer = setTimeout(cloudSave, wait);
}

async function cloudSave() {
  if (state.mode !== 'cloud' || !cloud.dirty) return;
  if (cloud.saving) { cloudChanged(); return; }
  const content = packNotebook();
  if (!content) {
    setSaveState('ใหญ่เกินจะบันทึก — ลบบางเซลล์หรือดาวน์โหลด .ipynb', 'err');
    return;
  }
  cloud.saving = true;
  cloud.dirty = false;
  cloud.lastSent = Date.now();
  setSaveState('กำลังบันทึก…', 'pending');
  try {
    cloud.info = await API.call('nbSave', { id: cloud.id, title: $('#title').value, content });
    if (!cloud.dirty) setSaveState('บันทึกในบัญชีแล้ว ✓', 'ok');
  } catch (err) {
    cloud.dirty = true;
    if (err.code === 'auth') {
      setSaveState('หมดเวลาเข้าสู่ระบบ — งานยังอยู่ในเครื่องนี้', 'err');
      showBanner('หมดเวลาเข้าสู่ระบบ งานล่าสุดยังเก็บอยู่ในเครื่องนี้ · ', el('a', { href: loginUrl() }, 'เข้าสู่ระบบอีกครั้ง'), ' แล้วระบบจะบันทึกต่อให้');
    } else {
      setSaveState('บันทึกไม่สำเร็จ — จะลองใหม่', 'err');
      clearTimeout(cloud.timer);
      cloud.timer = setTimeout(cloudSave, 10000);
    }
  } finally {
    cloud.saving = false;
  }
}

async function cloudSaveNow() {
  if (state.mode !== 'cloud') { save(); toast('บันทึกในเครื่องนี้แล้ว'); return; }
  clearTimeout(cloud.timer);
  cloud.dirty = true;
  cloud.lastSent = 0;
  await cloudSave();
}

function startCloudView(id, info, nb) {
  state.mode = info.mine ? 'cloud' : 'shared';
  state.storageKey = (info.mine ? 'nb:c:' : 'nb:s:') + id;
  cloud.id = id;
  cloud.info = info;
  applyMode();
  loadNotebook(nb);
  document.title = (nb.title || 'Notebook') + ' — PyClass Notebook';
  if (info.mine) {
    setSaveState(info.shared ? 'บันทึกในบัญชีแล้ว ✓ · แชร์อยู่' : 'บันทึกในบัญชีแล้ว ✓', 'ok');
    $('#banner').hidden = true;
  } else {
    setSaveState('');
    showBanner('โน้ตบุ๊กของ ', el('b', {}, info.owner_name || 'คนอื่น'),
      ' · ลองแก้และรันได้ แต่จะไม่บันทึกลงต้นฉบับ กด “บันทึกสำเนาในบัญชีของฉัน” เพื่อเก็บไว้ทำต่อ');
  }
}

async function openCloud(id) {
  applyMode();
  if (!signedIn()) {
    loadNotebook({ title: 'ต้องเข้าสู่ระบบ', cells: [] });
    showBanner('เข้าสู่ระบบก่อนเพื่อเปิดโน้ตบุ๊กนี้ · ', el('a', { href: loginUrl() }, 'เข้าสู่ระบบ'));
    return;
  }
  setSaveState('กำลังเปิด…', 'pending');
  notebookEl.replaceChildren(el('div', { class: 'nb-loading' }, 'กำลังเปิดโน้ตบุ๊ก…'));
  try {
    const got = await API.call('nbGet', { id });
    let nb = unpackNotebook(got.content);
    // edits made here that never reached the account (closed too early, offline) win
    if (got.mine) {
      try {
        const local = JSON.parse(localStorage.getItem('nb:c:' + id) || 'null');
        const at = Number(localStorage.getItem('nb:c:' + id + ':at') || 0);
        if (local && at > (got.updated || 0)) { nb = local; cloud.dirty = true; }
      } catch {}
    }
    startCloudView(id, got, nb);
    if (cloud.dirty) cloudChanged();
  } catch (err) {
    setSaveState('');
    loadNotebook({ title: 'เปิดไม่ได้', cells: [] });
    showBanner('' + err.message + ' · ', el('a', { href: 'notebook.html' }, 'ไปที่โน้ตบุ๊กของฉัน'));
    if (err.code === 'auth') showBanner('หมดเวลาเข้าสู่ระบบ · ', el('a', { href: loginUrl() }, 'เข้าสู่ระบบอีกครั้ง'));
  }
}

function goTo(id) {
  history.replaceState(null, '', 'notebook.html#nb=' + id);
  openCloud(id);
}

async function createCloud(nb) {
  if (!signedIn()) { location.href = loginUrl(); return; }
  setSaveState('กำลังสร้าง…', 'pending');
  try {
    const content = 'lz:' + LZString.compressToBase64(JSON.stringify(nb));
    if (content.length > CLOUD_MAX) throw new Error('โน้ตบุ๊กนี้ใหญ่เกินไป');
    const info = await API.call('nbSave', { title: nb.title || 'โน้ตบุ๊กไม่มีชื่อ', content });
    history.pushState(null, '', 'notebook.html#nb=' + info.id);
    startCloudView(info.id, info, nb);
    toast('สร้างโน้ตบุ๊กในบัญชีแล้ว');
  } catch (err) {
    setSaveState('');
    toast(err.message);
  }
}

// notebook.html without an id: open the latest one. The first time, bring along what was
// kept on this computer before signing in (or start from the welcome notebook).
async function openLatest() {
  applyMode();
  setSaveState('กำลังเปิด…', 'pending');
  try {
    const list = await API.call('nbList');
    if (list.length) return goTo(list[0].id);
    const local = readSaved();
    await createCloud(local && local.cells && local.cells.length ? local : DEFAULT_NB);
  } catch (err) {
    setSaveState('');
    loadNotebook(readSaved() || DEFAULT_NB);
    showBanner('' + err.message);
  }
}

function fmtWhen(ms) {
  return ms ? new Date(ms).toLocaleString('th-TH', { dateStyle: 'medium', timeStyle: 'short' }) : '';
}

async function openList() {
  const box = el('div', { class: 'nb-list' }, el('p', { class: 'muted' }, 'กำลังโหลด…'));
  const search = el('input', { type: 'search', placeholder: 'ค้นหาโน้ตบุ๊ก', class: 'nb-search' });
  openDialog('โน้ตบุ๊กของฉัน', [search, box], [
    el('button', { value: 'close' }, 'ปิด'),
    el('button', { type: 'button', class: 'primary', onclick: () => { $('#dlg').close(); actions.new(); } }, '+ โน้ตบุ๊กใหม่'),
  ]);
  let list = [];
  const draw = () => {
    const q = search.value.trim().toLowerCase();
    const rows = list.filter((n) => !q || n.title.toLowerCase().includes(q));
    if (!rows.length) { box.replaceChildren(el('p', { class: 'muted' }, list.length ? 'ไม่พบ' : 'ยังไม่มีโน้ตบุ๊ก')); return; }
    box.replaceChildren(...rows.map((n) => el('div', { class: 'nb-row' + (n.id === cloud.id ? ' current' : '') },
      el('a', { href: 'notebook.html#nb=' + n.id, class: 'nb-open' },
        el('span', { class: 'nb-name' }, n.title, n.shared ? el('span', { class: 'nb-chip' }, 'แชร์อยู่') : ''),
        el('span', { class: 'nb-when' }, fmtWhen(n.updated))),
      el('button', {
        type: 'button', class: 'ghost-btn', title: 'ลบโน้ตบุ๊ก', 'aria-label': 'ลบ ' + n.title,
        onclick: async () => {
          if (!confirm(`ลบ “${n.title}”?`)) return;
          try {
            await API.call('nbDelete', { id: n.id });
            list = list.filter((x) => x.id !== n.id);
            if (n.id === cloud.id) { location.href = 'notebook.html'; return; }
            draw();
            toast('ลบแล้ว');
          } catch (err) { toast(err.message); }
        },
      }, '×'))));
  };
  search.addEventListener('input', draw);
  try {
    list = await API.call('nbList');
    draw();
  } catch (err) {
    box.replaceChildren(el('p', { class: 'error' }, err.message));
  }
}

function openShare() {
  if (state.mode !== 'cloud') return;
  const url = `${baseUrl()}#nb=${cloud.id}`;
  const { row, input } = linkRow(url);
  const on = el('input', { type: 'checkbox', id: 'shareOn' });
  on.checked = !!cloud.info?.shared;
  const note = el('p', { class: 'muted' });
  const drawNote = () => {
    note.textContent = on.checked
      ? 'ใครก็ได้ที่มีลิงก์และเข้าสู่ระบบ PyClass แล้ว เปิดดู รัน และบันทึกสำเนาของตัวเองได้ (แก้ต้นฉบับของคุณไม่ได้)'
      : 'ตอนนี้มีแค่คุณที่เปิดได้ — ติ๊กด้านบนก่อนส่งลิงก์ให้คนอื่น';
    row.hidden = !on.checked;
  };
  on.addEventListener('change', async () => {
    on.disabled = true;
    try {
      cloud.info = await API.call('nbShare', { id: cloud.id, shared: on.checked });
      drawNote();
      setSaveState(on.checked ? 'บันทึกในบัญชีแล้ว ✓ · แชร์อยู่' : 'บันทึกในบัญชีแล้ว ✓', 'ok');
      if (on.checked) copyText(url, input);
    } catch (err) {
      on.checked = !on.checked;
      toast(err.message);
    } finally {
      on.disabled = false;
    }
  });
  drawNote();
  openDialog('แชร์โน้ตบุ๊ก', [
    el('label', { class: 'check-row', for: 'shareOn' }, on, ' ทุกคนที่มีลิงก์เปิดดูได้'),
    note, row,
  ], [el('button', { value: 'close' }, 'เสร็จ')]);
}

document.addEventListener('keydown', (e) => {
  const mod = e.ctrlKey || e.metaKey;
  if (mod && !e.shiftKey && e.key.toLowerCase() === 's') { e.preventDefault(); cloudSaveNow(); }
  if (mod && !e.shiftKey && e.key.toLowerCase() === 'o' && signedIn()) { e.preventDefault(); openList(); }
});
window.addEventListener('beforeunload', (e) => {
  if (state.mode === 'cloud' && (cloud.dirty || cloud.saving)) { cloudSave(); e.preventDefault(); e.returnValue = ''; }
});
window.addEventListener('popstate', () => location.reload());

init();
