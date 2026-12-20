'use strict';

/* =====================================================================
   EditorKit — shared by the platform (index.html) and the notebook.
   - In-site clipboard: Ctrl+C / Ctrl+V work for text copied inside PyClass;
     text copied anywhere else cannot be pasted.
   - VS Code–style keys, auto-closing brackets, active line, Alt+Click cursors.
   - Indent guides, with the guide of the block under the cursor highlighted.
   - SHORTCUTS: the one list the keymap and the Shortcuts page are built from.
   Needs CodeMirror 5 + addons: comment, closebrackets, active-line,
   searchcursor and keymap/sublime (for its commands only).
   ===================================================================== */

(function (global) {
  const CLIP_KEY = 'pyclass-clip';
  const CLIP_ITEMS = 8;
  const CLIP_MAX = 20000;
  const MAX_TYPED_CHUNK = 40; // a single "typed" insert longer than this is treated as a paste
  const BLOCK_MSG = 'วางได้เฉพาะข้อความที่คัดลอกจากในเว็บนี้ — กรุณาพิมพ์เอง ';
  const isMac = /Mac|iPhone|iPad/.test(navigator.platform || navigator.userAgent);

  /* ------------------------------------------------------- clipboard */

  const norm = (s) => String(s || '').replace(/\r\n?/g, '\n').replace(/[ \t]+$/gm, '').replace(/\n+$/, '');

  function clips() {
    try {
      const v = JSON.parse(localStorage.getItem(CLIP_KEY));
      return Array.isArray(v) ? v : [];
    } catch {
      return [];
    }
  }
  function remember(text) {
    const t = norm(text);
    if (!t.trim() || t.length > CLIP_MAX) return;
    const list = clips().filter((x) => x !== t);
    list.unshift(t);
    try {
      localStorage.setItem(CLIP_KEY, JSON.stringify(list.slice(0, CLIP_ITEMS)));
    } catch { /* storage full: in-site paste just won't work for this item */ }
  }
  const isInternal = (text) => {
    const t = norm(text);
    return !!t.trim() && clips().includes(t);
  };

  function notify() {
    if (typeof global.toast === 'function') global.toast(BLOCK_MSG);
  }
  function block(e) {
    e.preventDefault();
    e.stopImmediatePropagation();
    notify();
  }

  // Text selected in a normal input/textarea or on the page.
  function selectedText() {
    const a = document.activeElement;
    if (a && (a.tagName === 'TEXTAREA' || a.tagName === 'INPUT') &&
        typeof a.selectionStart === 'number' && a.selectionEnd > a.selectionStart) {
      return a.value.slice(a.selectionStart, a.selectionEnd);
    }
    return String(global.getSelection ? global.getSelection() : '');
  }

  let pasteOkUntil = 0; // set when a paste event carried in-site text
  const pasteOk = () => Date.now() <= pasteOkUntil;

  document.addEventListener('copy', () => remember(selectedText()), true);
  document.addEventListener('cut', () => remember(selectedText()), true);
  // The teacher's lesson editor is marked data-allow-paste and skips these rules.
  const allowed = (e) => !!(e.target && e.target.closest && e.target.closest('[data-allow-paste]'));
  document.addEventListener('paste', (e) => {
    if (allowed(e)) return;
    const text = e.clipboardData ? e.clipboardData.getData('text/plain') : '';
    if (isInternal(text)) {
      pasteOkUntil = Date.now() + 1500;
      return;
    }
    block(e);
  }, true);
  document.addEventListener('drop', (e) => { if (!allowed(e)) block(e); }, true);
  document.addEventListener('dragover', (e) => e.preventDefault(), true);
  document.addEventListener('beforeinput', (e) => {
    if (allowed(e)) return;
    if (/^insertFrom(Drop|Yank)/.test(e.inputType)) block(e);
    else if (/^insertFromPaste/.test(e.inputType) && !pasteOk()) block(e);
  }, true);

  // What CodeMirror puts on the clipboard: the selections, or whole lines when nothing is selected.
  function cmCopied(cm) {
    if (cm.somethingSelected()) return cm.getSelections().join('\n');
    const seen = new Set();
    return cm.listSelections()
      .map((r) => r.head.line)
      .filter((l) => !seen.has(l) && seen.add(l))
      .map((l) => cm.getLine(l))
      .join('\n');
  }

  function guard(cm) {
    cm.on('copy', () => remember(cmCopied(cm)));
    cm.on('cut', () => remember(cmCopied(cm)));
    cm.on('beforeChange', (_cm, ch) => {
      const inserted = ch.text.join('\n');
      if (ch.origin === 'drop') {
        ch.cancel();
        notify();
      } else if (ch.origin === 'paste') {
        if (!pasteOk() && !isInternal(inserted)) {
          ch.cancel();
          notify();
        }
      } else if (ch.origin === '+input' && inserted.length > MAX_TYPED_CHUNK && !pasteOk()) {
        ch.cancel();
        notify();
      }
    });
  }

  /* ------------------------------------------------------------ keys */

  // Copy the current line(s) above and keep the cursor on the new (upper) copy.
  function copyLinesUp(cm) {
    cm.operation(() => {
      const r = cm.listSelections()[0];
      const from = Math.min(r.anchor.line, r.head.line);
      const to = Math.max(r.anchor.line, r.head.line);
      const text = cm.getRange({ line: from, ch: 0 }, { line: to, ch: cm.getLine(to).length });
      cm.replaceRange(text + '\n', { line: from, ch: 0 });
      cm.setSelection(
        { line: r.anchor.line, ch: r.anchor.ch },
        { line: r.head.line, ch: r.head.ch });
    });
  }

  const C = isMac ? 'Cmd' : 'Ctrl';
  // Backspace in the indentation removes one whole indent level (like VS Code),
  // e.g. 8 spaces -> 4 spaces. Anywhere else it deletes one character as usual.
  function smartBackspace(cm) {
    const unit = cm.getOption('indentUnit') || 4;
    const sels = cm.listSelections();
    const ok = sels.every((r) => {
      if (r.anchor.line !== r.head.line || r.anchor.ch !== r.head.ch) return false;
      const ch = r.head.ch;
      return ch > 0 && /^ +$/.test(cm.getLine(r.head.line).slice(0, ch));
    });
    if (!ok) return CodeMirror.Pass;
    cm.operation(() => {
      for (let i = sels.length - 1; i >= 0; i--) {
        const { line, ch } = sels[i].head;
        const to = ch % unit === 0 ? ch - unit : ch - (ch % unit);
        cm.replaceRange('', { line, ch: Math.max(0, to) }, { line, ch }, '+delete');
      }
    });
  }

  function keys(extra = {}) {
    const k = {
      Backspace: smartBackspace,
      Tab: (cm) => (cm.somethingSelected() ? cm.indentSelection('add') : cm.execCommand('insertSoftTab')),
      'Shift-Tab': 'indentLess',
      [`${C}-/`]: 'toggleCommentIndented',
      'Alt-Up': 'swapLineUp',
      'Alt-Down': 'swapLineDown',
      'Shift-Alt-Up': copyLinesUp,
      'Shift-Alt-Down': 'duplicateLine',
      [`${C}-Shift-K`]: 'deleteLine',
      [`${C}-D`]: 'selectNextOccurrence',
      [`${C}-Shift-L`]: 'findAllUnder',
      [`${C}-L`]: 'selectLine',
      [isMac ? 'Cmd-Alt-Up' : 'Ctrl-Alt-Up']: 'addCursorToPrevLine',
      [isMac ? 'Cmd-Alt-Down' : 'Ctrl-Alt-Down']: 'addCursorToNextLine',
      [`${C}-]`]: 'indentMore',
      [`${C}-[`]: 'indentLess',
      [`${C}-Shift-Enter`]: 'insertLineBefore',
      Esc: 'singleSelection',
    };
    // normalizeKeyMap turns e.g. "Ctrl-Shift-K" into the "Shift-Ctrl-K" form CodeMirror looks up.
    return CodeMirror.normalizeKeyMap(Object.assign(k, extra));
  }

  // Extra CodeMirror options for a VS Code feel.
  function options(base) {
    return Object.assign({
      autoCloseBrackets: true,
      styleActiveLine: { nonEmpty: false },
      // Alt+Click adds a cursor; Shift+Alt+drag selects a column.
      configureMouse: (_cm, repeat, e) => ({
        addNew: e.altKey && !e.shiftKey,
        unit: e.altKey && e.shiftKey ? 'rectangle' : repeat === 'double' ? 'word' : repeat === 'triple' ? 'line' : 'char',
      }),
    }, base);
  }

  /* --------------------------------------------------- indent guides */

  const UNIT = 4;
  const MAX_LEVEL = 12;

  // Marks each 4-space step of leading indentation as "indent-guide ig-N".
  // (CodeMirror overlays must be stateless, so the level comes from the column.)
  const guideOverlay = {
    name: 'indent-guides',
    token(stream) {
      const lead = stream.string.match(/^ */)[0].length;
      const pos = stream.pos;
      if (pos < lead && pos % UNIT === 0 && pos + UNIT <= lead && pos / UNIT < MAX_LEVEL) {
        stream.pos += UNIT;
        return `indent-guide ig-${pos / UNIT + 1}`;
      }
      if (pos < lead) stream.pos = lead;
      else stream.skipToEnd();
      return null;
    },
  };

  let styleAdded = false;
  function addGuideStyle() {
    if (styleAdded) return;
    styleAdded = true;
    const rules = [
      '.cm-indent-guide{box-shadow:inset 1px 0 0 var(--ig-color,rgba(0,0,0,.12))}',
    ];
    for (let n = 1; n <= MAX_LEVEL; n++) {
      rules.push(`.ig-active-${n} .cm-ig-${n}{box-shadow:inset 1px 0 0 var(--ig-active,rgba(0,0,0,.55))}`);
    }
    document.head.append(Object.assign(document.createElement('style'), { textContent: rules.join('\n') }));
  }

  const indentOf = (cm, line) => {
    const t = cm.getLine(line);
    return /\S/.test(t) ? t.match(/^ */)[0].length : null;
  };
  function nextCode(cm, from, step) {
    for (let l = from; l >= cm.firstLine() && l <= cm.lastLine(); l += step) {
      if (indentOf(cm, l) != null) return l;
    }
    return null;
  }

  /* The block VS Code would highlight: the body of the header line under the
     cursor (a line ending in ':'), else the innermost block containing it. */
  function activeBlock(cm) {
    const cur = cm.getCursor().line;
    let head = null;
    const ind = indentOf(cm, cur);
    if (ind != null && /:\s*(#.*)?$/.test(cm.getLine(cur))) {
      const n = nextCode(cm, cur + 1, 1);
      if (n != null && indentOf(cm, n) > ind) head = cur;
    }
    if (head == null) {
      let ci = ind;
      if (ci == null) {
        const n = nextCode(cm, cur + 1, 1);
        const p = nextCode(cm, cur - 1, -1);
        ci = Math.max(n != null ? indentOf(cm, n) : 0, p != null ? indentOf(cm, p) : 0);
      }
      if (!ci) return null;
      for (let l = cur - 1; l >= cm.firstLine(); l--) {
        const i = indentOf(cm, l);
        if (i != null && i < ci) {
          head = l;
          break;
        }
      }
    }
    if (head == null) return null;
    const headIndent = indentOf(cm, head);
    let end = head;
    for (let l = head + 1; l <= cm.lastLine(); l++) {
      const i = indentOf(cm, l);
      if (i == null) continue;
      if (i <= headIndent) break;
      end = l;
    }
    if (end === head) return null;
    return { from: head + 1, to: end, level: Math.floor(headIndent / UNIT) + 1 };
  }

  function guides(cm) {
    addGuideStyle();
    cm.addOverlay(guideOverlay);
    let marked = [];
    const update = () => {
      const b = cm.hasFocus() ? activeBlock(cm) : null;
      cm.operation(() => {
        for (const [h, cls] of marked) cm.removeLineClass(h, 'wrap', cls);
        marked = [];
        if (!b || b.level > MAX_LEVEL) return;
        const cls = `ig-active-${b.level}`;
        for (let l = b.from; l <= b.to; l++) marked.push([cm.addLineClass(l, 'wrap', cls), cls]);
      });
    };
    cm.on('cursorActivity', update);
    cm.on('focus', update);
    cm.on('blur', update);
  }

  /* ---------------------------------------------------- shortcut list */

  const K = (win, mac) => ({ win, mac: mac || win.replace(/Ctrl/g, 'Cmd').replace(/Alt/g, 'Option') });
  const SHORTCUTS = [
    {
      group: 'รันโค้ด',
      items: [
        [K('Shift+Enter'), 'Run (ในโน้ตบุ๊ก: รันแล้วไปเซลล์ถัดไป)'],
        [K('Ctrl+Enter'), 'Run (ในโน้ตบุ๊ก: รันเซลล์นี้)'],
      ],
    },
    {
      group: 'แก้ไขโค้ด',
      items: [
        [K('Ctrl+/'), 'Comment / Uncomment บรรทัดที่เลือก'],
        [K('Tab', 'Tab'), 'เพิ่ม indent (ย่อหน้า)'],
        [K('Shift+Tab', 'Shift+Tab'), 'ลด indent'],
        [K('Backspace', 'Delete'), 'ในช่องย่อหน้า: ลบทีละ 1 indent (4 ช่อง) เหมือนลบ Tab'],
        [K('Ctrl+]'), 'เพิ่ม indent ทั้งบรรทัด'],
        [K('Ctrl+['), 'ลด indent ทั้งบรรทัด'],
        [K('Ctrl+Z'), 'Undo (ย้อนกลับ)'],
        [K('Ctrl+Y', 'Cmd+Shift+Z'), 'Redo (ทำซ้ำ)'],
        [K('( [ { " \''), 'พิมพ์วงเล็บ/เครื่องหมายคำพูด แล้วตัวปิดจะใส่ให้อัตโนมัติ'],
      ],
    },
    {
      group: 'จัดการบรรทัด',
      items: [
        [K('Alt+↑ / Alt+↓'), 'ย้ายบรรทัดขึ้น / ลง'],
        [K('Shift+Alt+↑ / ↓'), 'คัดลอกบรรทัดขึ้น / ลง'],
        [K('Ctrl+Shift+K'), 'ลบบรรทัด'],
        [K('Ctrl+Shift+Enter'), 'แทรกบรรทัดว่างด้านบน'],
      ],
    },
    {
      group: 'เลือกข้อความ & หลายเคอร์เซอร์',
      items: [
        [K('Ctrl+D'), 'เลือกคำเดียวกันตัวถัดไป (กดซ้ำเพื่อเลือกเพิ่ม)'],
        [K('Ctrl+Shift+L'), 'เลือกคำเดียวกันทั้งหมด'],
        [K('Ctrl+L'), 'เลือกทั้งบรรทัด'],
        [K('Ctrl+A'), 'เลือกทั้งหมด'],
        [K('Alt+คลิก'), 'เพิ่มเคอร์เซอร์ตรงที่คลิก'],
        [K('Ctrl+Alt+↑ / ↓', 'Cmd+Option+↑ / ↓'), 'เพิ่มเคอร์เซอร์บรรทัดบน / ล่าง'],
        [K('Shift+Alt+ลาก'), 'เลือกเป็นคอลัมน์'],
        [K('Esc', 'Esc'), 'กลับเป็นเคอร์เซอร์เดียว'],
      ],
    },
    {
      group: 'คัดลอก & วาง',
      items: [
        [K('Ctrl+C / Ctrl+X'), 'คัดลอก / ตัด (ถ้าไม่ได้เลือกอะไร จะคัดลอกทั้งบรรทัด)'],
        [K('Ctrl+V'), 'วาง — ได้เฉพาะข้อความที่คัดลอกจากในเว็บ PyClass เท่านั้น'],
      ],
    },
  ];

  function setup(cm, { guides: withGuides = true } = {}) {
    guard(cm);
    if (withGuides) guides(cm);
    return cm;
  }

  global.EditorKit = { keys, options, setup, guard, SHORTCUTS, isMac, remember, isInternal, MAX_TYPED_CHUNK };
})(window);
