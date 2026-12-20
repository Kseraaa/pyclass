// ตั้งค่าเว็บ — ดูวิธีหาค่าทั้งสองใน README.md
// ถ้าเว้นว่าง API_URL ไว้ เว็บจะเปิดใน "โหมดทดลอง" (ข้อมูลเก็บในเบราว์เซอร์เครื่องนั้นเท่านั้น)
window.APP_CONFIG = {
  // URL ของ backend: Supabase Edge Function (เร็ว) — ของเดิมคือ Apps Script Web App:
  // https://script.google.com/macros/s/AKfycbwPX_Lp-o7B0jaONMrN3dZLG-Qb6hOvRNN-Vh4kz1Gzbp9c7Jv7Viab6UhC8We1e3icWQ/exec
  API_URL: 'https://lgfacvegofuggyzkzqhe.supabase.co/functions/v1/pyclass',
  // OAuth Client ID จาก Google Cloud (ลงท้ายด้วย .apps.googleusercontent.com)
  GOOGLE_CLIENT_ID: '227597954655-b6i8ed3qhrmmoco21rrl6pv7ddrmgbov.apps.googleusercontent.com',
  // ชื่อที่แสดงบนเว็บ
  SITE_NAME: 'PyClass',
};
