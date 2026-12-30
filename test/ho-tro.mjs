// Tien ich dung chung cho test. Khong doc .env, khong dung data/ that.

import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { docCauHinh } from "../src/cau-hinh.js";

export const THU_MUC_TEST = dirname(fileURLToPath(import.meta.url));
export const THU_MUC_MAU = join(THU_MUC_TEST, "du-lieu-mau");
export const KHOA_GIA = "KHOA-GIA-KHONG-DUOC-LO-RA-123";

export const logCam = { log() {}, warn() {}, error() {} };

export function logGhi() {
  const dong = [];
  const ghi = (...a) => dong.push(a.join(" "));
  return { dong, log: ghi, warn: ghi, error: ghi };
}

export function cauHinhTest(them = {}) {
  return { ...docCauHinh({ GEMINI_API_KEY: KHOA_GIA, GEMINI_MODELS: "m1,m2" }), thuMucData: THU_MUC_MAU, ...them };
}

// Phan hoi gia cua fetch
export function phanHoi(ma, than) {
  return { ok: ma >= 200 && ma < 300, status: ma, json: async () => than };
}
export const thanOk = (chu) => ({ candidates: [{ content: { parts: [{ text: chu }] }, finishReason: "STOP" }] });
