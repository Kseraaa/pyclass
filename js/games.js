'use strict';

/* Mystery machine game (#/games/machine): a hidden function turns what you put in into what comes out.
   Students try inputs, work out the rule, prove it by predicting 3 outputs, then see the rule as Python.
   No scores are sent anywhere; progress stays in this browser. Uses el/show/store/toast/tryIt/ensurePy from the site. */

const MachineGame = (function () {
  const KEY = 'pyclass-game-machine';

  // f: the rule; args: input names; code: the same rule in Python; tests: inputs used to check the guess
  const LEVELS = [
    { name: 'เครื่องแรก', args: ['n'], f: (n) => n + 3, code: 'return n + 3', tests: [[10], [0], [-4], [97]] },
    { name: 'เครื่องเท่าตัว', args: ['n'], f: (n) => n * 2, code: 'return n * 2', tests: [[7], [0], [-3], [50]] },
    { name: 'สองขั้น', args: ['n'], f: (n) => n * 2 + 1, code: 'return n * 2 + 1', tests: [[4], [0], [10], [-2]] },
    { name: 'โตเร็ว', args: ['n'], f: (n) => n * n, code: 'return n * n', tests: [[6], [-3], [0], [11]] },
    { name: 'แบ่งครึ่ง', args: ['n'], f: (n) => Math.floor(n / 2), code: 'return n // 2', tests: [[9], [20], [1], [15]],
      hint: 'ลองใส่ทั้งเลขคู่และเลขคี่' },
    { name: 'สองช่อง', args: ['a', 'b'], f: (a, b) => a + b, code: 'return a + b', tests: [[3, 9], [10, -4], [0, 0], [25, 25]] },
    { name: 'คัดตัวใหญ่', args: ['a', 'b'], f: (a, b) => Math.max(a, b),
      code: 'if a > b:\n        return a\n    return b', tests: [[3, 9], [12, 5], [-1, -6], [7, 7]],
      hint: 'ลองสลับตัวเลขสองช่อง แล้วดูว่าผลเปลี่ยนไหม' },
    { name: 'คู่หรือคี่', args: ['n'], f: (n) => (n % 2 === 0 ? 'คู่' : 'คี่'),
      code: 'if n % 2 == 0:\n        return "คู่"\n    return "คี่"', tests: [[8], [13], [0], [101]] },
    { name: 'หลักสุดท้าย', args: ['n'], f: (n) => ((n % 10) + 10) % 10, code: 'return n % 10', tests: [[47], [130], [9], [2026]],
      hint: 'ลองใส่เลขหลายหลัก' },
    { name: 'เครื่องต่อกัน', args: ['n'], f: (n) => (n + 1) * 3, code: 'return (n + 1) * 3', tests: [[2], [0], [9], [-1]],
      hint: 'เครื่องนี้ทำ 2 อย่างต่อกัน' },
  ];

  const progress = () => store(KEY) || {};
  const saveStars = (i, stars) => {
    const p = progress();
    p[i] = Math.max(p[i] || 0, stars);
    store(KEY, p);
  };
  const starText = (n) => '★'.repeat(n) + '☆'.repeat(3 - n);
  const pyCode = (lv, i) => `def machine${i + 1}(${lv.args.join(', ')}):\n    ${lv.code}\n\n` +
    lv.tests.slice(0, 2).map((t) => `print(machine${i + 1}(${t.join(', ')}))`).join('\n');
  const same = (want, got) => String(want) === String(got).trim().replace(/^\+/, '');

  function page(seq, n) {
    if (n) return level(seq, Number(n) - 1);
    const p = progress();
    const total = LEVELS.reduce((s, _, i) => s + (p[i] || 0), 0);
    show(seq,
      el('div', { class: 'page-head' },
        el('h1', { class: 'page-title' }, 'เครื่องปริศนา'),
        el('p', { class: 'muted' }, 'แต่ละเครื่องคือฟังก์ชันที่ซ่อนกฎไว้ ใส่ค่าเข้าไปแล้วดูว่าได้อะไรออกมา หากฎให้เจอ แล้วพิสูจน์ด้วยการทายผล 3 ข้อ ยิ่งลองน้อยครั้งยิ่งได้ดาวมาก')),
      el('div', { class: 'machine-total' }, `ดาวที่ได้ ${total} / ${LEVELS.length * 3}`),
      el('div', { class: 'machine-grid' }, LEVELS.map((lv, i) => {
        return el('a', {
          class: 'machine-tile' + (p[i] ? ' done' : ''),
          href: `#/games/machine/${i + 1}`,
        },
        el('span', { class: 'machine-no' }, `#${i + 1}`),
        el('span', { class: 'machine-name' }, lv.name),
        el('span', { class: 'machine-stars' }, p[i] ? starText(p[i]) : `รับ ${lv.args.length} ค่า`));
      })),
      el('details', { class: 'help' }, el('summary', {}, 'วิธีเล่น'),
        el('ol', {},
          el('li', {}, 'พิมพ์ตัวเลขใส่เครื่อง แล้วกด "ใส่เข้าเครื่อง" ผลจะถูกจดไว้ในตาราง'),
          el('li', {}, 'ลองหลาย ๆ ค่าจนคิดว่ารู้กฎแล้ว กด "ทายกฎ"'),
          el('li', {}, 'เครื่องจะให้ตัวเลขมา 3 ตัว ทายว่าแต่ละตัวจะได้ผลอะไร ถูกครบ 3 ข้อจึงผ่าน'),
          el('li', {}, 'ผ่านแล้วจะเห็นกฎของเครื่องเป็นฟังก์ชัน Python ลองรันได้ทันที'),
          el('li', {}, 'ลองไม่เกิน 3 ครั้งได้ 3 ดาว ไม่เกิน 6 ครั้งได้ 2 ดาว ทายผิดหักดาวละ 1'))));
  }

  function level(seq, i) {
    const lv = LEVELS[i];
    if (!lv) return page(seq);
    ensurePy(); // the reveal shows the rule as runnable Python
    const tries = [];
    let wrong = 0;

    const fields = lv.args.map((a) => el('input', {
      type: 'number', step: '1', class: 'machine-in', 'aria-label': `ค่าที่ใส่ ${a}`, placeholder: lv.args.length > 1 ? a : 'ตัวเลข',
    }));
    const out = el('div', { class: 'machine-out', 'aria-live': 'polite' }, '?');
    const body = el('div', { class: 'machine-body' }, el('span', { class: 'machine-gear' }), el('span', { class: 'machine-gear small' }));
    const log = el('tbody');
    const table = el('table', { class: 'table machine-log' },
      el('thead', {}, el('tr', {}, el('th', {}, 'ครั้งที่'), el('th', {}, 'ใส่'), el('th', {}, 'ได้'))), log);
    const count = el('span', { class: 'muted small' }, 'ยังไม่ได้ลอง');
    const feed = el('button', { class: 'btn-brand', type: 'submit' }, 'ใส่เข้าเครื่อง');
    const guessBtn = el('button', { type: 'button', disabled: true, onclick: startGuess }, 'ทายกฎ');
    const panel = el('div');

    const form = el('form', {
      class: 'machine-form',
      onsubmit: (e) => {
        e.preventDefault();
        const vals = fields.map((f) => f.value.trim());
        if (vals.some((v) => !/^-?\d+$/.test(v))) return toast('ใส่จำนวนเต็มให้ครบทุกช่อง');
        const nums = vals.map(Number);
        if (nums.some((v) => Math.abs(v) > 100000)) return toast('ใส่ตัวเลขไม่เกิน 100000');
        const res = lv.f(...nums);
        tries.push(nums);
        body.classList.remove('working');
        void body.offsetWidth; // restart the animation
        body.classList.add('working');
        out.classList.remove('pop');
        out.textContent = '...';
        setTimeout(() => {
          out.textContent = String(res);
          out.classList.add('pop');
        }, 450);
        log.prepend(el('tr', {}, el('td', {}, String(tries.length)), el('td', {}, nums.join(', ')), el('td', {}, String(res))));
        count.textContent = `ลองไปแล้ว ${tries.length} ครั้ง`;
        guessBtn.disabled = false;
        fields[0].select();
      },
    },
    el('div', { class: 'machine' },
      el('div', { class: 'machine-slots' }, fields.map((f, k) => el('label', { class: 'machine-slot' },
        lv.args.length > 1 ? el('span', { class: 'muted small' }, lv.args[k]) : null, f))),
      el('span', { class: 'machine-arrow', 'aria-hidden': 'true' }, '→'),
      el('div', { class: 'machine-box' }, el('div', { class: 'machine-label' }, `เครื่อง #${i + 1}`), body),
      el('span', { class: 'machine-arrow', 'aria-hidden': 'true' }, '→'),
      out),
    el('div', { class: 'machine-actions' }, feed, guessBtn, count));

    // Prove the rule: predict outputs for 3 inputs (ones not tried yet when possible)
    function startGuess() {
      const tried = new Set(tries.map((t) => t.join(',')));
      const fresh = lv.tests.filter((t) => !tried.has(t.join(',')));
      const picks = (fresh.length >= 3 ? fresh : lv.tests).slice(0, 3);
      const answers = picks.map(() => el('input', { type: 'text', class: 'machine-in', autocomplete: 'off', 'aria-label': 'ผลที่ทาย' }));
      const msg = el('div');
      form.hidden = true;
      guessBtn.hidden = true;
      panel.replaceChildren(el('div', { class: 'card machine-guess' },
        el('h2', { class: 'card-title' }, 'พิสูจน์ว่ารู้กฎ'),
        el('p', { class: 'muted' }, lv.f(...picks[0]) === 'คู่' || lv.f(...picks[0]) === 'คี่'
          ? 'ทายว่าเครื่องจะให้ผลอะไร (พิมพ์ตามที่เครื่องแสดง)' : 'ทายว่าเครื่องจะให้ผลอะไร'),
        el('form', {
          onsubmit: (e) => {
            e.preventDefault();
            const ok = picks.map((t, k) => same(lv.f(...t), answers[k].value));
            answers.forEach((a, k) => a.classList.toggle('wrong', !ok[k]));
            if (ok.every(Boolean)) return win();
            wrong++;
            msg.replaceChildren(el('div', { class: 'alert' },
              `ถูก ${ok.filter(Boolean).length} จาก 3 ข้อ ช่องที่มีกรอบแดงยังไม่ถูก`,
              el('div', { class: 'machine-actions' },
                el('button', { type: 'button', class: 'small', onclick: back }, 'กลับไปลองเครื่องต่อ'),
                wrong >= 2 ? el('button', { type: 'button', class: 'small ghost', onclick: () => reveal(0) }, 'ยอมแพ้ ดูกฎ') : null)));
          },
        },
        el('div', { class: 'machine-predict' }, picks.map((t, k) => el('label', {},
          el('span', { class: 'machine-q' }, `${t.join(', ')} →`), answers[k]))),
        el('div', { class: 'machine-actions' },
          el('button', { class: 'btn-brand', type: 'submit' }, 'ตรวจคำตอบ'),
          el('button', { type: 'button', class: 'ghost', onclick: back }, 'ยังไม่แน่ใจ กลับไปลองต่อ'))),
        msg));
      answers[0].focus();
    }

    function back() {
      panel.replaceChildren();
      form.hidden = false;
      guessBtn.hidden = false;
      fields[0].focus();
    }

    function win() {
      const base = tries.length <= 3 ? 3 : tries.length <= 6 ? 2 : 1;
      reveal(Math.max(1, base - wrong));
    }

    function reveal(stars) {
      if (stars) saveStars(i, stars);
      const next = i + 1 < LEVELS.length ? i + 2 : null;
      panel.replaceChildren(el('div', { class: 'card machine-win' },
        el('h2', { class: 'card-title' }, stars ? `ผ่านแล้ว ${starText(stars)}` : 'กฎของเครื่องนี้'),
        stars ? el('p', { class: 'muted' }, `ลอง ${tries.length} ครั้ง${wrong ? ` · ทายผิด ${wrong} ครั้ง` : ''}`) : null,
        el('p', {}, 'เครื่องนี้คือฟังก์ชัน Python แบบนี้ ลองแก้แล้วกด Run ดูได้'),
        tryIt(pyCode(lv, i)),
        el('div', { class: 'machine-actions' },
          next ? el('a', { class: 'btn btn-brand', href: `#/games/machine/${next}` }, `เครื่องถัดไป #${next}`) : null,
          el('button', { type: 'button', onclick: () => route() }, 'เล่นเครื่องนี้ใหม่'),
          el('a', { class: 'btn ghost', href: '#/games/machine' }, 'เลือกเครื่อง'))));
    }

    show(seq,
      el('a', { class: 'back', href: '#/games/machine' }, '← เลือกเครื่อง'),
      el('div', { class: 'page-head' },
        el('h1', { class: 'page-title' }, `เครื่อง #${i + 1}: ${lv.name}`),
        el('p', { class: 'muted' }, lv.args.length > 1
          ? 'เครื่องนี้รับตัวเลข 2 ตัว ใส่ทั้งสองช่องแล้วดูผล'
          : 'ใส่ตัวเลขแล้วดูว่าเครื่องให้อะไรออกมา'),
        lv.hint ? el('p', { class: 'muted small' }, `คำใบ้: ${lv.hint}`) : null),
      el('div', { class: 'card' }, form, panel),
      el('div', { class: 'card' }, el('h2', { class: 'card-title' }, 'บันทึกการทดลอง'), table));
    fields[0].focus();
  }

  return { page, LEVELS };
})();
