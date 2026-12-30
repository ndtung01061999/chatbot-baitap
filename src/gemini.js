// Goi Gemini bang REST, co chuoi model du phong.
// Bang "model dang nghi" nam trong RAM: tren Vercel no chi song trong mot ban sao am (best effort).
// Khi bang trong, chuoi du phong van chay: gap 429/404 thi thu model ke tiep ngay trong cung yeu cau.
// Giao dien chung cua moi "model" (that hoac gia lap):
//   traLoi({ system, contents }) -> Promise<{ text, model, usage }>   usage = usageMetadata cua Gemini hoac null
//     (nem LoiModel khi that bai)
//   modelHienTai() -> ten model se duoc goi tiep theo, hoac null

const DIA_CHI = "https://generativelanguage.googleapis.com/v1beta/models";
const MOT_GIO = 60 * 60 * 1000;
const NGHI_SAU_QUA_HAN = 5 * 60 * 1000; // model qua han cho: nghi 5 phut
const NGHI_SAU_LOI_MAY_CHU = 2 * 60 * 1000; // model tra 500/503 hoac loi mang: nghi 2 phut

// loai: "het-han-muc" (moi model deu het han muc) | "bi-chan" (Gemini tu choi noi dung)
//       | "cau-hinh-sai" (moi model deu 404) | "loi" (con lai)
export class LoiModel extends Error {
  constructor(loai, thongBao) {
    super(thongBao);
    this.name = "LoiModel";
    this.loai = loai;
  }
}

// Thoi gian nghi (ms) sau khi nhan 429, dua vao than loi cua Gemini.
export function thoiGianNghi429(than) {
  const chiTiet = Array.isArray(than?.error?.details) ? than.error.details : [];
  let theoNgay = false;
  let cho = null;
  for (const d of chiTiet) {
    const kieu = String(d?.["@type"] ?? "");
    if (kieu.endsWith("QuotaFailure")) {
      for (const v of d.violations ?? []) {
        if (/PerDay/i.test(`${v?.quotaId ?? ""} ${v?.quotaMetric ?? ""}`)) theoNgay = true;
      }
    }
    if (kieu.endsWith("RetryInfo")) {
      const m = String(d.retryDelay ?? "").match(/^(\d+(?:\.\d+)?)s$/);
      if (m) cho = Math.ceil(Number(m[1]) * 1000);
    }
  }
  if (theoNgay) return MOT_GIO;
  if (cho !== null) return Math.min(Math.max(cho, 1000), MOT_GIO);
  return 60 * 1000;
}

// Lay chu tu phan hoi. Tra { text } hoac { lyDo } khi khong co chu.
export function docPhanHoi(than) {
  const chan = than?.promptFeedback?.blockReason;
  if (chan) return { lyDo: `bi-chan:${chan}`, biChan: true };
  const ungVien = than?.candidates?.[0];
  if (!ungVien) return { lyDo: "khong-co-candidate" };
  const text = (ungVien.content?.parts ?? [])
    .filter((p) => typeof p?.text === "string" && !p.thought)
    .map((p) => p.text)
    .join("")
    .trim();
  if (text) return { text, ketThuc: ungVien.finishReason };
  const lyDo = String(ungVien.finishReason ?? "rong");
  return { lyDo, biChan: /SAFETY|PROHIBITED|BLOCKLIST|RECITATION|SPII/.test(lyDo) };
}

export function taoGemini({
  apiKey,
  models,
  fetch: goi = globalThis.fetch,
  now = Date.now, // dong ho cho bang nghi
  dongHo = Date.now, // dong ho do thoi gian da dung trong mot yeu cau
  ngu = (ms) => new Promise((r) => setTimeout(r, ms)),
  log = console,
  hanCho = 15_000, // han cho toi da cho mot lan goi
  tongHanCho = 27_000, // han cho ca yeu cau, de kip tra loi truoc maxDuration 30 giay cua Vercel
  duTruMoiModel = 6_000, // thoi gian de danh cho moi model con chua thu, de model cuoi luon co co hoi that
  nhietDo = 0.2,
  toiDaToken = 4096,
  mucSuyNghi = "", // vi du "low": gui thinkingConfig.thinkingLevel de model tra loi nhanh hon; rong = khong gui
}) {
  // ten model -> { den: thoi diem duoc goi lai (Infinity = den khi khoi dong lai), lyDo: "429" | "404" | "om" }
  // "om" = model dang truc trac (qua han cho, 500, 503): nghi ngan de cau hoi sau khong phai tra gia lai.
  const bangNghi = new Map();

  const khongNhanSuyNghi = new Set(); // model da tu choi thinkingConfig (400): cac lan sau khong gui nua

  const lyDoNghi = (model) => {
    const n = bangNghi.get(model);
    return n && n.den > now() ? n.lyDo : null;
  };
  const choNghi = (model, ms, lyDo) => bangNghi.set(model, { den: now() + ms, lyDo });

  // Model se thu, theo thu tu uu tien. Neu moi model deu nghi nhung co model chi nghi vi "om"
  // thi van thu cac model do (con hon la tu choi ngay).
  function modelDungDuoc() {
    const khoe = models.filter((m) => lyDoNghi(m) === null);
    return khoe.length ? khoe : models.filter((m) => lyDoNghi(m) === "om");
  }

  function modelHienTai() {
    return modelDungDuoc()[0] ?? null;
  }

  // Mot lan goi. Tra { ok, text } | { ok: false, ma, than, lyDo }
  async function goiMotLan(model, system, contents, hanChoLanNay = hanCho) {
    const guiSuyNghi = Boolean(mucSuyNghi) && !khongNhanSuyNghi.has(model);
    const generationConfig = { temperature: nhietDo, maxOutputTokens: toiDaToken };
    if (guiSuyNghi) generationConfig.thinkingConfig = { thinkingLevel: mucSuyNghi };
    let phanHoi;
    try {
      phanHoi = await goi(`${DIA_CHI}/${encodeURIComponent(model)}:generateContent`, {
        method: "POST",
        headers: { "content-type": "application/json", "x-goog-api-key": apiKey },
        body: JSON.stringify({
          systemInstruction: { parts: [{ text: system }] },
          contents,
          generationConfig,
        }),
        signal: AbortSignal.timeout(hanChoLanNay),
      });
    } catch (loi) {
      return { ok: false, ma: 0, lyDo: `loi-mang:${loi.name}`, quaHan: loi.name === "TimeoutError" };
    }
    let than = null;
    try {
      than = await phanHoi.json();
    } catch {
      /* than khong phai JSON */
    }
    if (!phanHoi.ok) return { ok: false, ma: phanHoi.status, than, lyDo: String(than?.error?.status ?? ""), guiSuyNghi };
    const kq = docPhanHoi(than);
    if (kq.text) return { ok: true, text: kq.text, usage: than?.usageMetadata ?? null };
    return { ok: false, ma: 200, lyDo: kq.lyDo, biChan: kq.biChan === true };
  }

  async function traLoi({ system, contents }) {
    if (!apiKey) throw new LoiModel("loi", "Chua cau hinh GEMINI_API_KEY");
    const batDau = dongHo();
    const conLai = () => tongHanCho - (dongHo() - batDau);
    const danhSach = modelDungDuoc();
    let coLoiKhac = false;

    for (const [i, model] of danhSach.entries()) {
      const conSau = danhSach.length - i - 1; // so model con chua thu sau model nay
      if (i > 0 && conLai() < 1500) {
        coLoiKhac = true; // het thoi gian, khong kip thu model nay
        log.warn(`[gemini] het thoi gian, khong kip thu ${model}`);
        break;
      }
      // Khong lan goi nao duoc an het phan thoi gian cua cac model dung sau.
      const hanLanNay = () => Math.max(1000, Math.min(hanCho, conLai() - duTruMoiModel * conSau));

      let kq = await goiMotLan(model, system, contents, hanLanNay());
      if (!kq.ok && kq.ma === 400 && kq.guiSuyNghi) {
        // Model nay khong nhan thinkingConfig: nho lai va goi lai khong kem no.
        khongNhanSuyNghi.add(model);
        log.warn(`[gemini] ${model}: loi 400 khi gui thinkingConfig, goi lai khong kem`);
        kq = await goiMotLan(model, system, contents, hanLanNay());
      }
      // Loi 500/503/mang: con model khac thi chuyen ngay; chi thu lai mot lan khi day la model cuoi.
      const loiTam = (k) => !k.ok && !k.quaHan && (k.ma === 0 || k.ma === 500 || k.ma === 503);
      if (loiTam(kq) && conSau === 0 && conLai() > 2500) {
        log.warn(`[gemini] ${model}: loi ${kq.ma || kq.lyDo}, la model cuoi nen thu lai mot lan`);
        await ngu(800);
        kq = await goiMotLan(model, system, contents, hanLanNay());
      }
      if (kq.ok) {
        if (bangNghi.get(model)?.lyDo === "om") bangNghi.delete(model); // da khoe lai
        return { text: kq.text, model, usage: kq.usage };
      }

      if (kq.biChan) {
        log.warn(`[gemini] ${model}: noi dung bi chan (${kq.lyDo})`);
        throw new LoiModel("bi-chan", `Gemini tu choi noi dung: ${kq.lyDo}`);
      }
      if (kq.ma === 429) {
        const nghi = thoiGianNghi429(kq.than);
        choNghi(model, nghi, "429");
        log.warn(`[gemini] chuyen model: ${model} het han muc (429), nghi ${Math.round(nghi / 1000)} giay`);
      } else if (kq.ma === 404) {
        choNghi(model, Infinity, "404");
        log.warn(`[gemini] chuyen model: ${model} khong ton tai (404), nghi den khi khoi dong lai`);
      } else if (kq.quaHan) {
        coLoiKhac = true;
        choNghi(model, NGHI_SAU_QUA_HAN, "om");
        log.warn(`[gemini] chuyen model: ${model} qua han cho, nghi ${NGHI_SAU_QUA_HAN / 1000} giay`);
      } else if (loiTam(kq)) {
        coLoiKhac = true;
        choNghi(model, NGHI_SAU_LOI_MAY_CHU, "om");
        log.warn(`[gemini] chuyen model: ${model} loi ${kq.ma || "mang"} ${kq.lyDo ?? ""}`.trimEnd() + `, nghi ${NGHI_SAU_LOI_MAY_CHU / 1000} giay`);
      } else {
        coLoiKhac = true;
        log.warn(`[gemini] chuyen model: ${model} loi ${kq.ma} ${kq.lyDo ?? ""}`.trimEnd());
      }
    }

    if (models.length > 0 && models.every((m) => lyDoNghi(m) === "404")) {
      log.error(`[gemini] danh sach model sai: moi model deu tra 404 (${models.join(", ")}). Sua GEMINI_MODELS.`);
      throw new LoiModel("cau-hinh-sai", "Moi model trong GEMINI_MODELS deu khong ton tai (404)");
    }
    if (!coLoiKhac) throw new LoiModel("het-han-muc", "Moi model deu dang nghi");
    throw new LoiModel("loi", "Khong model nao tra loi duoc");
  }

  return { traLoi, modelHienTai, ten: "gemini" };
}
