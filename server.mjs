// Server chay o may (npm start). Tren Vercel KHONG dung file nay: Vercel tu phuc vu public/
// va goi thang api/chat.js, api/suc-khoe.js. O day ta goi dung hai ham do de hai noi chay y het nhau.
// Chay thu khong can Gemini: MODEL_GIA=1 npm start

import { createServer } from "node:http";
import { readFile, stat } from "node:fs/promises";
import { extname, join, resolve, sep } from "node:path";
import { fileURLToPath } from "node:url";

import { docCauHinh, napEnv } from "./src/cau-hinh.js";
import { guiJson } from "./src/ung-dung.js";

const KIEU_FILE = {
  ".html": "text/html; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".svg": "image/svg+xml",
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".ico": "image/x-icon",
  ".txt": "text/plain; charset=utf-8",
};
// Giong phan "headers" trong vercel.json
const CSP_TRANG =
  "default-src 'none'; img-src https://i.ytimg.com data:; style-src 'unsafe-inline'; script-src 'unsafe-inline'; connect-src 'self'; base-uri 'none'; form-action 'none'; frame-ancestors 'none'";

const khongThay = (res) => guiJson(res, 404, { loi: "Không tìm thấy trang này." });

// Chi phuc vu file nam trong public/.
async function guiFileTinh(req, res, thuMucPublic, duongDan) {
  if (req.method !== "GET" && req.method !== "HEAD") return guiJson(res, 405, { loi: "Phương thức không được hỗ trợ." }, { allow: "GET, HEAD" });
  let ten;
  try {
    ten = decodeURIComponent(duongDan);
  } catch {
    return khongThay(res);
  }
  if (ten.endsWith("/")) ten += "index.html";
  if (ten.includes("\0") || ten.includes("\\") || ten.split("/").some((p) => p === ".." || p.startsWith("."))) return khongThay(res);
  const goc = resolve(thuMucPublic);
  const file = resolve(join(goc, ten));
  if (!file.startsWith(goc + sep)) return khongThay(res);
  let noiDung;
  try {
    if (!(await stat(file)).isFile()) return khongThay(res);
    noiDung = await readFile(file);
  } catch {
    return khongThay(res);
  }
  const duoi = extname(file).toLowerCase();
  res.writeHead(200, {
    "content-type": KIEU_FILE[duoi] ?? "application/octet-stream",
    "content-length": noiDung.length,
    "cache-control": "no-cache",
    "x-content-type-options": "nosniff",
    "referrer-policy": "no-referrer",
    ...(duoi === ".html" ? { "content-security-policy": CSP_TRANG } : {}),
  });
  res.end(req.method === "HEAD" ? undefined : noiDung);
}

// Tao server (chua listen). xuLyChat / xuLySucKhoe la cac ham (req, res) nhu ham Vercel.
export function taoServer({ thuMucPublic, xuLyChat, xuLySucKhoe, log = console }) {
  return createServer((req, res) => {
    const duongDan = new URL(req.url, "http://x").pathname;
    let viec;
    if (duongDan === "/api/chat") viec = xuLyChat(req, res);
    else if (duongDan === "/api/suc-khoe") viec = xuLySucKhoe(req, res);
    else if (duongDan.startsWith("/api/") || duongDan === "/api") viec = Promise.resolve(khongThay(res));
    else viec = guiFileTinh(req, res, thuMucPublic, duongDan);
    Promise.resolve(viec).catch((loi) => {
      log.error(`[server] loi khong mong doi: ${loi?.stack ?? loi}`);
      if (!res.headersSent) guiJson(res, 500, { loi: "Máy chủ gặp lỗi. Bạn thử lại sau nhé." });
      else res.destroy();
    });
  });
}

async function main() {
  napEnv(); // phai nap .env truoc khi import api/*.js doc bien moi truong
  const cauHinh = docCauHinh();
  const [{ default: xuLyChat }, { default: xuLySucKhoe }, { ungDungMacDinh }] = await Promise.all([
    import("./api/chat.js"),
    import("./api/suc-khoe.js"),
    import("./src/ung-dung.js"),
  ]);
  const ungDung = ungDungMacDinh();
  if (!cauHinh.modelGia) console.log(`[server] chuoi model: ${cauHinh.models.join(" -> ")}`);
  if (!ungDung.khoDuLieu.lay()) console.warn("[server] chua co data/videos.json va data/playlists.json. Chay: npm run du-lieu");

  const server = taoServer({ thuMucPublic: cauHinh.thuMucPublic, xuLyChat, xuLySucKhoe });
  server.listen(cauHinh.cong, cauHinh.host, () => {
    console.log(`[server] dang chay tai http://${cauHinh.host === "0.0.0.0" ? "localhost" : cauHinh.host}:${cauHinh.cong}`);
  });
}

if (process.argv[1] === fileURLToPath(import.meta.url)) main();
