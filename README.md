# PyClass — แพลตฟอร์มเรียน Python สำหรับห้องเรียน

- 📖 **บทเรียน** อ่านเองได้แบบ w3schools ทุกตัวอย่างแก้และกดรันได้ทันที
- ✍️ **แบบฝึกหัด** เก็บคะแนน ตรวจอัตโนมัติด้วยชุดทดสอบ ส่งซ้ำได้ (นับคะแนนครั้งที่ดีที่สุด)
- ⏱️ **สอบย่อย** จับเวลา ส่งได้ครั้งเดียว บันทึกการออกจากหน้าสอบ ซ่อนคะแนนและเฉลยจนปิดสอบ
- 🔒 ครู **ล็อก / เปิด / ปิดรับ / ตั้งเวลาเปิด-ปิด** แต่ละงานได้จากหน้า "ครู"
- 📊 ครูดูโค้ดที่ส่ง แก้คะแนน และดาวน์โหลดสมุดคะแนนเป็น CSV
- 🚫 **ไม่มี AI** และ **วางโค้ดไม่ได้** ทุกช่องพิมพ์
- 📓 โน้ตบุ๊กแบบ Colab อยู่ที่ `notebook.html`

Python รันในเบราว์เซอร์ของนักเรียน (Pyodide) ข้อมูลงานและคะแนนเก็บใน **Google Sheets** ผ่าน **Google Apps Script** เข้าสู่ระบบด้วย **บัญชี Google**

---

## ลองใช้ก่อน (โหมดทดลอง)

ถ้ายังไม่ได้ตั้งค่า `config.js` เว็บจะอยู่ใน **โหมดทดลอง**: กด "เข้าสู่ระบบ" แล้วเลือก "เข้าเป็นนักเรียน" หรือ "เข้าเป็นครู" ได้เลย ข้อมูลเก็บในเบราว์เซอร์เครื่องนั้นเท่านั้น (ห้ามใช้กับนักเรียนจริง)

---

## ติดตั้งจริง (ทำครั้งเดียว ประมาณ 20 นาที)

### ขั้นที่ 1 — ขึ้นเว็บบน Netlify

1. เข้า https://app.netlify.com/drop แล้วลากโฟลเดอร์นี้ไปวาง
2. จดลิงก์เว็บที่ได้ เช่น `https://pyclass-xxxx.netlify.app` (เปลี่ยนชื่อได้ใน Site configuration)

### ขั้นที่ 2 — สร้าง Google Sheet + Apps Script

1. สร้าง Google Sheet ใหม่ ตั้งชื่อเช่น "PyClass ข้อมูล"
2. เมนู **ส่วนขยาย → Apps Script**
3. ลบโค้ดเดิมทั้งหมด แล้ววางเนื้อหาทั้งไฟล์ [`apps-script/Code.gs`](apps-script/Code.gs) → กด 💾 บันทึก
4. เลือกฟังก์ชัน **`setup`** ในแถบด้านบน แล้วกด **▶ เรียกใช้** → อนุญาตสิทธิ์ (ถ้าขึ้นว่า "Google ยังไม่ได้ยืนยันแอปนี้" กด ขั้นสูง → ไปที่โปรเจกต์)
   - ระบบจะสร้างชีต Config, Students, Tasks, Questions, Tests, Submissions, ExamSessions พร้อมงานตัวอย่าง และใส่อีเมลคุณเป็นครู
5. กด **ทำให้ใช้งานได้ (Deploy) → การทำให้ใช้งานได้รายการใหม่**
   - ประเภท: **เว็บแอป**
   - เรียกใช้ในฐานะ: **ฉัน**
   - ผู้มีสิทธิ์เข้าถึง: **ทุกคน**
6. คัดลอก **URL ของเว็บแอป** (ลงท้ายด้วย `/exec`)

### ขั้นที่ 3 — สร้าง Google Client ID (สำหรับปุ่มเข้าสู่ระบบ)

1. เข้า https://console.cloud.google.com/ → สร้างโปรเจกต์ใหม่
2. **APIs & Services → OAuth consent screen** → เลือก External → ใส่ชื่อแอปและอีเมล → บันทึก (ไม่ต้องเพิ่ม scope)
   - ถ้าเห็นปุ่ม **Publish app** ให้กดเผยแพร่ ไม่งั้นนักเรียนจะเข้าไม่ได้
3. **APIs & Services → Credentials → Create credentials → OAuth client ID**
   - Application type: **Web application**
   - Authorized JavaScript origins: ใส่ลิงก์เว็บ Netlify เช่น `https://pyclass-xxxx.netlify.app` (และ `http://localhost:8000` ถ้าจะทดสอบในเครื่อง)
4. คัดลอก **Client ID** (ลงท้ายด้วย `.apps.googleusercontent.com`)

### ขั้นที่ 4 — ใส่ค่าทั้งสองที่

1. ใน Google Sheet ชีต **Config** ใส่ Client ID ในแถว `CLIENT_ID`
2. แก้ไฟล์ `config.js`:
   ```js
   API_URL: 'https://script.google.com/macros/s/xxxxx/exec',
   GOOGLE_CLIENT_ID: 'xxxxx.apps.googleusercontent.com',
   ```
3. ลากโฟลเดอร์ขึ้น Netlify อีกครั้ง (Deploys → ลากไปวาง)

เสร็จแล้ว! เปิดเว็บ → เข้าสู่ระบบด้วยอีเมลครู → เมนู **ครู** จะปรากฏ

### ตั้งค่าเพิ่มเติมในชีต Config

| key | ความหมาย |
|---|---|
| `TEACHERS` | อีเมลครู คั่นด้วยจุลภาค (ครูเห็นเมนูครู ดูเฉลย ทดลองส่งได้) |
| `ALLOWED_DOMAIN` | เช่น `school.ac.th` → นักเรียนต้องใช้อีเมลโรงเรียน |

ชีต **Students** (ไม่บังคับ): ใส่ `email`, `name`, `class`, `number` ถ้ามีรายชื่อ จะเข้าได้เฉพาะอีเมลในรายชื่อ และสมุดคะแนนจะเรียงตามห้อง/เลขที่

---

## สร้างโจทย์ (แก้ใน Google Sheet)

**Tasks** — หนึ่งแถวต่อหนึ่งงาน

| คอลัมน์ | ใส่อะไร |
|---|---|
| `id` | รหัสงาน ห้ามซ้ำ เช่น `E3`, `X2` |
| `type` | `exercise` (แบบฝึกหัด) หรือ `exam` (สอบ) |
| `title`, `description` | ชื่อ และคำอธิบาย (Markdown) |
| `status` | `locked` (ล็อก), `open` (เปิด), `closed` (ปิดรับ) — กดเปลี่ยนจากหน้าครูได้ |
| `open_at`, `close_at` | วันเวลาเปิด/ปิดอัตโนมัติ (ใช้คู่กับ status = open) |
| `time_limit_min` | เวลาสอบ (นาที) นับจากนักเรียนกดเริ่ม |
| `order` | ลำดับการแสดง |

**Questions** — โจทย์แต่ละข้อ: `task_id`, `q` (ข้อที่ 1, 2, …), `title`, `prompt` (Markdown), `starter` (โค้ดเริ่มต้น), `solution` (เฉลย แสดงหลังปิด), `points`

**Tests** — ชุดทดสอบแต่ละข้อ: `task_id`, `q`, `input` (หนึ่งบรรทัด = หนึ่ง `input()`), `expected` (ผลลัพธ์ที่ถูกต้อง), `hidden` (`TRUE` = ซ่อนจากนักเรียน)

> การตรวจ: เทียบสิ่งที่ `print` ออกมากับ `expected` ไม่สนช่องว่างท้ายบรรทัด ข้อความคำถามใน `input("...")` ไม่นับ คะแนน = points × (ชุดที่ผ่าน ÷ ชุดทั้งหมด)
> ข้อที่ไม่มีชุดทดสอบจะได้ 0 อัตโนมัติ ครูให้คะแนนเองในหน้า "งานที่ส่ง"

## แก้บทเรียน

บทเรียนอยู่ในโฟลเดอร์ `lessons/` เป็นไฟล์ Markdown รายการบทอยู่ใน `lessons/index.json`
ทุกบล็อก ` ```python ` จะกลายเป็นกล่อง "ลองแก้แล้วกดรัน" อัตโนมัติ

---

## ความปลอดภัยและข้อจำกัด

- **เฉลยไม่หลุด**: ผลลัพธ์ที่ถูก (`expected`) ของชุดทดสอบที่ซ่อนไว้ไม่ถูกส่งถึงเครื่องนักเรียน เครื่องนักเรียนส่งผลที่รันได้ไปให้ Apps Script ตรวจ
  แต่ **ข้อมูลป้อนเข้า** ของชุดที่ซ่อนจะถูกส่งไปให้เครื่องนักเรียนรัน คนที่ใช้ DevTools เป็นจึงเห็นได้ — ครูดูโค้ดที่ส่งได้เสมอว่าเขียนจริงหรือแค่ `print` คำตอบ
- **กันวางโค้ด** และ **นับการออกจากหน้าสอบ** กันได้ในระดับปกติ คนที่ใช้ DevTools เป็นยังเลี่ยงได้
- โค้ดที่วนไม่จบตอนตรวจจะถูกหยุดหลัง 5 วินาที และนับว่าไม่ผ่านชุดนั้น
- ครั้งแรกต้องโหลด Python ~10 MB (ครั้งต่อไปเร็วขึ้น)
- Apps Script ช้ากว่าเซิร์ฟเวอร์จริงเล็กน้อย (~1 วินาทีต่อคำสั่ง) รองรับห้องเรียนขนาดปกติได้สบาย
- `index.html` และ `notebook.html` ต้องใช้ header ใน `netlify.toml` (`input()` และปุ่มหยุดจึงทำงาน) — ถ้าย้ายไปเว็บอื่นต้องตั้ง header แบบเดียวกัน

## สำหรับนักพัฒนา

| ไฟล์ | หน้าที่ |
|---|---|
| `index.html`, `js/platform.js`, `css/platform.css` | หน้าเว็บหลัก (บทเรียน งาน สอบ ห้องครู) |
| `login.html` | หน้าเข้าสู่ระบบ (แยกเพราะปุ่ม Google ใช้กับ header ความปลอดภัยไม่ได้) |
| `js/core.js` | ตรรกะฝั่งเซิร์ฟเวอร์ทั้งหมด — ใช้ทั้งใน Apps Script และโหมดทดลอง |
| `apps-script/adapter.js` | ตัวเชื่อม Google Sheets → รวมกับ core.js เป็น `apps-script/Code.gs` ด้วย `node .claude/build-gs.js` |
| `js/api.js`, `js/runtime.js`, `js/editor.js`, `worker.js` | เรียก API, รัน Python, ตัวแก้โค้ด + กันวาง |
| `notebook.html`, `app.js`, `style.css` | โน้ตบุ๊กแบบ Colab |
| `config.js` | URL ของ Apps Script และ Google Client ID |

ทดสอบในเครื่อง: `node .claude/serve.js` แล้วเปิด http://localhost:8000

## Deploy

- **Website:** deployed by hand (automatic builds from GitHub are stopped: the free plan blocks private-repo pushes from the GitHub account, and builds use Netlify credits).
  `node .claude/build-site.js` then `netlify deploy --prod --dir dist --no-build`. `dist/` holds only the website files.
  GitHub (`Kseraaa/pyclass`) keeps the code; the Netlify link stays, so builds can be turned back on in Netlify settings.
- **Backend (Supabase Edge Function):** after changing `js/core.js`, `supabase/pg-adapter.js` or `supabase/entry.js`:
  1. `node .claude/build-edge.js`, commit, then deploy the website (it publishes the new `server/pyclass.<hash>.js`).
  2. When that deploy is live, deploy `supabase/functions/pyclass/index.ts` as Edge Function `pyclass` (JWT check off). It downloads the server file and runs it only if its SHA-256 matches.
