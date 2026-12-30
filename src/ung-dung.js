// Ghep cac phan thanh hai ham xu ly HTTP dung chung cho Vercel (api/*.js) va server.mjs o may.
// Chi dung API cua Node (req, res), khong dung tien ich rieng cua Vercel, de hai noi chay y het nhau.
//
// LUU Y VE VERCEL: moi ham serverless co the chay tren nhieu ban sao, va ban sao bi xoa khi nguoi.
// Bang gioi han theo IP va bang "model dang nghi" chi nam trong RAM cua tung ban sao, nen
// chi la "co gang het muc" (best effort), khong phai gioi han chac chan.

import { docCauHinh } from "./cau-hinh.js";
import { taoKhoDuLieu } from "./du-lieu.js";
import { taoBoPrompt } from "./prompt.js";
import { taoGemini } from "./gemini.js";
import { taoModelGia } from "./model-gia.js";
import { taoGioiHan } from "./gioi-han.js";
import { taoChat } from "./chat.js";

export const THONG_BAO_HTTP = {
  saiPhuongThuc: "Phương thức không được hỗ trợ.",
  thanQuaLon: "Nội dung gửi lên dài quá. Bạn viết gọn lại nhé.",
  jsonSai: "Yêu cầu chưa đúng định dạng. Bạn tải lại trang rồi thử lại nhé.",
  quaNhanhPhut: "Bạn hỏi hơi nhanh. Chờ khoảng một phút rồi hỏi tiếp nhé.",
  quaNhieuNgay: "Hôm nay bạn đã hỏi hết số lượt. Mai bạn quay lại nhé.",
  chuaCoDuLieu: "Chatbot chưa có danh sách video của kênh.",
  loiMayChu: "Máy chủ gặp lỗi. Bạn thử lại sau nhé.",
};

export function guiJson(res, ma, than, dauThem = {}) {
  const chu = JSON.stringify(than);
  res.writeHead(ma, {
    "content-type": "application/json; charset=utf-8",
    "content-length": Buffer.byteLength(chu),
    "cache-control": "no-store",
    "x-content-type-options": "nosniff",
    ...dauThem,
  });
  res.end(chu);
}

const QUA_LON = Symbol("qua-lon");
const JSON_SAI = Symbol("json-sai");

const HAN_DOC_THAN = 5000; // khong cho than yeu cau qua 5 giay

function docLuong(req, toiDa) {
  return new Promise((xongGoc, hong) => {
    const hen = setTimeout(() => xongGoc(JSON_SAI), HAN_DOC_THAN);
    const xong = (giaTri) => {
      clearTimeout(hen);
      xongGoc(giaTri);
    };
    const manh = [];
    let tong = 0;
    let vuot = false;
    req.on("data", (m) => {
      if (vuot) return;
      tong += m.length;
      if (tong > toiDa) {
        vuot = true;
        xong(QUA_LON);
        return;
      }
      manh.push(m);
    });
    req.on("end", () => !vuot && xong(Buffer.concat(manh).toString("utf8")));
    req.on("error", (loi) => {
      clearTimeout(hen);
      hong(loi);
    });
  });
}

// Luong da doc het / da dong / khong phai luong: khong con gi de cho.
function luongDaHet(req) {
  return typeof req.on !== "function" || req.readable !== true || req.readableEnded === true || req.destroyed === true;
}

// Lay than yeu cau da phan tich JSON, toi da `toiDa` byte.
// Tren Vercel req.body thuong da duoc phan tich san (object), cung co the la chuoi hoac Buffer;
// o may thi than con nam trong luong chua doc. Tra gia tri JSON, QUA_LON hoac JSON_SAI.
export async function docThanJson(req, toiDa) {
  const khai = Number(req.headers?.["content-length"]);
  if (Number.isFinite(khai) && khai > toiDa) return QUA_LON;

  let than;
  try {
    than = req.body; // tren Vercel, getter nay nem loi neu JSON hong
  } catch {
    return JSON_SAI;
  }
  if (than === undefined) {
    if (luongDaHet(req)) return JSON_SAI; // khong co than va khong con gi de doc: coi nhu than rong
    than = await docLuong(req, toiDa);
  }
  if (than === QUA_LON || than === JSON_SAI) return than;
  if (Buffer.isBuffer(than)) than = than.toString("utf8");
  if (typeof than === "string") {
    if (Buffer.byteLength(than) > toiDa) return QUA_LON;
    try {
      return JSON.parse(than);
    } catch {
      return JSON_SAI;
    }
  }
  // Da la gia tri JSON: do lai kich thuoc vi khong chac header content-length co mat.
  let chu;
  try {
    chu = JSON.stringify(than);
  } catch {
    return JSON_SAI;
  }
  if (chu === undefined) return JSON_SAI;
  return Buffer.byteLength(chu) > toiDa ? QUA_LON : than;
}

// IP nguoi hoi: muc dau cua x-forwarded-for (Vercel dat header nay), khong co thi lay dia chi socket.
// Chay o may khong qua proxy thi header nay do nguoi goi tu dat duoc, nen chi la co gang het muc.
export function ipNguoiHoi(req) {
  const xff = req.headers?.["x-forwarded-for"];
  const dau = String(Array.isArray(xff) ? xff[0] : xff ?? "").split(",")[0].trim();
  return (dau || req.socket?.remoteAddress || "khong-ro").slice(0, 64);
}

// Moi phu thuoc deu truyen vao duoc de test.
export function taoUngDung({ cauHinh = docCauHinh(), model, khoDuLieu, gioiHan, log = console } = {}) {
  if (!model) {
    if (cauHinh.modelGia) {
      model = taoModelGia();
      log.log("[ung-dung] MODEL_GIA=1: dung model gia lap, khong goi Gemini");
    } else {
      if (!cauHinh.apiKey) log.warn("[ung-dung] chua co GEMINI_API_KEY: /api/chat se bao loi");
      model = taoGemini({ apiKey: cauHinh.apiKey, models: cauHinh.models, mucSuyNghi: cauHinh.mucSuyNghi, log });
    }
  }
  khoDuLieu ??= taoKhoDuLieu(cauHinh.thuMucData, { log });
  gioiHan ??= taoGioiHan({ moiPhut: cauHinh.gioiHanPhut, moiNgay: cauHinh.gioiHanNgay });
  const layPrompt = taoBoPrompt(cauHinh.filePrompt);
  const chat = taoChat({
    model,
    layDuLieu: khoDuLieu.lay,
    layPrompt,
    cheDo: cauHinh.cheDoDanhSach,
    soUngVien: cauHinh.soUngVien,
    toiDaKyTu: cauHinh.toiDaKyTuCauHoi,
    toiDaMucLichSu: cauHinh.toiDaMucLichSu,
    toiDaKyTuLichSu: cauHinh.toiDaKyTuLichSu,
    log,
  });

  const boc = (ham) => async (req, res) => {
    try {
      await ham(req, res);
    } catch (loi) {
      log.error(`[ung-dung] loi khong mong doi: ${loi?.stack ?? loi}`);
      if (!res.headersSent) guiJson(res, 500, { loi: THONG_BAO_HTTP.loiMayChu });
      else res.end();
    }
  };

  const xuLyChat = boc(async (req, res) => {
    if (req.method !== "POST") return guiJson(res, 405, { loi: THONG_BAO_HTTP.saiPhuongThuc }, { allow: "POST" });
    const yeuCau = await docThanJson(req, cauHinh.toiDaByteThan);
    if (yeuCau === QUA_LON) return guiJson(res, 400, { loi: THONG_BAO_HTTP.thanQuaLon }, { connection: "close" });
    if (yeuCau === JSON_SAI) return guiJson(res, 400, { loi: THONG_BAO_HTTP.jsonSai });

    // Chi tinh vao gioi han nhung yeu cau hop le sap goi model: yeu cau sai khong lam khoa nguoi hoi.
    const choPhep = () => {
      gioiHan.don();
      const duoc = gioiHan.kiemTra(ipNguoiHoi(req));
      if (duoc.duocPhep) return null;
      return { ma: 429, than: { loi: duoc.lyDo === "ngay" ? THONG_BAO_HTTP.quaNhieuNgay : THONG_BAO_HTTP.quaNhanhPhut } };
    };
    const kq = await chat(yeuCau, { choPhep });
    return guiJson(res, kq.ma, kq.than); // khong gui kq.thongTin ra ngoai
  });

  const xuLySucKhoe = boc(async (req, res) => {
    if (req.method !== "GET") return guiJson(res, 405, { loi: THONG_BAO_HTTP.saiPhuongThuc }, { allow: "GET" });
    const duLieu = khoDuLieu.lay();
    if (!duLieu) return guiJson(res, 503, { ok: false, soVideo: 0, model: model.modelHienTai(), loi: THONG_BAO_HTTP.chuaCoDuLieu });
    return guiJson(res, 200, { ok: true, soVideo: duLieu.videos.length, model: model.modelHienTai() });
  });

  return { xuLyChat, xuLySucKhoe, chat, model, cauHinh, khoDuLieu };
}

// Ban dung chung cho api/*.js: tao mot lan cho moi tien trinh (moi ban sao am cua ham Vercel).
let macDinh = null;
export function ungDungMacDinh() {
  return (macDinh ??= taoUngDung());
}
