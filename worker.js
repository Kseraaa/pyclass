'use strict';

/* Python runtime (Pyodide) running off the main thread.
   - stdout/stderr stream to the page as they are written
   - input() blocks on a SharedArrayBuffer until the page sends the answer
   - an interrupt buffer lets the page stop infinite loops */

importScripts('https://cdn.jsdelivr.net/pyodide/v0.26.4/full/pyodide.js');

const PY_HELPERS = `
import sys, os, io, base64, builtins, linecache, traceback, warnings
os.environ["MPLBACKEND"] = "AGG"
warnings.filterwarnings("ignore", message=".*(non-GUI|non-interactive)")
import js
from pyodide.code import eval_code_async

class _Out:
    def __init__(self, kind):
        self.kind = kind
    def write(self, s):
        if s:
            js.emit(self.kind, s)
        return len(s)
    def flush(self):
        pass
    def isatty(self):
        return False

sys.stdout = _Out("out")
sys.stderr = _Out("err")

_ns = {"__name__": "__main__"}

def _input(prompt=""):
    prompt = str(prompt)
    if not js.canInput:
        raise RuntimeError("input() ใช้ไม่ได้ในหน้านี้ — ต้องเปิดผ่านเว็บที่ตั้งค่าแล้ว (เช่น Netlify)")
    r = js.readInput(prompt)
    if r is None:
        raise KeyboardInterrupt("ยกเลิกการป้อนข้อมูล")
    return r

builtins.input = _input

def _reset():
    _ns.clear()
    _ns["__name__"] = "__main__"

async def _run(code, fname, fresh=False):
    if fresh:
        _reset()
    linecache.cache[fname] = (len(code), None, code.splitlines(True), fname)
    result = None
    try:
        res = await eval_code_async(code, _ns, filename=fname)
        if res is not None:
            result = repr(res)
    except BaseException:
        et, ev, tb = sys.exc_info()
        te = traceback.TracebackException(et, ev, tb)
        te.stack = traceback.StackSummary.from_list(
            [f for f in te.stack if f.filename.startswith("<cell")])
        sys.stderr.write("".join(te.format()))
    images = []
    plt = sys.modules.get("matplotlib.pyplot")
    if plt is not None:
        for n in plt.get_fignums():
            buf = io.BytesIO()
            plt.figure(n).savefig(buf, format="png", bbox_inches="tight")
            images.append(base64.b64encode(buf.getvalue()).decode())
        plt.close("all")
    return [result, images]

class _Capture(io.StringIO):
    LIMIT = 100000
    def write(self, s):
        if self.tell() + len(s) > self.LIMIT:
            raise RuntimeError("ผลลัพธ์ยาวเกินไป")
        return super().write(s)

# Runs code for grading: fresh namespace, input() fed from the test's lines, stdout captured.
async def _run_test(code, stdin):
    lines = str(stdin).replace("\\r\\n", "\\n").split("\\n") if stdin else []
    def feed(prompt=""):
        if not lines:
            raise EOFError("ข้อมูลป้อนเข้า (input) หมดแล้ว")
        return lines.pop(0)
    buf = _Capture()
    old_out, old_in = sys.stdout, builtins.input
    sys.stdout, builtins.input = buf, feed
    err = None
    try:
        await eval_code_async(code, {"__name__": "__main__"}, filename="<test>")
    except BaseException as e:
        err = f"{type(e).__name__}: {e}"
    finally:
        sys.stdout, builtins.input = old_out, old_in
        plt = sys.modules.get("matplotlib.pyplot")
        if plt is not None:
            plt.close("all")
    return [buf.getvalue(), err]
`;

let pyodide = null;
let pyRun = null;
let pyTest = null;
let inputBuf = null;

self.canInput = false;
self.emit = (kind, text) => postMessage({ type: 'out', kind, text });

// Layout of inputBuf: Int32 [0] = state (0 waiting, 1 answered, 2 cancelled),
// Int32 [1] = byte length, then UTF-8 bytes from offset 8.
self.readInput = (prompt) => {
  const ctl = new Int32Array(inputBuf, 0, 2);
  Atomics.store(ctl, 0, 0);
  postMessage({ type: 'input', prompt });
  Atomics.wait(ctl, 0, 0);
  if (Atomics.load(ctl, 0) !== 1) return null;
  return new TextDecoder().decode(new Uint8Array(inputBuf, 8, ctl[1]).slice());
};

async function init(m) {
  try {
    pyodide = await loadPyodide();
    pyodide.setStdout({ batched: (s) => self.emit('out', s + '\n') });
    pyodide.setStderr({ batched: (s) => self.emit('err', s + '\n') });
    if (m.interruptBuffer) pyodide.setInterruptBuffer(new Uint8Array(m.interruptBuffer));
    if (m.inputBuffer) {
      inputBuf = m.inputBuffer;
      self.canInput = true;
    }
    pyodide.runPython(PY_HELPERS);
    pyRun = pyodide.globals.get('_run');
    pyTest = pyodide.globals.get('_run_test');
    postMessage({ type: 'ready' });
  } catch (err) {
    postMessage({ type: 'loaderror', error: String(err.message || err) });
  }
}

function loadImports(code) {
  return pyodide.loadPackagesFromImports(code, {
    messageCallback: (text) => postMessage({ type: 'status', text }),
    errorCallback: () => {},
  });
}

async function run(m) {
  try {
    await loadImports(m.code);
    const ret = await pyRun(m.code, m.fname, !!m.fresh);
    const [result, images] = ret.toJs();
    ret.destroy();
    postMessage({ type: 'done', result, images });
  } catch (err) {
    postMessage({ type: 'done', error: String(err.message || err) });
  }
}

async function load(m) {
  try {
    await loadImports(m.code);
  } catch {
    // a missing package shows up as an ImportError when the code runs
  }
  postMessage({ type: 'done' });
}

async function test(m) {
  try {
    const ret = await pyTest(m.code, m.input);
    const [out, err] = ret.toJs();
    ret.destroy();
    postMessage({ type: 'done', out, err });
  } catch (err) {
    postMessage({ type: 'done', out: '', err: String(err.message || err) });
  }
}

self.onmessage = (e) => {
  const m = e.data;
  if (m.type === 'init') init(m);
  else if (m.type === 'run') run(m);
  else if (m.type === 'load') load(m);
  else if (m.type === 'test') test(m);
};
