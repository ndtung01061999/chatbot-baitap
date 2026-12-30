// Test API qua HTTP that (cong ngau nhien tren 127.0.0.1) voi model gia lap,
// va goi thang ham xu ly kieu Vercel (req.body da phan tich san).
import test from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, readFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

import { taoServer } from "../server.mjs";
import { taoUngDung, ipNguoiHoi } from "../src/ung-dung.js";
import { taoModelGia } from "../src/model-gia.js";
import { taoGemini } from "../src/gemini.js";
import { KHOA_GIA, cauHinhTest, logCam, phanHoi } from "./ho-tro.mjs";

function ungDungTest({ model = taoModelGia(), cauHinh = {} } = {}) {
  return taoUngDung({ cauHinh: cauHinhTest(cauHinh), model, log: logCam });
}

async function chay(t, tuyChon) {
  const ud = ungDungTest(tuyChon);
  const server = taoServer({ thuMucPublic: ud.cauHinh.thuMucPublic, xuLyChat: ud.xuLyChat, xuLySucKhoe: ud.xuLySucKhoe, log: logCam });
  await new Promise((r) => server.listen(0, "127.0.0.1", r));
  t.after(() => new Promise((r) => {
    server.close(r);
    server.closeAllConnections();
  }));
  const goc = `http://127.0.0.1:${server.address().port}`;
  const chat = (than, dau = {}) =>
    fetch(`${goc}/api/chat`, {
      method: "POST",
      headers: { "content-type": "application/json", ...dau },
      body: typeof than === "string" ? than : JSON.stringify(than),
    });
  return { goc, chat };
}

// Gia lap cach Vercel goi ham: req co san body, res la doi tuong toi thieu kieu Node.
function goiKieuVercel(ham, { method = "POST", body, headers = {}, bodyNem = false } = {}) {
  return new Promise((xong) => {
    const req = { method, headers, socket: { remoteAddress: "10.0.0.9" }, on() {} };
    if (bodyNem) Object.defineProperty(req, "body", { get() { throw new Error("Invalid JSON"); } });
    else req.body = body;
    const res = {
      headersSent: false,
      writeHead(ma, dau) {
        this.ma = ma;
        this.dau = dau;
        this.headersSent = true;
        return this;
      },
      end(chu) {
        xong({ ma: this.ma, dau: this.dau, than: chu ? JSON.parse(chu) : null, chu });
      },
    };
    ham(req, res);
  });
}

test("GET / tra trang chat, khong chua key, khong chen HTML, khong dung tai nguyen ngoai", async (t) => {
  const { goc } = await chay(t);
  const r = await fetch(`${goc}/`);
  assert.equal(r.status, 200);
  assert.match(r.headers.get("content-type"), /text\/html/);
  assert.ok(r.headers.get("content-security-policy"));
  const html = await r.text();
  assert.match(html, /<html lang="vi">/);
  assert.ok(html.includes("/api/chat"));
  assert.ok(html.includes("lichSu"));
  assert.ok(!html.includes(KHOA_GIA));
  assert.ok(!/innerHTML|insertAdjacentHTML|document\.write/.test(html), "trang chat khong chen HTML");
  assert.ok(!/<script[^>]+src=|<link[^>]+href=|@import|fonts\.googleapis/.test(html), "khong dung script hay font ngoai");
});

test("GET /api/suc-khoe tra ok, so video va ten model", async (t) => {
  const { goc } = await chay(t);
  const r = await fetch(`${goc}/api/suc-khoe`);
  assert.equal(r.status, 200);
  assert.deepEqual(await r.json(), { ok: true, soVideo: 5, model: "model-gia" });
});

test("POST /api/chat tra traLoi va videos; nhan lichSu hop le", async (t) => {
  const model = taoModelGia();
  const { chat } = await chay(t, { model });
  const r = await chat({ cauHoi: "lớp 10 tìm parabol đi qua 3 điểm" });
  assert.equal(r.status, 200);
  const than = await r.json();
  assert.deepEqual(Object.keys(than), ["traLoi", "videos"]);
  assert.equal(than.videos[0].id, "aaaaaaaaa01");
  assert.equal(than.videos[0].link, "https://youtu.be/aaaaaaaaa01");
  assert.ok(than.traLoi.includes("https://youtu.be/aaaaaaaaa01"));
  assert.ok(than.videos.length <= 3);

  const r2 = await chat({ cauHoi: "giới hạn dãy số", lichSu: [{ vai: "user", noiDung: "parabol" }, { vai: "model", noiDung: than.traLoi }] });
  assert.equal(r2.status, 200);
  assert.equal(model.lichSuGoi[1].contents.length, 3);
});

test("POST /api/chat: link bia khong toi duoc trinh duyet", async (t) => {
  const model = taoModelGia({ traLoi: "Xem https://youtu.be/BIA00000001 và\nhttps://youtu.be/bbbbbbbbb01" });
  const { chat } = await chay(t, { model });
  const than = await (await chat({ cauHoi: "vi-ét" })).json();
  assert.ok(!JSON.stringify(than).includes("BIA00000001"));
  assert.deepEqual(than.videos.map((v) => v.id), ["bbbbbbbbb01"]);
});

test("POST /api/chat: dau vao sai tra 400 kem loi tieng Viet", async (t) => {
  const { chat } = await chay(t);
  const sai = [
    "khong phai json", "[]", "null", {}, { cauHoi: "" }, { cauHoi: "a".repeat(1001) },
    { cauHoi: "a", lichSu: {} },
    { cauHoi: "a", lichSu: [{ vai: "model", noiDung: "x" }, { vai: "user", noiDung: "y" }] },
    { cauHoi: "a", lichSu: Array.from({ length: 14 }, (_, i) => ({ vai: i % 2 ? "model" : "user", noiDung: "x" })) },
    { cauHoi: "a", lichSu: [{ vai: "user", noiDung: "x".repeat(2001) }, { vai: "model", noiDung: "y" }] },
  ];
  for (const than of sai) {
    const r = await chat(than);
    assert.equal(r.status, 400, JSON.stringify(than).slice(0, 50));
    const kq = await r.json();
    assert.ok(typeof kq.loi === "string" && kq.loi.length > 0);
  }
});

test("POST /api/chat: than lon hon 64 KB bi tu choi; lich su day du 12 muc van duoc nhan", async (t) => {
  const model = taoModelGia();
  const { chat } = await chay(t, { model });
  const r = await chat({ cauHoi: "a", rac: "x".repeat(65 * 1024) });
  assert.equal(r.status, 400);
  assert.equal(typeof (await r.json()).loi, "string");
  assert.equal(model.lichSuGoi.length, 0);

  const lichSu = Array.from({ length: 12 }, (_, i) => ({ vai: i % 2 ? "model" : "user", noiDung: "ấ".repeat(i % 2 ? 2000 : 300) }));
  const r2 = await chat({ cauHoi: "còn bài nào khác không", lichSu });
  assert.equal(r2.status, 200);
  assert.equal(model.lichSuGoi[0].contents.length, 13);
});

test("server o may: duong dan khac tra 404, khong phuc vu file ngoai public/", async (t) => {
  const { goc } = await chay(t);
  for (const d of ["/.env", "/package.json", "/server.mjs", "/src/gemini.js", "/data/videos.json", "/..%2f.env", "/%2e%2e/.env", "/..%2f..%2f.env", "/public/index.html", "/api", "/api/chat/x", "/api/chat.js", "/khong-co"]) {
    const r = await fetch(goc + d);
    assert.equal(r.status, 404, d);
    assert.equal(typeof (await r.json()).loi, "string");
  }
  assert.equal((await fetch(`${goc}/index.html`)).status, 200);
  assert.equal((await fetch(`${goc}/api/chat`)).status, 405);
  assert.equal((await fetch(`${goc}/api/suc-khoe`, { method: "POST" })).status, 405);
});

test("vuot gioi han theo IP tra 429; IP lay tu x-forwarded-for", async (t) => {
  const { chat } = await chay(t, { cauHinh: { gioiHanPhut: 3 } });
  const dau = { "x-forwarded-for": "203.0.113.7, 10.0.0.1" };
  for (let i = 0; i < 3; i++) assert.equal((await chat({ cauHoi: "parabol" }, dau)).status, 200);
  const r = await chat({ cauHoi: "parabol" }, dau);
  assert.equal(r.status, 429);
  assert.match((await r.json()).loi, /phút/);
  assert.equal((await chat({ cauHoi: "parabol" }, { "x-forwarded-for": "203.0.113.8" })).status, 200, "IP khac van hoi duoc");

  assert.equal(ipNguoiHoi({ headers: { "x-forwarded-for": " 1.2.3.4 , 5.6.7.8" }, socket: { remoteAddress: "9.9.9.9" } }), "1.2.3.4");
  assert.equal(ipNguoiHoi({ headers: {}, socket: { remoteAddress: "9.9.9.9" } }), "9.9.9.9");
});

test("yeu cau sai khong bi tinh vao gioi han; yeu cau hop le moi bi tinh", async (t) => {
  const { chat } = await chay(t, { cauHinh: { gioiHanPhut: 2 } });
  const dau = { "x-forwarded-for": "203.0.113.50" };
  for (let i = 0; i < 10; i++) assert.equal((await chat({ cauHoi: "" }, dau)).status, 400);
  for (let i = 0; i < 5; i++) assert.equal((await chat("{hong", dau)).status, 400);
  assert.equal((await chat({ cauHoi: "parabol" }, dau)).status, 200, "10 yeu cau sai khong khoa yeu cau dung");
  assert.equal((await chat({ cauHoi: "parabol" }, dau)).status, 200);
  assert.equal((await chat({ cauHoi: "parabol" }, dau)).status, 429);
  assert.equal((await chat({ cauHoi: "" }, dau)).status, 400, "yeu cau sai van bao 400 chu khong phai 429");
});

test("moi model deu 404 -> 502 voi loi nhan cau hinh sai, khong phai 429", async (t) => {
  const log = { dong: [], log() {}, warn() {}, error(d) { this.dong.push(d); } };
  const model = taoGemini({ apiKey: KHOA_GIA, models: ["sai-1", "sai-2"], fetch: async () => phanHoi(404, { error: { status: "NOT_FOUND" } }), ngu: async () => {}, log });
  const { chat } = await chay(t, { model });
  for (let i = 0; i < 2; i++) {
    const r = await chat({ cauHoi: "parabol" });
    assert.equal(r.status, 502);
    assert.match((await r.json()).loi, /danh sách model/);
  }
  assert.ok(log.dong.some((d) => d.includes("sai-1") && d.includes("sai-2") && d.includes("404")));
});

test("chua co du lieu: server van chay, /api/chat bao loi tieng Viet", async (t) => {
  const thuMucRong = mkdtempSync(join(tmpdir(), "bai-tap-toan-rong-"));
  const { goc, chat } = await chay(t, { cauHinh: { thuMucData: thuMucRong } });
  assert.equal((await fetch(`${goc}/`)).status, 200);
  const sk = await fetch(`${goc}/api/suc-khoe`);
  assert.equal(sk.status, 503);
  assert.equal((await sk.json()).ok, false);
  const r = await chat({ cauHoi: "parabol" });
  assert.equal(r.status, 503);
  assert.match((await r.json()).loi, /chưa có danh sách video/);
});

test("Gemini (fetch gia): moi model het han muc -> 429; loi 5xx -> 502; key khong lo ra", async (t) => {
  const het = phanHoi(429, { error: { status: "RESOURCE_EXHAUSTED", message: `quota ${KHOA_GIA}` } });
  const hong = phanHoi(500, { error: { status: "INTERNAL", message: `loi ${KHOA_GIA}` } });
  for (const [phanHoiGia, maMongDoi] of [[het, 429], [hong, 502]]) {
    const model = taoGemini({ apiKey: KHOA_GIA, models: ["m1", "m2"], fetch: async () => phanHoiGia, ngu: async () => {}, log: logCam });
    const { goc, chat } = await chay(t, { model });
    const r = await chat({ cauHoi: "parabol" });
    assert.equal(r.status, maMongDoi);
    const chu = await r.text();
    assert.equal(typeof JSON.parse(chu).loi, "string");
    assert.ok(!chu.includes(KHOA_GIA));
    assert.ok(!(await (await fetch(`${goc}/api/suc-khoe`)).text()).includes(KHOA_GIA));
  }
});

test("kieu Vercel: req.body la object, chuoi, Buffer deu chay; JSON hong va than qua lon tra 400", async () => {
  const ud = ungDungTest();
  const yc = { cauHoi: "parabol đi qua 3 điểm" };

  for (const body of [yc, JSON.stringify(yc), Buffer.from(JSON.stringify(yc))]) {
    const kq = await goiKieuVercel(ud.xuLyChat, { body, headers: { "x-forwarded-for": "198.51.100.1" } });
    assert.equal(kq.ma, 200);
    assert.equal(kq.than.videos[0].id, "aaaaaaaaa01");
    assert.match(kq.dau["content-type"], /application\/json/);
  }
  assert.equal((await goiKieuVercel(ud.xuLyChat, { bodyNem: true })).ma, 400);
  assert.equal((await goiKieuVercel(ud.xuLyChat, { body: "{hong" })).ma, 400);
  assert.equal((await goiKieuVercel(ud.xuLyChat, { body: null })).ma, 400);
  assert.equal((await goiKieuVercel(ud.xuLyChat, { body: { cauHoi: "a", rac: "x".repeat(65 * 1024) } })).ma, 400);
  assert.equal((await goiKieuVercel(ud.xuLyChat, { body: undefined })).ma, 400, "khong co than va khong co luong de doc: khong duoc treo");
  assert.equal((await goiKieuVercel(ud.xuLyChat, { body: yc, headers: { "content-length": "99999" } })).ma, 400);
  assert.equal((await goiKieuVercel(ud.xuLyChat, { method: "GET" })).ma, 405);

  const sk = await goiKieuVercel(ud.xuLySucKhoe, { method: "GET" });
  assert.equal(sk.ma, 200);
  assert.deepEqual(sk.than, { ok: true, soVideo: 5, model: "model-gia" });
});

test("cau hinh Vercel: api/*.js co default export, vercel.json kem data va prompts", async () => {
  const goc = new URL("..", import.meta.url);
  for (const f of ["api/chat.js", "api/suc-khoe.js"]) {
    const nguon = readFileSync(new URL(f, goc), "utf8");
    assert.match(nguon, /export default async function handler\(req, res\)/);
    assert.ok(!nguon.includes("loadEnvFile"));
  }
  for (const f of ["cau-hinh", "chat", "du-lieu", "gemini", "gioi-han", "kiem-link", "model-gia", "prompt", "ung-dung"]) {
    const nguon = readFileSync(new URL(`src/${f}.js`, goc), "utf8");
    // loadEnvFile chi duoc xuat hien trong napEnv (chi goi o may)
    if (f !== "cau-hinh") assert.ok(!nguon.includes("loadEnvFile"), f);
  }
  const vercel = JSON.parse(readFileSync(new URL("vercel.json", goc), "utf8"));
  assert.equal(vercel.functions["api/*.js"].maxDuration, 30);
  assert.equal(vercel.functions["api/*.js"].includeFiles, "{data,prompts}/**");
  const goi = JSON.parse(readFileSync(new URL("package.json", goc), "utf8"));
  assert.equal(goi.type, "module");
  assert.equal(goi.engines.node, ">=20");
  assert.equal(goi.dependencies, undefined);
});
