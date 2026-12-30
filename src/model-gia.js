// Model gia lap: cung giao dien voi src/gemini.js nhung khong goi mang.
// Mac dinh: tim video trong system prompt co nhieu tu trung voi cau hoi nhat.
// Test co the truyen ham traLoi rieng de dung cau tra loi tuy y.

import { LoiModel } from "./gemini.js";

export function boDau(chu) {
  return String(chu)
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/đ/g, "d")
    .replace(/Đ/g, "D")
    .toLowerCase();
}

function tachTu(chu) {
  return boDau(chu).split(/[^a-z0-9]+/).filter((t) => t.length > 1 || /\d/.test(t));
}

// Doc lai cac dong "ma video | ten" tu system prompt.
export function videoTrongPrompt(system) {
  const ds = [];
  for (const dong of String(system).split("\n")) {
    const m = dong.match(/^([\w-]{11}) \| (.+)$/);
    if (m) ds.push({ id: m[1], ten: m[2] });
  }
  return ds;
}

export function traLoiMacDinh({ system, contents }) {
  const cauHoi = contents.at(-1)?.parts?.[0]?.text ?? "";
  const tuHoi = new Set(tachTu(cauHoi));
  const xepHang = videoTrongPrompt(system)
    .map((v) => ({ v, diem: tachTu(v.ten).filter((t) => tuHoi.has(t)).length }))
    .filter((x) => x.diem > 0)
    .sort((a, b) => b.diem - a.diem)
    .slice(0, 3);
  if (xepHang.length === 0) return "Kênh chưa có video cho dạng này. Bạn thử nói rõ lớp và dạng toán nhé.";
  const dong = ["Mình tìm được video này cho bạn:"];
  for (const { v } of xepHang) dong.push("", v.ten, `https://youtu.be/${v.id}`, "Video này giải dạng bài bạn đang hỏi.");
  return dong.join("\n");
}

// traLoi: chuoi co dinh, hoac ham ({ system, contents }) -> chuoi (duoc phep nem LoiModel).
export function taoModelGia({ traLoi = traLoiMacDinh, ten = "model-gia" } = {}) {
  const lichSuGoi = [];
  return {
    ten,
    lichSuGoi,
    modelHienTai: () => ten,
    async traLoi(yeuCau) {
      lichSuGoi.push(yeuCau);
      const text = typeof traLoi === "function" ? await traLoi(yeuCau) : traLoi;
      if (typeof text !== "string" || !text.trim()) throw new LoiModel("loi", "Model gia tra ve rong");
      return { text, model: ten, usage: null };
    },
  };
}
