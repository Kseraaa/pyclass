'use strict';

/* Talks to the Apps Script backend, or runs js/core.js in the browser when no API_URL is set (demo mode). */

const API = (() => {
  const cfg = window.APP_CONFIG || {};
  const DEMO = !cfg.API_URL;
  const SESSION_KEY = 'pyclass-session';
  const DEMO_DB_KEY = 'pyclass-demo-db';
  let demo = null;

  // Same interface as the Sheets adapter in apps-script/adapter.js
  function localDb() {
    let data = {};
    try {
      data = JSON.parse(localStorage.getItem(DEMO_DB_KEY)) || {};
    } catch {}
    const save = () => {
      try { localStorage.setItem(DEMO_DB_KEY, JSON.stringify(data)); } catch {}
    };
    return {
      all: (name) => (data[name] || []).map((r, i) => Object.assign({ _row: i }, r)),
      append(name, obj) {
        const row = Object.assign({}, obj);
        delete row._row;
        (data[name] = data[name] || []).push(row);
        save();
      },
      update(name, row, patch) {
        Object.assign(data[name][row], patch);
        save();
      },
    };
  }

  const b64 = (s) => btoa(String.fromCharCode(...new TextEncoder().encode(s)));
  const unb64 = (s) => new TextDecoder().decode(Uint8Array.from(atob(s), (c) => c.charCodeAt(0)));

  // A pretend Google Classroom so the class features can be tried without Google.
  const DEMO_CLASSROOM = {
    courses: () => [
      { id: '700001', name: 'วิทยาการคำนวณ', section: 'ม.4/1' },
      { id: '700002', name: 'วิทยาการคำนวณ', section: 'ม.4/2' },
      { id: '700003', name: 'ชุมนุมคอมพิวเตอร์', section: '' },
    ],
    students: (id) => ({
      700001: [
        { email: 'student1@demo.local', name: 'นักเรียนทดลอง' },
        { email: 'somchai@demo.local', name: 'สมชาย ใจดี' },
        { email: 'suda@demo.local', name: 'สุดา รักเรียน' },
      ],
      700002: [
        { email: 'manee@demo.local', name: 'มานี มีนา' },
        { email: 'piti@demo.local', name: 'ปิติ ชูใจ' },
      ],
      700003: [{ email: 'student1@demo.local', name: 'นักเรียนทดลอง' }],
    })[id] || [],
  };

  function demoCore() {
    if (!demo) {
      const db = localDb();
      PyClassCore.seed(db, { TEACHERS: 'teacher@demo.local' });
      // Demo data saved before the Adventure Function game existed: add it and lock the other exercises, like the live site.
      if (!db.all('Tasks').some((t) => t.game === 'adventure')) {
        db.all('Tasks').forEach((t) => { if (t.type === 'exercise') db.update('Tasks', t._row, { status: 'locked' }); });
        db.append('Tasks', { id: 'ADV', type: 'exercise', game: 'adventure', title: 'Adventure Function', description: 'เกมผจญภัย 6 ด่าน (และด่านลับ) ฝึกเขียนฟังก์ชัน ต้องผ่านทีละด่าน ระบบบันทึกความคืบหน้าไว้ กลับมาเล่นต่อได้', status: 'open', order: 0 });
      }
      demo = PyClassCore.create({
        db,
        demo: true,
        now: () => Date.now(),
        uuid: () => crypto.randomUUID(),
        signToken: (p) => b64(JSON.stringify(p)),
        verifyToken: (t) => {
          try { return JSON.parse(unb64(t)); } catch { return null; }
        },
        verifyGoogle: () => null,
        sheetUrl: '',
        classroom: DEMO_CLASSROOM,
      });
    }
    return demo;
  }

  function session() {
    try {
      return JSON.parse(localStorage.getItem(SESSION_KEY));
    } catch {
      return null;
    }
  }
  function setSession(s) {
    try { localStorage.setItem(SESSION_KEY, JSON.stringify(s)); } catch {}
  }
  function clearSession() {
    try { localStorage.removeItem(SESSION_KEY); } catch {}
  }

  const RETRIES = [1500, 4000, 8000]; // ms before each retry (about 14 s in all)

  async function call(action, params = {}) {
    const req = Object.assign({ action, token: session()?.token }, params);
    let res;
    if (DEMO) {
      await new Promise((r) => setTimeout(r, 120)); // feel like a network call
      res = demoCore().handle(JSON.parse(JSON.stringify(req)));
      res = JSON.parse(JSON.stringify(res));
    } else {
      // Apps Script answers with an HTML error page when too many requests arrive at once, and with
      // code 'busy' when a write could not get the lock: wait a little (with jitter) and try again.
      for (let attempt = 0; ; attempt++) {
        try {
          const r = await fetch(cfg.API_URL, {
            method: 'POST',
            headers: { 'Content-Type': 'text/plain;charset=utf-8' }, // keeps it a "simple" request: Apps Script can't answer preflights
            body: JSON.stringify(req),
          });
          res = await r.json();
        } catch {
          res = { ok: false, error: 'ติดต่อเซิร์ฟเวอร์ไม่ได้ — ตรวจอินเทอร์เน็ตแล้วลองใหม่', code: 'network' };
        }
        if (res.ok || (res.code !== 'network' && res.code !== 'busy') || attempt >= RETRIES.length) break;
        await new Promise((ok) => setTimeout(ok, RETRIES[attempt] * (0.6 + Math.random() * 0.8)));
      }
    }
    if (!res.ok) {
      if (res.code === 'auth') clearSession();
      const e = new Error(res.error);
      e.code = res.code;
      throw e;
    }
    return res.data;
  }

  return {
    DEMO,
    call,
    session,
    setSession,
    clearSession,
    resetDemo() {
      try { localStorage.removeItem(DEMO_DB_KEY); } catch {}
      demo = null;
    },
  };
})();
