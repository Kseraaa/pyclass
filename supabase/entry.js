/* Supabase Edge Function entry (Deno). Built into supabase/functions/pyclass/index.ts by .claude/build-edge.js
   together with js/core.js and supabase/pg-adapter.js. */
const sql = postgres(Deno.env.get('SUPABASE_DB_URL'), { prepare: false, max: 4, idle_timeout: 20 });
const driver = {
  exec: (text) => sql.unsafe(text).simple(),
  tx: (fn) => sql.begin((t) => fn((text, params) => t.unsafe(text, params || []))),
};
const ref = ((Deno.env.get('SUPABASE_URL') || '').match(/https:\/\/([^.]+)/) || [])[1];
const app = PyClassPg.create(PyClassCore, driver, {
  hmac: (k, t) => createHmac('sha256', k).update(t).digest('base64url'),
  uuid: () => randomUUID(),
  fetchJson: async (url) => {
    const r = await fetch(url);
    return r.ok ? r.json() : null;
  },
  sheetUrl: ref ? `https://supabase.com/dashboard/project/${ref}/editor` : '',
});
const CORS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'content-type, authorization, apikey, x-client-info',
  'Access-Control-Allow-Methods': 'POST, GET, OPTIONS',
};
const json = (obj) => new Response(JSON.stringify(obj), { headers: Object.assign({ 'Content-Type': 'application/json; charset=utf-8' }, CORS) });

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response(null, { status: 204, headers: CORS });
  if (req.method !== 'POST') return json({ ok: true, data: 'PyClass API พร้อมใช้งาน' });
  let body;
  try {
    body = JSON.parse(await req.text());
  } catch {
    return json({ ok: false, error: 'คำขอไม่ถูกต้อง' });
  }
  try {
    return json(await app.handle(body));
  } catch (e) {
    console.error(e);
    return json({ ok: false, error: 'เซิร์ฟเวอร์ขัดข้อง ลองใหม่อีกครั้ง', code: 'busy' });
  }
});
