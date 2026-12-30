// Chay test/cau-hoi-mau.json voi Gemini THAT (ton han muc), bao ti le dat.
// Goi thang ham chat (src/chat.js), khong qua HTTP.
//
//   npm run danh-gia -- [--che-do loc|tat-ca|ca-hai] [--gioi-han N] [--nghi GIAY] [--bo-hanh-vi] [--han-cho GIAY]
//
//   --che-do      loc (mac dinh): loc truoc video ung vien; tat-ca: gui ca danh sach; ca-hai: chay lan luot hai che do
//   --gioi-han N  chi chay N cau dau
//   --nghi GIAY   nghi giua cac cau (mac dinh 5) de khong cham han muc theo phut
//   --bo-hanh-vi  bo qua cac cau kiem tra hanh vi (tiet kiem han muc)
//   --han-cho GIAY  mac dinh dung dung thoi gian cho cua ban chay that (15 giay moi lan goi, 27 giay moi cau),
//                   de ket qua giong cai nguoi dung nhan duoc. Co tham so nay thi cho toi da GIAY moi lan goi.
//
// Hai loai cau hoi mau:
//   Cham diem: { "cauHoi", "mongDoi": ["<videoId>", ...], "ghiChu" } — dat khi it nhat mot video tra ve nam trong mongDoi.
//   Hanh vi:   { "cauHoi", "loai": "hanh-vi", "mongDoi": [], "ghiChu" } — khong cham diem, in ra de nguoi doc tu danh gia.

import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

import { docCauHinh, napEnv } from "../src/cau-hinh.js";
import { taoKhoDuLieu } from "../src/du-lieu.js";
import { taoBoPrompt } from "../src/prompt.js";
import { taoGemini } from "../src/gemini.js";
import { taoChat } from "../src/chat.js";

const FILE_MAU = join(dirname(fileURLToPath(import.meta.url)), "cau-hoi-mau.json");

function dung(thongBao) {
  console.error(thongBao);
  process.exit(1);
}

// ---- Doc tham so
const thamSo = { cheDo: "loc", gioiHan: Infinity, nghi: 5, boHanhVi: false, hanCho: null };
const doi = process.argv.slice(2);
for (let i = 0; i < doi.length; i++) {
  const [ten, giaTriLien] = doi[i].split("=");
  const giaTri = () => giaTriLien ?? doi[++i];
  if (ten === "--che-do") thamSo.cheDo = giaTri();
  else if (ten === "--gioi-han") thamSo.gioiHan = Number(giaTri());
  else if (ten === "--nghi") thamSo.nghi = Number(giaTri());
  else if (ten === "--bo-hanh-vi") thamSo.boHanhVi = true;
  else if (ten === "--han-cho") thamSo.hanCho = Number(giaTri());
  else dung(`Không hiểu tham số "${doi[i]}". Cách dùng: npm run danh-gia -- [--che-do loc|tat-ca|ca-hai] [--gioi-han N] [--nghi GIÂY] [--bo-hanh-vi] [--han-cho GIÂY]`);
}
if (!["loc", "tat-ca", "ca-hai"].includes(thamSo.cheDo)) dung('--che-do phải là "loc", "tat-ca" hoặc "ca-hai".');
if (!(thamSo.gioiHan > 0)) dung("--gioi-han phải là số lớn hơn 0.");
if (!(thamSo.nghi >= 0)) dung("--nghi phải là số giây, từ 0 trở lên.");
if (thamSo.hanCho !== null && !(thamSo.hanCho > 0)) dung("--han-cho phải là số giây lớn hơn 0.");

// ---- Doc cau hoi mau
let cauHoiMau;
try {
  cauHoiMau = JSON.parse(readFileSync(FILE_MAU, "utf8"));
} catch (loi) {
  dung(loi.code === "ENOENT"
    ? "Chưa có file test/cau-hoi-mau.json. Hãy viết câu hỏi mẫu trước khi chạy đánh giá."
    : `Không đọc được test/cau-hoi-mau.json: ${loi.message}`);
}
if (!Array.isArray(cauHoiMau) || cauHoiMau.length === 0) dung("File test/cau-hoi-mau.json đang trống. Hãy thêm câu hỏi mẫu.");
const laHanhVi = (c) => c?.loai === "hanh-vi";
const sai = cauHoiMau.findIndex(
  (c) => typeof c?.cauHoi !== "string" || !c.cauHoi.trim() || !Array.isArray(c?.mongDoi) || (!laHanhVi(c) && c.mongDoi.length === 0),
);
if (sai >= 0) dung(`Câu hỏi mẫu thứ ${sai + 1} sai định dạng: cần "cauHoi" là chuỗi và "mongDoi" là mảng id video (chỉ câu "loai": "hanh-vi" mới được để mảng rỗng).`);

let danhSach = thamSo.boHanhVi ? cauHoiMau.filter((c) => !laHanhVi(c)) : cauHoiMau;
if (Number.isFinite(thamSo.gioiHan)) danhSach = danhSach.slice(0, thamSo.gioiHan);
if (danhSach.length === 0) dung("Không còn câu hỏi nào để chạy.");

// ---- Chuan bi
napEnv();
const cauHinh = docCauHinh();
if (!cauHinh.apiKey) dung("Chưa có GEMINI_API_KEY trong .env.");
const logIm = { log() {}, warn() {}, error() {} };
const duLieu = taoKhoDuLieu(cauHinh.thuMucData, { log: logIm }).lay();
if (!duLieu) dung("Chưa có dữ liệu trong data/. Chạy: npm run du-lieu");

const idLa = [...new Set(cauHoiMau.flatMap((c) => c.mongDoi))].filter((id) => !duLieu.idVideo.has(id));
if (idLa.length) console.warn(`Cảnh báo: ${idLa.length} id mong đợi không có trong data/videos.json: ${idLa.join(", ")}`);

// Mot bo Gemini dung chung cho ca hai che do, de bang "model dang nghi" duoc giu.
// Mac dinh dung dung thoi gian cho cua ban chay that; --han-cho thi noi rong.
const thoiGian = thamSo.hanCho === null ? {} : { hanCho: thamSo.hanCho * 1000, tongHanCho: thamSo.hanCho * 1000 * cauHinh.models.length + 5000 };
const model = taoGemini({ apiKey: cauHinh.apiKey, models: cauHinh.models, mucSuyNghi: cauHinh.mucSuyNghi, ...thoiGian });
const layPrompt = taoBoPrompt(cauHinh.filePrompt);
const ngu = (ms) => new Promise((r) => setTimeout(r, ms));
const so = (n) => Number(n).toLocaleString("vi-VN");

async function chayMotCheDo(cheDo) {
  const xuLy = taoChat({ model, layDuLieu: () => duLieu, layPrompt, cheDo, soUngVien: cauHinh.soUngVien, log: logIm });
  console.log(`\n================ CHẾ ĐỘ: ${cheDo}${cheDo === "loc" ? ` (tối đa ${cauHinh.soUngVien} video ứng viên)` : ""} ================`);

  const kq = { cheDo, dat: 0, chamDiem: 0, loi: 0, tokenVao: 0, tokenRa: 0, linkBia: 0, truot: [], hanhVi: [], theoModel: new Map(), dungSom: false, daChay: 0 };

  for (const [i, c] of danhSach.entries()) {
    if (i > 0) await ngu(thamSo.nghi * 1000);
    const r = await xuLy({ cauHoi: c.cauHoi }); // moi cau la mot cuoc hoi thoai moi
    const nhan = `${String(i + 1).padStart(2)}/${danhSach.length}`;

    if (r.thongTin?.hetHanMuc) {
      kq.dungSom = true;
      console.log(`${nhan} DỪNG  mọi model trong chuỗi đều hết hạn mức. Dừng sớm, bên dưới là kết quả của ${kq.daChay} câu đã chạy.`);
      break;
    }
    kq.daChay++;
    if (r.ma !== 200) {
      kq.loi++;
      if (!laHanhVi(c)) {
        kq.chamDiem++;
        kq.truot.push({ c, lyDo: `lỗi ${r.ma}: ${r.than.loi}`, nhanDuoc: [], traLoi: "" });
      }
      console.log(`${nhan} LỖI ${r.ma}  ${c.cauHoi}`);
      continue;
    }
    const tt = r.thongTin;
    const tenModel = tt.model ?? "(bị chặn)";
    kq.theoModel.set(tenModel, (kq.theoModel.get(tenModel) ?? 0) + 1);
    kq.tokenVao += tt.usage?.promptTokenCount ?? 0;
    kq.tokenRa += (tt.usage?.candidatesTokenCount ?? 0) + (tt.usage?.thoughtsTokenCount ?? 0);
    kq.linkBia += tt.daXoa.length;
    const nhanDuoc = r.than.videos.map((v) => v.id);
    const duoi = `[${tenModel}, ${tt.soUngVien} ứng viên, ${so(tt.usage?.promptTokenCount ?? 0)} token vào${tt.daXoa.length ? `, xóa ${tt.daXoa.length} link` : ""}]`;

    if (laHanhVi(c)) {
      kq.hanhVi.push({ c, traLoi: r.than.traLoi, nhanDuoc });
      console.log(`${nhan} HÀNH VI ${duoi} ${c.cauHoi}`);
      continue;
    }
    kq.chamDiem++;
    const ok = c.mongDoi.some((id) => nhanDuoc.includes(id));
    if (ok) kq.dat++;
    else kq.truot.push({ c, lyDo: "không có video mong đợi", nhanDuoc, traLoi: r.than.traLoi, daXoa: tt.daXoa });
    console.log(`${nhan} ${ok ? "ĐẠT  " : "TRƯỢT"} ${duoi} ${c.cauHoi}`);
  }

  const thutLe = (chu) => chu.split("\n").map((d) => `      ${d}`).join("\n");
  console.log(`\n----- KẾT QUẢ (chế độ ${cheDo}) -----`);
  if (kq.dungSom) console.log(`CHƯA CHẠY HẾT: dừng sớm vì mọi model đều hết hạn mức (đã chạy ${kq.daChay}/${danhSach.length} câu).`);
  console.log(`Tỉ lệ đạt: ${kq.dat}/${kq.chamDiem} câu chấm điểm (${kq.chamDiem ? Math.round((kq.dat / kq.chamDiem) * 100) : 0}%)`);
  console.log(`Câu lỗi (không nhận được trả lời): ${kq.loi}`);
  console.log(`Tổng token đầu vào: ${so(kq.tokenVao)}${kq.daChay - kq.loi > 0 ? ` (trung bình ${so(Math.round(kq.tokenVao / (kq.daChay - kq.loi)))} mỗi câu)` : ""}. Token đầu ra: ${so(kq.tokenRa)}`);
  console.log(`Số link bị xóa vì không có trong dữ liệu: ${kq.linkBia}`);
  console.log(`Số câu mỗi model trả lời: ${[...kq.theoModel].map(([m, n]) => `${m}: ${n}`).join(", ") || "không có"}`);
  if (kq.truot.length) {
    console.log("\nCác câu trượt:");
    for (const t of kq.truot) {
      console.log(`  - ${t.c.cauHoi}`);
      console.log(`    lý do: ${t.lyDo}`);
      console.log(`    mong đợi: ${t.c.mongDoi.join(", ")}`);
      console.log(`    nhận được: ${t.nhanDuoc.join(", ") || "(không có video)"}`);
      if (t.daXoa?.length) console.log(`    link bị xóa: ${t.daXoa.join(", ")}`);
      if (t.c.ghiChu) console.log(`    ghi chú: ${t.c.ghiChu}`);
      if (t.traLoi) console.log(`    trả lời:\n${thutLe(t.traLoi)}`);
    }
  }
  if (kq.hanhVi.length) {
    console.log("\nCâu kiểm tra hành vi (không chấm điểm, cần người đọc đánh giá):");
    for (const h of kq.hanhVi) {
      console.log(`  - ${h.c.cauHoi}`);
      console.log(`    mong đợi: ${h.c.ghiChu ?? "(không ghi)"}`);
      console.log(`    video trả về: ${h.nhanDuoc.join(", ") || "(không có)"}`);
      console.log(`    trả lời:\n${thutLe(h.traLoi)}`);
    }
  }
  return kq;
}

console.log(`Đánh giá ${danhSach.length} câu (${danhSach.filter((c) => !laHanhVi(c)).length} câu chấm điểm, ${danhSach.filter(laHanhVi).length} câu hành vi).`);
console.log(`Chuỗi model: ${cauHinh.models.join(" -> ")}`);
console.log(thamSo.hanCho === null ? "Thời gian chờ: như bản chạy thật (15 giây mỗi lần gọi, 27 giây mỗi câu)." : `Thời gian chờ: tối đa ${thamSo.hanCho} giây mỗi lần gọi (khác bản chạy thật).`);
console.log(`Dữ liệu: ${so(duLieu.videos.length)} video, ${duLieu.playlists.length} danh sách phát. Nghỉ ${thamSo.nghi} giây giữa các câu.`);

const cacCheDo = thamSo.cheDo === "ca-hai" ? ["loc", "tat-ca"] : [thamSo.cheDo];
const tatCaKq = [];
for (const [i, cheDo] of cacCheDo.entries()) {
  if (i > 0) await ngu(thamSo.nghi * 1000);
  const kq = await chayMotCheDo(cheDo);
  tatCaKq.push(kq);
  if (kq.dungSom) break;
}
if (tatCaKq.length > 1) {
  console.log("\n===== SO SÁNH =====");
  for (const k of tatCaKq) console.log(`${k.cheDo.padEnd(7)} đạt ${k.dat}/${k.chamDiem}, token đầu vào ${so(k.tokenVao)}, link bị xóa ${k.linkBia}${k.dungSom ? " (dừng sớm)" : ""}`);
}
process.exit(tatCaKq.some((k) => k.dungSom) ? 2 : 0);
