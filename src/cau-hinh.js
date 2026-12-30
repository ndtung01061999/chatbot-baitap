// Doc cau hinh tu bien moi truong. Khong bao gio in API key ra log.
// Tren Vercel bien moi truong dat trong dashboard; chay o may thi server.mjs nap .env truoc.

import { existsSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

// Thu muc goc cua du an: noi co prompts/system.md. Thu theo vi tri file nay truoc,
// roi process.cwd() (trong ham Vercel, file kem theo nam duoi thu muc lam viec).
function timThuMucGoc() {
  const ungVien = [join(dirname(fileURLToPath(import.meta.url)), ".."), process.cwd()];
  return ungVien.find((d) => existsSync(join(d, "prompts", "system.md"))) ?? ungVien[0];
}
export const THU_MUC_GOC = timThuMucGoc();

// Ban lite nhanh va co han muc mien phi rong hon nen dung truoc.
const MODEL_MAC_DINH = ["gemini-flash-lite-latest", "gemini-flash-latest"];

// Chi dung khi chay o may (server.mjs, test/danh-gia.mjs). Bien da co san thi duoc giu nguyen.
export function napEnv(duongDan = join(THU_MUC_GOC, ".env")) {
  try {
    process.loadEnvFile(duongDan);
  } catch (loi) {
    if (loi.code !== "ENOENT") throw loi;
  }
}

function soNguyenDuong(giaTri, macDinh) {
  const so = Number(giaTri);
  return Number.isInteger(so) && so > 0 ? so : macDinh;
}

export function docCauHinh(env = process.env) {
  const models = String(env.GEMINI_MODELS ?? "")
    .split(",")
    .map((m) => m.trim())
    .filter(Boolean);
  return {
    cong: soNguyenDuong(env.PORT, 3000),
    host: env.HOST || "127.0.0.1",
    apiKey: (env.GEMINI_API_KEY ?? "").trim(),
    models: models.length ? models : MODEL_MAC_DINH,
    modelGia: env.MODEL_GIA === "1",
    gioiHanPhut: soNguyenDuong(env.GIOI_HAN_PHUT, 10),
    gioiHanNgay: soNguyenDuong(env.GIOI_HAN_NGAY, 60),
    // "loc": moi cau hoi chi gui cac video ung vien (src/loc-truoc.js); "tat-ca": gui ca danh sach.
    cheDoDanhSach: env.CHE_DO_DANH_SACH === "tat-ca" ? "tat-ca" : "loc",
    soUngVien: soNguyenDuong(env.SO_UNG_VIEN, 300),
    mucSuyNghi: (env.MUC_SUY_NGHI ?? "").trim(), // tuy chon, vi du "low": gui thinkingConfig.thinkingLevel
    thuMucData: join(THU_MUC_GOC, "data"),
    thuMucPublic: join(THU_MUC_GOC, "public"),
    filePrompt: join(THU_MUC_GOC, "prompts", "system.md"),
    toiDaKyTuCauHoi: 1000,
    toiDaByteThan: 64 * 1024, // du cho 12 muc lich su x 2000 ky tu tieng Viet
    toiDaMucLichSu: 12, // 6 luot hoi dap
    toiDaKyTuLichSu: 2000,
  };
}
