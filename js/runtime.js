'use strict';

/* Python runtime client for the learning platform: one worker (worker.js), calls run one at a time.
   input() and gentle Stop need SharedArrayBuffer, which needs the COOP/COEP headers in netlify.toml. */

const Py = (() => {
  const INPUT_BYTES = 65536;
  const TEST_TIMEOUT_MS = 5000;
  const CAN_SHARE = self.crossOriginIsolated && typeof SharedArrayBuffer === 'function';

  let worker = null;
  let interruptArr = null;
  let inputBuf = null;
  let ready = null;
  let pending = null;     // { resolve, hooks } for the call running in the worker
  let waitingInput = false;
  let chain = Promise.resolve();
  const statusFns = new Set();

  function status(text, kind) {
    for (const f of statusFns) f(text, kind);
  }

  function start() {
    worker?.terminate();
    if (CAN_SHARE) {
      interruptArr = new Uint8Array(new SharedArrayBuffer(1));
      inputBuf = new SharedArrayBuffer(8 + INPUT_BYTES);
    }
    status('กำลังโหลด Python…', 'busy');
    worker = new Worker('worker.js');
    ready = new Promise((resolve, reject) => {
      worker.onmessage = (e) => {
        const m = e.data;
        if (m.type === 'ready') {
          status('Python พร้อม', 'ok');
          resolve();
        } else if (m.type === 'loaderror') {
          status('โหลด Python ไม่สำเร็จ — ตรวจอินเทอร์เน็ตแล้วรีเฟรช', 'err');
          reject(new Error(m.error));
        } else if (m.type === 'out') {
          pending?.hooks.onOut?.(m.kind, m.text);
        } else if (m.type === 'status') {
          status(m.text.replace(/^Loading/, 'กำลังโหลด'), 'busy');
        } else if (m.type === 'input') {
          waitingInput = true;
          if (pending?.hooks.onInput) pending.hooks.onInput(m.prompt);
          else answer(null);
        } else if (m.type === 'done') {
          const p = pending;
          pending = null;
          waitingInput = false;
          if (p) status('Python พร้อม', 'ok');
          p?.resolve(m);
        }
      };
      worker.onerror = (e) => {
        status('โหลด Python ไม่สำเร็จ — ตรวจอินเทอร์เน็ตแล้วรีเฟรช', 'err');
        reject(new Error(e.message || 'worker error'));
      };
    });
    ready.catch(() => {});
    worker.postMessage({ type: 'init', interruptBuffer: interruptArr?.buffer ?? null, inputBuffer: inputBuf });
  }

  function exec(msg, hooks = {}) {
    const p = chain.then(async () => {
      await ready;
      if (interruptArr) interruptArr[0] = 0;
      return new Promise((resolve) => {
        pending = { resolve, hooks };
        status('กำลังรัน…', 'busy');
        hooks.onStart?.();
        worker.postMessage(msg);
      });
    });
    chain = p.catch(() => {});
    return p;
  }

  /* Sends the answer to a waiting input(); null cancels it (KeyboardInterrupt in Python). */
  function answer(text) {
    if (!waitingInput || !inputBuf) return;
    waitingInput = false;
    const ctl = new Int32Array(inputBuf, 0, 2);
    const bytes = text == null ? new Uint8Array() : new TextEncoder().encode(text).slice(0, INPUT_BYTES);
    new Uint8Array(inputBuf, 8, bytes.length).set(bytes);
    ctl[1] = bytes.length;
    Atomics.store(ctl, 0, text == null ? 2 : 1);
    Atomics.notify(ctl, 0);
  }

  // Throws away the Python process and starts a new one.
  function hardRestart(reason) {
    const p = pending;
    pending = null;
    waitingInput = false;
    start();
    p?.resolve({ error: reason, out: '', err: reason });
  }

  function stop() {
    const p = pending;
    if (!p) return;
    if (!interruptArr) {
      hardRestart('KeyboardInterrupt — หยุดแล้ว');
      return;
    }
    if (waitingInput) answer(null);
    else interruptArr[0] = 2; // SIGINT → KeyboardInterrupt inside Python
    setTimeout(() => {
      if (pending === p) hardRestart('หยุดไม่ได้ — เริ่ม Python ใหม่แล้ว');
    }, 3000);
  }

  /* Runs code in a fresh namespace. hooks: { onOut(kind, text), onInput(prompt) }. */
  function run(code, hooks) {
    return exec({ type: 'run', code, fname: '<cell>', fresh: true }, hooks);
  }

  /* Runs code once per test input (each line = one input()). Returns [{ out, err }]. */
  // cancel() stops the test that is running and skips the rest; runTests then throws code 'cancelled'.
  let cancelled = false;
  async function runTests(code, inputs) {
    cancelled = false;
    await exec({ type: 'load', code });
    const results = [];
    for (const input of inputs) {
      if (cancelled) break;
      let timedOut = false;
      let timer = null;
      const onStart = () => {
        timer = setTimeout(() => {
          timedOut = true;
          stop();
        }, TEST_TIMEOUT_MS);
      };
      const r = await exec({ type: 'test', code, input: input ?? '' }, { onStart });
      clearTimeout(timer);
      results.push({
        out: r.out || '',
        err: timedOut ? `หมดเวลา (เกิน ${TEST_TIMEOUT_MS / 1000} วินาที) — อาจวนลูปไม่รู้จบ` : r.err || null,
      });
    }
    if (cancelled) {
      const e = new Error('หยุดตรวจแล้ว — ยังไม่ได้ส่งคำตอบ');
      e.code = 'cancelled';
      throw e;
    }
    return results;
  }
  function cancel() {
    cancelled = true;
    stop();
  }

  return {
    start,
    run,
    runTests,
    cancel,
    stop,
    answer,
    onStatus: (fn) => statusFns.add(fn),
    get busy() {
      return !!pending;
    },
    canInput: CAN_SHARE,
  };
})();
