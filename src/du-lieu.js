// Doc data/videos.json va data/playlists.json, dung danh sach dang chu cho prompt
// va cac bang tra id hop le (dung de kiem link: luon la TOAN BO video va danh sach phat).

import { readFileSync, statSync } from "node:fs";
import { join } from "node:path";

function motDong(chu) {
  return String(chu ?? "").replace(/\s+/g, " ").trim();
}

function soSanhLop(a, b) {
  if (a === b) return 0;
  if (a === null) return 1;
  if (b === null) return -1;
  return a - b;
}

// Tong quan co dinh: moi danh sach phat mot dong "lop | ten | link | so video".
export function dungTongQuan(playlists) {
  const dong = ["# Danh sách phát của kênh (mỗi dòng: lớp | tên | link | số video)"];
  for (const p of [...playlists].sort((a, b) => soSanhLop(a.lop ?? null, b.lop ?? null))) {
    dong.push(`${p.lop ?? "?"} | ${motDong(p.ten)} | ${p.link} | ${p.soVideo ?? "?"}`);
  }
  return dong.join("\n");
}

// Cac dong video "ma | ten", nhom theo lop roi theo chu de de tiet kiem chu.
export function dungDongVideo(videos) {
  const dong = [];
  const nhom = new Map(); // "lop\u0000chuDe" -> { lop, chuDe, videos }
  for (const v of videos) {
    const lop = v.lop ?? null;
    const chuDe = motDong(v.chuDe?.[0]) || "Chưa xếp chủ đề";
    const khoa = `${lop}\u0000${chuDe}`;
    if (!nhom.has(khoa)) nhom.set(khoa, { lop, chuDe, videos: [] });
    nhom.get(khoa).videos.push(v);
  }
  const cacNhom = [...nhom.values()].sort((a, b) => soSanhLop(a.lop, b.lop));
  for (const n of cacNhom) {
    dong.push(`## ${n.lop === null ? "Chưa rõ lớp" : `Lớp ${n.lop}`} — ${n.chuDe}`);
    for (const v of n.videos) dong.push(`${v.id} | ${motDong(v.ten)}`);
    dong.push("");
  }
  return dong.join("\n").trimEnd();
}

export function dungDuLieu(videos, playlists) {
  if (!Array.isArray(videos) || !Array.isArray(playlists)) throw new Error("Du lieu phai la mang JSON");
  const sach = videos.filter((v) => v && typeof v.id === "string" && typeof v.ten === "string");
  const dsPhat = playlists.filter((p) => p && typeof p.id === "string" && typeof p.ten === "string");
  const idVideo = new Map(sach.map((v) => [v.id, v]));
  const idDanhSach = new Map(dsPhat.map((p) => [p.id, p]));
  return {
    videos: sach,
    playlists: dsPhat,
    idVideo,
    idDanhSach,
    tongQuan: dungTongQuan(dsPhat),
  };
}

export function docDuLieu(thuMuc) {
  const videos = JSON.parse(readFileSync(join(thuMuc, "videos.json"), "utf8"));
  const playlists = JSON.parse(readFileSync(join(thuMuc, "playlists.json"), "utf8"));
  return dungDuLieu(videos, playlists);
}

// Kho du lieu tu nap lai khi file thay doi. lay() tra null neu chua co du lieu
// (file chua ton tai, dang ghi do, hoac rong).
export function taoKhoDuLieu(thuMuc, { log = console } = {}) {
  let dauVet = null;
  let duLieu = null;

  function lay() {
    let dauVetMoi;
    try {
      const a = statSync(join(thuMuc, "videos.json"));
      const b = statSync(join(thuMuc, "playlists.json"));
      dauVetMoi = `${a.mtimeMs}:${a.size}:${b.mtimeMs}:${b.size}`;
    } catch {
      dauVet = null;
      duLieu = null;
      return null;
    }
    if (dauVetMoi === dauVet) return duLieu;
    try {
      const moi = docDuLieu(thuMuc);
      duLieu = moi.videos.length > 0 ? moi : null;
      dauVet = dauVetMoi;
      if (duLieu) log.log(`[du-lieu] da nap ${duLieu.videos.length} video, ${duLieu.playlists.length} danh sach phat`);
    } catch (loi) {
      // File co the dang duoc ghi do: giu du lieu cu (neu co), lan sau thu lai.
      log.warn(`[du-lieu] khong doc duoc du lieu: ${loi.message}`);
    }
    return duLieu;
  }

  return { lay };
}
