'use strict';

/* Shared UI helpers: toast, element builder, and CodeMirror code editors (see editor-kit.js for paste rules and keys). */


function el(tag, attrs = {}, ...children) {
  const node = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs)) {
    if (v == null || v === false) continue;
    if (k === 'class') node.className = v;
    else if (k === 'html') node.innerHTML = v;
    else if (k.startsWith('on')) node.addEventListener(k.slice(2), v);
    else node.setAttribute(k, v === true ? '' : v);
  }
  for (const c of children.flat()) if (c != null && c !== false) node.append(c);
  return node;
}

let toastTimer = null;
function toast(msg) {
  let t = document.getElementById('toast');
  if (!t) {
    t = el('div', { id: 'toast', class: 'toast', role: 'status', 'aria-live': 'polite' });
    document.body.append(t);
  }
  t.textContent = msg;
  t.classList.add('show');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => t.classList.remove('show'), 2800);
}

function renderMarkdown(src) {
  return DOMPurify.sanitize(marked.parse(String(src || '')));
}

/* -------------------------------------------------------------- editors */

function makeEditor(parent, value, { readOnly = false, onRun = null, onChange = null } = {}) {
  const runKeys = onRun ? { 'Shift-Enter': onRun, 'Ctrl-Enter': onRun, 'Cmd-Enter': onRun } : {};
  const cm = CodeMirror(parent, EditorKit.options({
    value: value || '',
    mode: 'python',
    lineNumbers: true,
    indentUnit: 4,
    tabSize: 4,
    indentWithTabs: false,
    matchBrackets: true,
    viewportMargin: Infinity,
    dragDrop: false,
    readOnly,
    extraKeys: EditorKit.keys(runKeys),
  }));
  EditorKit.setup(cm);
  if (onChange) cm.on('change', () => onChange(cm.getValue()));
  return cm;
}

/* Output area for running code: streams text, shows images, and asks for input(). */
function makeConsole(parent, { panel = false } = {}) {
  const box = el('div', { class: 'console' });
  // panel: an always-visible "Output" box (empty until the code runs)
  parent.append(panel ? el('div', { class: 'output-panel' }, el('div', { class: 'output-head' }, 'Output'), box) : box);
  let last = null;
  let lastKind = null;
  let chars = 0;

  function text(kind, value) {
    chars += value.length;
    if (chars > 100000) return;
    if (last && lastKind === kind) {
      last.append(value);
    } else {
      last = el('pre', { class: kind }, value);
      lastKind = kind;
      box.append(last);
    }
  }

  return {
    el: box,
    clear() {
      box.replaceChildren();
      last = null;
      lastKind = null;
      chars = 0;
    },
    text,
    image(b64) {
      box.append(el('img', { src: 'data:image/png;base64,' + b64, alt: 'กราฟ' }));
      last = null;
    },
    // Shows an input box; calls answer(text) when the student presses Enter.
    input(prompt, answer) {
      const field = el('input', { type: 'text', class: 'stdin', autocomplete: 'off', spellcheck: 'false', 'aria-label': 'ป้อนข้อมูล' });
      const row = el('div', { class: 'stdin-row' }, el('span', { class: 'stdin-prompt' }, prompt), field, el('span', { class: 'stdin-hint' }, 'กด Enter'));
      box.append(row);
      last = null;
      field.addEventListener('keydown', (e) => {
        if (e.key !== 'Enter' || e.isComposing) return;
        e.preventDefault();
        row.remove();
        text('out', prompt + field.value + '\n');
        answer(field.value);
      });
      field.focus();
    },
  };
}

/* Runs code in the shared runtime and shows it in a console. Returns the run result. */
async function runInConsole(code, con) {
  con.clear();
  const panel = con.el.closest('.output-panel');
  if (panel) panel.classList.add('running');
  let res;
  try {
    res = await Py.run(code, {
      onOut: (kind, t) => con.text(kind, t),
      onInput: (prompt) => con.input(prompt, (v) => Py.answer(v)),
    });
  } finally {
    if (panel) panel.classList.remove('running');
  }
  if (res.error) con.text('err', res.error + '\n');
  for (const b of res.images || []) con.image(b);
  if (res.result != null) con.text('res', res.result + '\n');
  return res;
}
