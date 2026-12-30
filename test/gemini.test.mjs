// Test src/gemini.js bang fetch gia: khong goi mang, khong can key that.
import test from "node:test";
import assert from "node:assert/strict";

import { taoGemini, LoiModel, thoiGianNghi429, docPhanHoi } from "../src/gemini.js";
import { KHOA_GIA, logGhi, phanHoi, thanOk } from "./ho-tro.mjs";

const YEU_CAU = { system: "SYS", contents: [{ role: "user", parts: [{ text: "hoi" }] }] };

// kichBan: { [model]: [phan hoi hoac Error, ...] } — moi lan goi lay phan tu ke tiep (phan tu cuoi lap lai).
function dung(kichBan, them = {}) {
  const goi = [];
  let t = 0;
  const log = logGhi();
  const fetchGia = async (url, opts) => {
    const model = decodeURIComponent(url.match(/models\/([^:]+):generateContent$/)[1]);
    goi.push({ model, url, opts });
    const ds = kichBan[model];
    const buoc = ds.length > 1 ? ds.shift() : ds[0];
    if (buoc instanceof Error) throw buoc;
    return buoc;
  };
  const gemini = taoGemini({ apiKey: KHOA_GIA, models: Object.keys(kichBan), fetch: fetchGia, now: () => t, ngu: async () => {}, log, ...them });
  return { gemini, goi, log, tua: (ms) => (t += ms) };
}

const loi429 = (chiTiet = []) => phanHoi(429, { error: { code: 429, status: "RESOURCE_EXHAUSTED", details: chiTiet } });
const CHO_NGAN = [{ "@type": "type.googleapis.com/google.rpc.RetryInfo", retryDelay: "20s" }];
const THEO_NGAY = [
  { "@type": "type.googleapis.com/google.rpc.QuotaFailure", violations: [{ quotaId: "GenerateRequestsPerDayPerProjectPerModel-FreeTier" }] },
  { "@type": "type.googleapis.com/google.rpc.RetryInfo", retryDelay: "20s" },
];

test("gemini: dinh dang yeu cau dung thiet ke, key chi nam trong header", async () => {
  const { gemini, goi } = dung({ m1: [phanHoi(200, thanOk("xin chào"))] });
  const kq = await gemini.traLoi(YEU_CAU);
  assert.deepEqual(kq, { text: "xin chào", model: "m1", usage: null });
  assert.equal(goi[0].url, "https://generativelanguage.googleapis.com/v1beta/models/m1:generateContent");
  assert.ok(!goi[0].url.includes(KHOA_GIA));
  assert.equal(goi[0].opts.method, "POST");
  assert.equal(goi[0].opts.headers["x-goog-api-key"], KHOA_GIA);
  const than = JSON.parse(goi[0].opts.body);
  assert.deepEqual(than, {
    systemInstruction: { parts: [{ text: "SYS" }] },
    contents: YEU_CAU.contents,
    generationConfig: { temperature: 0.2, maxOutputTokens: 4096 },
  });
  assert.ok(!goi[0].opts.body.includes(KHOA_GIA));
});

test("gemini: bang nghi trong (ban sao moi) van chuyen model ngay trong cung yeu cau khi gap 429 / 404", async () => {
  const { gemini, goi, log } = dung({
    m1: [loi429(CHO_NGAN)],
    m2: [phanHoi(404, { error: { status: "NOT_FOUND" } })],
    m3: [phanHoi(200, thanOk("tu m3"))],
  });
  const kq = await gemini.traLoi(YEU_CAU);
  assert.equal(kq.model, "m3");
  assert.deepEqual(goi.map((g) => g.model), ["m1", "m2", "m3"]);
  assert.ok(log.dong.some((d) => d.includes("m1") && d.includes("429")));
  assert.ok(log.dong.some((d) => d.includes("m2") && d.includes("404")));
  assert.ok(log.dong.every((d) => !d.includes(KHOA_GIA)));
  assert.equal(gemini.modelHienTai(), "m3");
});

test("gemini: 429 cho ngan thi nghi dung khoang do; theo ngay thi nghi 1 gio", async () => {
  const a = dung({ m1: [loi429(CHO_NGAN), phanHoi(200, thanOk("m1 lai"))], m2: [phanHoi(200, thanOk("m2"))] });
  assert.equal((await a.gemini.traLoi(YEU_CAU)).model, "m2");
  a.tua(19_000);
  assert.equal((await a.gemini.traLoi(YEU_CAU)).model, "m2", "chua het 20 giay thi m1 van nghi");
  a.tua(2_000);
  assert.equal((await a.gemini.traLoi(YEU_CAU)).model, "m1");

  const b = dung({ m1: [loi429(THEO_NGAY), phanHoi(200, thanOk("m1 lai"))], m2: [phanHoi(200, thanOk("m2"))] });
  assert.equal((await b.gemini.traLoi(YEU_CAU)).model, "m2");
  b.tua(59 * 60_000);
  assert.equal((await b.gemini.traLoi(YEU_CAU)).model, "m2");
  b.tua(2 * 60_000);
  assert.equal((await b.gemini.traLoi(YEU_CAU)).model, "m1");

  assert.equal(thoiGianNghi429({ error: { details: CHO_NGAN } }), 20_000);
  assert.equal(thoiGianNghi429({ error: { details: THEO_NGAY } }), 3_600_000);
  assert.equal(thoiGianNghi429(null), 60_000);
});

test("gemini: tra kem usageMetadata", async () => {
  const than = { ...thanOk("ok"), usageMetadata: { promptTokenCount: 1234, candidatesTokenCount: 5, totalTokenCount: 1239 } };
  const { gemini } = dung({ m1: [phanHoi(200, than)] });
  assert.equal((await gemini.traLoi(YEU_CAU)).usage.promptTokenCount, 1234);
});

test("gemini: MUC_SUY_NGHI gui thinkingConfig; model tra 400 thi goi lai khong kem va nho lai", async () => {
  const { gemini, goi } = dung({ m1: [phanHoi(400, { error: { status: "INVALID_ARGUMENT" } }), phanHoi(200, thanOk("m1"))] }, { mucSuyNghi: "low" });
  assert.equal((await gemini.traLoi(YEU_CAU)).model, "m1");
  await gemini.traLoi(YEU_CAU);
  const cauHinhGui = goi.map((g) => JSON.parse(g.opts.body).generationConfig.thinkingConfig);
  assert.deepEqual(cauHinhGui, [{ thinkingLevel: "low" }, undefined, undefined]);
});

test("gemini: qua han cho thi khong thu lai cung model, chuyen model ke tiep", async () => {
  const quaHan = Object.assign(new Error("timeout"), { name: "TimeoutError" });
  const { gemini, goi } = dung({ m1: [quaHan], m2: [phanHoi(200, thanOk("m2"))] });
  assert.equal((await gemini.traLoi(YEU_CAU)).model, "m2");
  assert.deepEqual(goi.map((g) => g.model), ["m1", "m2"]);
});

test("gemini: 404 thi nghi den khi khoi dong lai", async () => {
  const { gemini, goi, tua } = dung({ m1: [phanHoi(404, { error: { status: "NOT_FOUND" } })], m2: [phanHoi(200, thanOk("m2"))] });
  assert.equal((await gemini.traLoi(YEU_CAU)).model, "m2");
  tua(30 * 24 * 60 * 60_000);
  assert.equal((await gemini.traLoi(YEU_CAU)).model, "m2");
  assert.deepEqual(goi.map((g) => g.model), ["m1", "m2", "m2"]);
});

test("gemini: 503 / loi mang khi con model khac thi chuyen ngay; chi thu lai khi la model cuoi", async () => {
  const a = dung({ m1: [phanHoi(503, {}), phanHoi(200, thanOk("m1 lan 2"))], m2: [phanHoi(200, thanOk("m2"))] });
  assert.equal((await a.gemini.traLoi(YEU_CAU)).text, "m2");
  assert.deepEqual(a.goi.map((g) => g.model), ["m1", "m2"], "khong thu lai m1 khi con m2");

  const b = dung({ m1: [new TypeError("fetch failed")], m2: [phanHoi(500, {}), phanHoi(200, thanOk("m2 lan 2"))] });
  assert.equal((await b.gemini.traLoi(YEU_CAU)).text, "m2 lan 2");
  assert.deepEqual(b.goi.map((g) => g.model), ["m1", "m2", "m2"], "m2 la model cuoi nen duoc thu lai mot lan");

  const c = dung({ m1: [phanHoi(503, {}), phanHoi(200, thanOk("lan 2"))] });
  assert.equal((await c.gemini.traLoi(YEU_CAU)).text, "lan 2", "chuoi mot model: thu lai mot lan");
});

test("gemini: model om (503, qua han cho) duoc nghi: 2 phut sau 503, 5 phut sau qua han", async () => {
  const quaHan = Object.assign(new Error("timeout"), { name: "TimeoutError" });
  const a = dung({ m1: [phanHoi(503, {}), phanHoi(200, thanOk("m1 khoe"))], m2: [phanHoi(200, thanOk("m2"))] });
  await a.gemini.traLoi(YEU_CAU);
  assert.equal(a.gemini.modelHienTai(), "m2");
  a.tua(119_000);
  assert.equal((await a.gemini.traLoi(YEU_CAU)).model, "m2");
  assert.deepEqual(a.goi.map((g) => g.model), ["m1", "m2", "m2"], "cau hoi sau khong goi lai m1 dang om");
  a.tua(2_000);
  assert.equal((await a.gemini.traLoi(YEU_CAU)).model, "m1");

  const b = dung({ m1: [quaHan, phanHoi(200, thanOk("m1 khoe"))], m2: [phanHoi(200, thanOk("m2"))] });
  await b.gemini.traLoi(YEU_CAU);
  b.tua(299_000);
  assert.equal((await b.gemini.traLoi(YEU_CAU)).model, "m2");
  b.tua(2_000);
  assert.equal((await b.gemini.traLoi(YEU_CAU)).model, "m1");
});

test("gemini: moi model deu om thi van thu lai chu khong tu choi ngay", async () => {
  const { gemini, goi } = dung({ m1: [phanHoi(503, {}), phanHoi(503, {}), phanHoi(200, thanOk("m1 khoe lai"))] });
  await assert.rejects(gemini.traLoi(YEU_CAU), (e) => e.loai === "loi");
  assert.equal(goi.length, 2);
  assert.equal((await gemini.traLoi(YEU_CAU)).text, "m1 khoe lai");
  assert.equal(gemini.modelHienTai(), "m1");
});

test("gemini: chia thoi gian de model cuoi luon co co hoi", async () => {
  // Dong ho gia: moi lan goi bi qua han thi "troi" dung bang han cho da duoc cap.
  const hanDaDung = [];
  let gio = 0;
  const goc = AbortSignal.timeout;
  AbortSignal.timeout = (ms) => {
    hanDaDung.push(ms);
    return goc.call(AbortSignal, ms);
  };
  try {
    const fetchGia = async (url) => {
      if (url.includes("/m3:")) return phanHoi(200, thanOk("m3"));
      gio += hanDaDung.at(-1);
      throw Object.assign(new Error("timeout"), { name: "TimeoutError" });
    };
    const gemini = taoGemini({ apiKey: KHOA_GIA, models: ["m1", "m2", "m3"], fetch: fetchGia, dongHo: () => gio, ngu: async () => {}, log: logGhi(), hanCho: 20_000, tongHanCho: 27_000, duTruMoiModel: 6_000 });
    assert.equal((await gemini.traLoi(YEU_CAU)).model, "m3");
  } finally {
    AbortSignal.timeout = goc;
  }
  assert.deepEqual(hanDaDung, [15_000, 6_000, 6_000], "m1: 27 - 2x6; m2: 12 - 6; m3: phan con lai");
});

test("gemini: moi model deu 404 thi nem cau-hinh-sai (khong phai het-han-muc), ke ca cac lan sau", async () => {
  const k404 = phanHoi(404, { error: { status: "NOT_FOUND" } });
  const { gemini, goi, log } = dung({ m1: [k404], m2: [k404] });
  await assert.rejects(gemini.traLoi(YEU_CAU), (e) => e instanceof LoiModel && e.loai === "cau-hinh-sai");
  await assert.rejects(gemini.traLoi(YEU_CAU), (e) => e.loai === "cau-hinh-sai");
  assert.equal(goi.length, 2);
  assert.ok(log.dong.some((d) => d.includes("m1, m2") && d.includes("404")));
  // Mot model 404 + mot model het han muc thi van la het-han-muc
  const hh = dung({ m1: [k404], m2: [loi429(THEO_NGAY)] });
  await assert.rejects(hh.gemini.traLoi(YEU_CAU), (e) => e.loai === "het-han-muc");
});

test("gemini: moi model deu het han muc thi nem het-han-muc, lan sau khong goi mang", async () => {
  const { gemini, goi } = dung({ m1: [loi429(THEO_NGAY)], m2: [loi429(THEO_NGAY)] });
  await assert.rejects(gemini.traLoi(YEU_CAU), (e) => e instanceof LoiModel && e.loai === "het-han-muc");
  assert.equal(goi.length, 2);
  assert.equal(gemini.modelHienTai(), null);
  await assert.rejects(gemini.traLoi(YEU_CAU), (e) => e.loai === "het-han-muc");
  assert.equal(goi.length, 2);
});

test("gemini: loi khac (400, 5xx lien tuc) thi nem loai loi", async () => {
  const a = dung({ m1: [phanHoi(400, { error: { status: "INVALID_ARGUMENT" } })], m2: [phanHoi(503, {})] });
  await assert.rejects(a.gemini.traLoi(YEU_CAU), (e) => e instanceof LoiModel && e.loai === "loi");
  assert.deepEqual(a.goi.map((g) => g.model), ["m1", "m2", "m2"]);
});

test("gemini: het tong thoi gian cho thi khong thu them model", async () => {
  const { gemini, goi } = dung({ m1: [phanHoi(400, {})], m2: [phanHoi(200, thanOk("m2"))] }, { tongHanCho: 0 });
  await assert.rejects(gemini.traLoi(YEU_CAU), (e) => e instanceof LoiModel && e.loai === "loi");
  assert.deepEqual(goi.map((g) => g.model), ["m1"]);
});

test("gemini: tra loi rong (het token vi thinking) thi thu model ke tiep", async () => {
  const rong = phanHoi(200, { candidates: [{ content: { role: "model" }, finishReason: "MAX_TOKENS" }] });
  const { gemini, log } = dung({ m1: [rong], m2: [phanHoi(200, thanOk("m2"))] });
  assert.equal((await gemini.traLoi(YEU_CAU)).model, "m2");
  assert.ok(log.dong.some((d) => d.includes("MAX_TOKENS")));
});

test("gemini: noi dung bi chan thi nem bi-chan, khong thu model khac", async () => {
  const { gemini, goi } = dung({ m1: [phanHoi(200, { promptFeedback: { blockReason: "SAFETY" } })], m2: [phanHoi(200, thanOk("m2"))] });
  await assert.rejects(gemini.traLoi(YEU_CAU), (e) => e instanceof LoiModel && e.loai === "bi-chan");
  assert.equal(goi.length, 1);
});

test("gemini: doc phan hoi bo phan thought, ghep nhieu part", () => {
  const than = { candidates: [{ content: { parts: [{ text: "suy nghi", thought: true }, { text: "Xin " }, { text: "chào" }] }, finishReason: "STOP" }] };
  assert.equal(docPhanHoi(than).text, "Xin chào");
  assert.equal(docPhanHoi({}).lyDo, "khong-co-candidate");
  assert.equal(docPhanHoi({ candidates: [{ finishReason: "SAFETY" }] }).biChan, true);
});

test("gemini: thieu API key thi bao loi, khong goi mang", async () => {
  const { gemini, goi } = dung({ m1: [phanHoi(200, thanOk("x"))] }, { apiKey: "" });
  await assert.rejects(gemini.traLoi(YEU_CAU), (e) => e instanceof LoiModel && e.loai === "loi");
  assert.equal(goi.length, 0);
});
