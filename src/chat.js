// Xu ly mot cau hoi: kiem tra dau vao, loc truoc video ung vien, ghep prompt + lich su, goi model, kiem link.
// Goi duoc truc tiep khong can HTTP (test/danh-gia.mjs dung cach nay).
// Khong giu trang thai: trinh duyet gui kem lich su hoi thoai moi lan (lichSu).
// lichSu la du lieu tu ben ngoai: chi dung lam chu hoi thoai, khong tin cho viec gi khac.

import { LoiModel } from "./gemini.js";
import { kiemLink } from "./kiem-link.js";
import { taoBoLoc } from "./loc-truoc.js";

export const THONG_BAO = {
  dauVaoSai: "Yêu cầu chưa đúng định dạng. Bạn tải lại trang rồi thử lại nhé.",
  cauHoiRong: "Bạn hãy nhập câu hỏi nhé.",
  cauHoiDai: (n) => `Câu hỏi dài quá, bạn viết gọn lại trong ${n} ký tự nhé.`,
  chuaCoDuLieu: "Chatbot chưa có danh sách video của kênh. Bạn thử lại sau ít phút nhé.",
  hetHanMuc: "Hiện có nhiều bạn hỏi quá nên mình tạm hết lượt trả lời. Bạn thử lại sau ít phút nhé.",
  cauHinhSai: "Chatbot đang được cài đặt sai danh sách model nên chưa trả lời được. Bạn báo giúp chủ kênh nhé.",
  loiModel: "Mình đang gặp trục trặc khi tìm video. Bạn thử lại sau một lát nhé.",
  biChan: "Mình chưa trả lời được câu này. Bạn thử hỏi lại theo cách khác, nói rõ lớp và dạng toán nhé.",
  khongTimThay: "Mình chưa tìm được video phù hợp trong kênh cho câu hỏi này. Bạn thử nói rõ hơn lớp mấy và dạng toán gì nhé.",
};

// Kiem tra lichSu chat che. Tra mang "contents" cho model, hoac null neu sai.
// Quy tac: mang toi da `toiDaMuc` muc; moi muc chi co vai ("user" | "model") va noiDung
// (chuoi khong rong, toi da `toiDaKyTu` ky tu); bat dau bang "user", xen ke, ket thuc bang "model".
export function docLichSu(lichSu, { toiDaMuc = 12, toiDaKyTu = 2000 } = {}) {
  if (lichSu === undefined || lichSu === null) return [];
  if (!Array.isArray(lichSu) || lichSu.length > toiDaMuc || lichSu.length % 2 !== 0) return null;
  const contents = [];
  for (const [i, muc] of lichSu.entries()) {
    if (!muc || typeof muc !== "object" || Array.isArray(muc)) return null;
    if (muc.vai !== (i % 2 === 0 ? "user" : "model")) return null;
    if (typeof muc.noiDung !== "string") return null;
    const noiDung = muc.noiDung.trim();
    if (!noiDung || [...noiDung].length > toiDaKyTu) return null;
    contents.push({ role: muc.vai, parts: [{ text: noiDung }] });
  }
  return contents;
}

// Tra { ma, than, thongTin? }. `than` la thu gui cho trinh duyet; `thongTin` chi dung noi bo va
// khong duoc gui ra ngoai: { model, cheDo, lop, soUngVien, usage (usageMetadata cua Gemini), daXoa (link bi xoa) }.
export function taoChat({
  model,
  layDuLieu,
  layPrompt,
  cheDo = "loc",
  soUngVien = 300,
  toiDaKyTu = 1000,
  toiDaMucLichSu = 12,
  toiDaKyTuLichSu = 2000,
  log = console,
}) {
  const boLoc = new WeakMap(); // du lieu -> bo loc (trong so tinh mot lan)

  function chonVideo(duLieu, hoi, truoc) {
    if (cheDo === "tat-ca") return { videos: duLieu.videos, lop: null };
    if (!boLoc.has(duLieu)) boLoc.set(duLieu, taoBoLoc(duLieu.videos));
    const cauTruoc = truoc.filter((c) => c.role === "user").map((c) => c.parts[0].text);
    return boLoc.get(duLieu).chon(hoi, { cauTruoc, soUngVien });
  }

  // choPhep (tuy chon): ham duoc goi SAU khi dau vao hop le va TRUOC khi goi model (vi du de tinh gioi han
  // theo IP). Neu no tra ve { ma, than } thi dung lai va tra ve luon gia tri do.
  return async function xuLy(yeuCau, { choPhep } = {}) {
    const sai = { ma: 400, than: { loi: THONG_BAO.dauVaoSai } };
    if (!yeuCau || typeof yeuCau !== "object" || Array.isArray(yeuCau)) return sai;
    const { cauHoi } = yeuCau;
    if (typeof cauHoi !== "string") return sai;
    const hoi = cauHoi.trim();
    if (!hoi) return { ma: 400, than: { loi: THONG_BAO.cauHoiRong } };
    if ([...hoi].length > toiDaKyTu) return { ma: 400, than: { loi: THONG_BAO.cauHoiDai(toiDaKyTu) } };
    const truoc = docLichSu(yeuCau.lichSu, { toiDaMuc: toiDaMucLichSu, toiDaKyTu: toiDaKyTuLichSu });
    if (truoc === null) return sai;

    const duLieu = layDuLieu();
    if (!duLieu) return { ma: 503, than: { loi: THONG_BAO.chuaCoDuLieu } };

    const tuChoi = choPhep?.();
    if (tuChoi) return tuChoi;

    const contents = [...truoc, { role: "user", parts: [{ text: hoi }] }];
    const ungVien = chonVideo(duLieu, hoi, truoc);
    const chung = { cheDo, lop: ungVien.lop, soUngVien: ungVien.videos.length };
    let kq;
    try {
      kq = await model.traLoi({ system: layPrompt(duLieu, ungVien.videos, cheDo), contents });
    } catch (loi) {
      if (loi instanceof LoiModel && loi.loai === "het-han-muc") return { ma: 429, than: { loi: THONG_BAO.hetHanMuc }, thongTin: { ...chung, hetHanMuc: true } };
      if (loi instanceof LoiModel && loi.loai === "bi-chan") {
        return { ma: 200, than: { traLoi: THONG_BAO.biChan, videos: [] }, thongTin: { ...chung, model: null, usage: null, daXoa: [] } };
      }
      if (loi instanceof LoiModel && loi.loai === "cau-hinh-sai") return { ma: 502, than: { loi: THONG_BAO.cauHinhSai }, thongTin: chung };
      log.error(`[chat] loi model: ${loi?.message ?? loi}`);
      return { ma: 502, than: { loi: THONG_BAO.loiModel }, thongTin: chung };
    }

    // Kiem link voi TOAN BO id cua kenh, khong chi cac ung vien.
    // Model doi khi chep ca "ma video | " tu danh sach vao dau dong ten video: bo phan ma di.
    // Neu ca dong chi la mot ma video co that thi thay bang ten video.
    const sach = kq.text
      .replace(/^([ \t]*(?:[-*•]\s+|\d+[.)]\s+)?)[\w-]{11}\s*\|\s*/gm, "$1")
      .replace(/^([ \t]*(?:[-*•]\s+|\d+[.)]\s+)?)([\w-]{11})[ \t]*$/gm, (dong, dau, id) =>
        duLieu.idVideo.has(id) ? dau + duLieu.idVideo.get(id).ten : dong,
      );
    const kiem = kiemLink(sach, duLieu);
    if (kiem.daXoa.length > 0) log.warn(`[chat] xoa ${kiem.daXoa.length} link khong co trong du lieu (model ${kq.model}): ${kiem.daXoa.join(" ")}`);
    const boHet = kiem.daXoa.length > 0 && kiem.soLinkGiu === 0;
    const traLoi = boHet || !kiem.vanBan ? THONG_BAO.khongTimThay : kiem.vanBan;

    return { ma: 200, than: { traLoi, videos: boHet ? [] : kiem.videos }, thongTin: { ...chung, model: kq.model, usage: kq.usage ?? null, daXoa: kiem.daXoa } };
  };
}
