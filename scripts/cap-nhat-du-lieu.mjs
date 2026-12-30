// Lay toan bo video va danh sach phat cua kenh truc tiep tu YouTube, ghi vao data/.
// Chay: node scripts/cap-nhat-du-lieu.mjs
// Khong can cai them gi, khong can API key. Chi lay thong tin (ten, id), khong tai video.

import { mkdirSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const KENH = "https://www.youtube.com/@baitaptoan99";
const THU_MUC_DATA = join(dirname(fileURLToPath(import.meta.url)), "..", "data");
const UA =
  "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0 Safari/537.36";
const SO_TRANG_TOI_DA = 300;

const nghi = (ms) => new Promise((r) => setTimeout(r, ms));

async function taiVoiThuLai(url, tuyChon) {
  let loiCuoi;
  for (let lan = 0; lan < 4; lan++) {
    try {
      const r = await fetch(url, { ...tuyChon, signal: AbortSignal.timeout(30000) });
      if (r.ok) return r;
      loiCuoi = new Error(`HTTP ${r.status} khi tai ${url}`);
    } catch (loi) {
      loiCuoi = loi;
    }
    await nghi(1500 * (lan + 1));
  }
  throw loiCuoi;
}

async function taiTrang(url) {
  let html, m;
  for (let lan = 0; lan < 4 && !m; lan++) {
    if (lan > 0) await nghi(2000 * lan);
    const r = await taiVoiThuLai(url, { headers: { "User-Agent": UA, "Accept-Language": "vi" } });
    html = await r.text();
    m = html.match(/var ytInitialData = (\{.*?\});<\/script>/s);
  }
  if (!m) throw new Error(`Khong tim thay du lieu trong trang ${url}`);
  const phienBan = html.match(/"INNERTUBE_CLIENT_VERSION":"([^"]+)"/)?.[1] ?? "2.20250101.00.00";
  return { duLieu: JSON.parse(m[1]), phienBan, html };
}

async function taiTiep(token, phienBan) {
  const r = await taiVoiThuLai("https://www.youtube.com/youtubei/v1/browse?prettyPrint=false", {
    method: "POST",
    headers: { "User-Agent": UA, "Content-Type": "application/json", "Accept-Language": "vi" },
    body: JSON.stringify({
      context: { client: { clientName: "WEB", clientVersion: phienBan, hl: "vi", gl: "VN" } },
      continuation: token,
    }),
  });
  return r.json();
}

function duyet(nut, goi) {
  if (Array.isArray(nut)) {
    for (const x of nut) duyet(x, goi);
  } else if (nut && typeof nut === "object") {
    for (const [khoa, giaTri] of Object.entries(nut)) {
      if (goi(khoa, giaTri) !== false) duyet(giaTri, goi);
    }
  }
}

const chu = (t) => t?.simpleText ?? t?.content ?? (t?.runs ?? []).map((r) => r.text).join("");

// Rut video, danh sach phat va token trang ke tiep tu mot khoi du lieu cua YouTube
function rut(duLieu) {
  const videos = [];
  const playlists = [];
  const tokens = [];
  duyet(duLieu, (khoa, v) => {
    if (khoa === "playlistVideoRenderer" && v?.videoId) {
      if (v.isPlayable !== false) videos.push({ id: v.videoId, ten: chu(v.title) });
      return false;
    }
    if ((khoa === "videoRenderer" || khoa === "gridVideoRenderer") && v?.videoId) {
      videos.push({ id: v.videoId, ten: chu(v.title) });
      return false;
    }
    if (khoa === "lockupViewModel" && v?.contentId) {
      const ten = chu(v.metadata?.lockupMetadataViewModel?.title);
      if (v.contentType === "LOCKUP_CONTENT_TYPE_PLAYLIST") playlists.push({ id: v.contentId, ten });
      else if (v.contentType === "LOCKUP_CONTENT_TYPE_VIDEO") videos.push({ id: v.contentId, ten });
      return false;
    }
    if ((khoa === "gridPlaylistRenderer" || khoa === "playlistRenderer") && v?.playlistId) {
      playlists.push({ id: v.playlistId, ten: chu(v.title) });
      return false;
    }
    if (khoa === "continuationItemRenderer" || khoa === "continuationItemViewModel") {
      duyet(v, (k2, v2) => {
        if (k2 === "continuationCommand" && v2?.token) tokens.push(v2.token);
      });
      return false;
    }
  });
  return { videos, playlists, tokens };
}

// Tai mot trang roi di het cac trang ke tiep
async function layHet(url) {
  const { duLieu, phienBan } = await taiTrang(url);
  const videos = new Map();
  const playlists = new Map();
  const daDung = new Set();
  let hangCho = [];
  const gop = (kq) => {
    for (const v of kq.videos) if (v.ten && !videos.has(v.id)) videos.set(v.id, v.ten);
    for (const p of kq.playlists) if (p.ten && !playlists.has(p.id)) playlists.set(p.id, p.ten);
    for (const t of kq.tokens) if (!daDung.has(t)) hangCho.push(t);
  };
  gop(rut(duLieu));
  let soTrang = 0;
  while (hangCho.length && soTrang < SO_TRANG_TOI_DA) {
    const token = hangCho.shift();
    if (daDung.has(token)) continue;
    daDung.add(token);
    soTrang++;
    await nghi(300);
    gop(rut(await taiTiep(token, phienBan)));
  }
  return { videos, playlists, tieuDe: chu(duLieu?.metadata?.playlistMetadataRenderer?.title) || null, duLieu };
}

// "T11- Gioi han day so" -> lop 11 ; "9.GK1" -> lop 9 ; "On tap hoc ki II toan 10" -> lop 10
export function lopTuTenDanhSach(ten) {
  let m = ten.match(/^T\s*(\d{1,2})(?!\d)/i) || ten.match(/^(\d{1,2})[.\s-]/);
  if (!m) m = ten.match(/to[aá]n\s+(\d{1,2})(?!\d)/i);
  if (!m) return null;
  const lop = Number(m[1]);
  return lop >= 6 && lop <= 12 ? lop : null;
}

// "T11- Gioi han day so" -> "Gioi han day so"
export function chuDeTuTenDanhSach(ten) {
  return ten.replace(/^T\s*\d{1,2}\s*[-–]\s*/i, "").trim();
}

// Ten video bat dau bang so lop, vi du "10 11 B 9 a Do thi Parabol..."
export function lopTuTenVideo(ten) {
  const m = ten.match(/^\s*(\d{1,2})(?!\d)/);
  if (!m) return null;
  const lop = Number(m[1]);
  return lop >= 6 && lop <= 12 ? lop : null;
}

async function main() {
  console.log("Dang lay danh sach phat...");
  const trangKenh = await layHet(`${KENH}/playlists`);
  const maKenh = JSON.stringify(trangKenh.duLieu).match(/"externalId":"(UC[\w-]+)"/)?.[1];
  if (!maKenh) throw new Error("Khong tim thay ma kenh");

  const playlists = [];
  const theoVideo = new Map(); // id video -> { ten, chuDe: [], lop }

  for (const [id, ten] of trangKenh.playlists) {
    const link = `https://www.youtube.com/playlist?list=${id}`;
    let chiTiet;
    try {
      chiTiet = await layHet(link);
    } catch (loi) {
      console.log(`  Bo qua danh sach "${ten}": ${loi.message}`);
      continue;
    }
    const lop = lopTuTenDanhSach(ten);
    const chuDe = chuDeTuTenDanhSach(ten);
    playlists.push({ id, ten, link, lop, soVideo: chiTiet.videos.size });
    console.log(`  ${ten}: ${chiTiet.videos.size} video`);
    for (const [idVideo, tenVideo] of chiTiet.videos) {
      const cu = theoVideo.get(idVideo) ?? { ten: tenVideo, chuDe: [], lop: null };
      if (!cu.chuDe.includes(chuDe)) cu.chuDe.push(chuDe);
      if (cu.lop === null && lop !== null) cu.lop = lop;
      theoVideo.set(idVideo, cu);
    }
  }

  // Danh sach "video tai len" cua kenh chua moi video cong khai: doi UC... thanh UU...
  console.log("Dang lay toan bo video cua kenh...");
  const tatCa = await layHet(`https://www.youtube.com/playlist?list=UU${maKenh.slice(2)}`);
  console.log(`  ${tatCa.videos.size} video cong khai`);

  const videos = [];
  const daCo = new Set();
  const them = (id, ten, thongTin) => {
    if (daCo.has(id)) return;
    daCo.add(id);
    let lop = thongTin?.lop ?? null;
    let lopSuyDoan = false;
    if (lop === null) {
      lop = lopTuTenVideo(ten);
      lopSuyDoan = lop !== null;
    }
    videos.push({ id, ten: ten.trim(), link: `https://youtu.be/${id}`, lop, lopSuyDoan, chuDe: thongTin?.chuDe ?? [] });
  };
  for (const [id, ten] of tatCa.videos) them(id, ten, theoVideo.get(id));
  // Video nam trong danh sach phat nhung khong co o danh sach tai len (vi du video khong cong khai)
  for (const [id, thongTin] of theoVideo) them(id, thongTin.ten, thongTin);

  if (videos.length === 0) throw new Error("Khong lay duoc video nao, giu nguyen du lieu cu");

  mkdirSync(THU_MUC_DATA, { recursive: true });
  writeFileSync(join(THU_MUC_DATA, "playlists.json"), JSON.stringify(playlists, null, 2) + "\n");
  writeFileSync(join(THU_MUC_DATA, "videos.json"), JSON.stringify(videos, null, 2) + "\n");

  const thieuLop = videos.filter((v) => v.lop === null).length;
  const thieuChuDe = videos.filter((v) => v.chuDe.length === 0).length;
  console.log(`\nXong: ${videos.length} video, ${playlists.length} danh sach phat.`);
  console.log(`Thieu lop: ${thieuLop}. Khong thuoc danh sach phat nao: ${thieuChuDe}.`);
}

if (process.argv[1] === fileURLToPath(import.meta.url)) await main();
