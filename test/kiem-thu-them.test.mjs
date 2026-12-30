// Test bo sung do kiem-thu viet (doc lap voi nguoi viet code).
// Test danh dau { todo } la LOI DA BIET cua code san pham: no van chay, in ra la "todo" va
// khong lam `npm test` do. Khi lap-trinh sua xong thi bo chu todo di.

import test from "node:test";
import assert from "node:assert/strict";
import { Readable } from "node:stream";

import { docDuLieu, dungDuLieu } from "../src/du-lieu.js";
import { kiemLink, tachLinkYoutube } from "../src/kiem-link.js";
import { taoBoLoc, timLop, chuanHoa } from "../src/loc-truoc.js";
import { taoChat, THONG_BAO } from "../src/chat.js";
import { taoModelGia } from "../src/model-gia.js";
import { taoBoPrompt } from "../src/prompt.js";
import { docThanJson, ipNguoiHoi } from "../src/ung-dung.js";
import { taoGioiHan } from "../src/gioi-han.js";
import { THU_MUC_MAU, logCam, cauHinhTest } from "./ho-tro.mjs";

const duLieu = docDuLieu(THU_MUC_MAU);
const TOT = "aaaaaaaaa01"; // id co trong du lieu mau
const DS_TOT = "PLmau10hamso";

// Luat cua trang chat (public/index.html, ham laLinkYoutube): chi link https cua youtube moi bam duoc.
function bamDuoc(link) {
  try {
    const u = new URL(link);
    return u.protocol === "https:" && /^(?:www\.|m\.)?(?:youtube\.com|youtu\.be)$/.test(u.hostname);
  } catch {
    return false;
  }
}
function linkBamDuocTrong(vanBan) {
  return [...vanBan.matchAll(/https:\/\/[^\s<>"'()\[\]{}]+/g)].map((m) => m[0].replace(/[.,;:!?…]+$/, "")).filter(bamDuoc);
}

// ---------- kiem-link: id bia khong duoc song sot

test("them/kiem-link: cac kieu link bia deu bi xoa", () => {
  const bia = [
    "https://youtu.be/KHONGCO0001",
    "http://youtu.be/KHONGCO0001",
    "HTTPS://YOUTU.BE/KHONGCO0001",
    "youtu.be/KHONGCO0001",
    "www.youtube.com/watch?v=KHONGCO0001",
    "https://youtu.be/AAAAAAAAA01", // dung id nhung sai chu hoa/thuong
    "https://youtu.be/aaaaaaaaa0", // thieu 1 ky tu
    "https://youtu.be/aaaaaaaaa01x", // thua 1 ky tu
    "https://youtu.be/-aaaaaaaaa01",
    "https://www.youtube.com/shorts/KHONGCO0001",
    "https://www.youtube.com/embed/KHONGCO0001",
    "https://www.youtube.com/live/KHONGCO0001",
    "https://www.youtube.com/watch?v=KHONGCO0001&list=" + DS_TOT, // video bia nup sau danh sach that
    "https://www.youtube.com/watch?list=" + DS_TOT, // watch khong co v
    "https://www.youtube.com/watch?v=KHONGCO0001&v=" + TOT, // tham so v lap lai
    "https://www.youtube.com/playlist?list=PLkhongco",
    "https://www.youtube.com/playlist?list=" + TOT, // id video dung lam danh sach
    "https://youtu.be/" + DS_TOT, // id danh sach dung lam video
    "https://www.youtube.com/playlist?v=" + TOT,
    "https://www.youtube-nocookie.com/embed/" + TOT,
    "https://youtu.be.evil.example/" + TOT,
    "https://youtu.be@evil.example/" + TOT,
    "https://evil.example/youtu.be/" + TOT,
    "https://evil.example/?u=https://youtu.be/" + TOT,
    "https://www.youtube.com.evil.example/watch?v=" + TOT,
    "https://www.youtube.com/@kenhkhac",
    "https://www.youtube.com/@baitaptoan99x",
    "https://www.youtube.com/channel/UCabc",
    "https://www.youtube.com/results?search_query=toan",
    "https://www.youtube.com/redirect?q=https://evil.example",
    "https://bit.ly/abc",
    "https://www.google.com/search?q=parabol",
  ];
  for (const link of bia) {
    for (const vb of [`Video hay\n${link}\nGiải dạng này.`, `Xem [video này](${link}) nhé.`, `Xem <${link}>, hay lắm.`, `Link: ${link}.`]) {
      const kq = kiemLink(vb, duLieu);
      assert.deepEqual(kq.videos, [], `videos phai rong: ${link}`);
      assert.equal(kq.soLinkGiu, 0, `khong duoc giu: ${link}`);
      assert.equal(kq.daXoa.length, 1, `phai xoa dung 1 link: ${link}`);
      assert.deepEqual(linkBamDuocTrong(kq.vanBan), [], `khong con link bam duoc: ${link} -> ${kq.vanBan}`);
      assert.ok(!kq.vanBan.includes("KHONGCO0001") && !kq.vanBan.includes("evil.example"), `con sot: ${kq.vanBan}`);
    }
  }
});

test("them/kiem-link: link hop le o cac dang viet khac nhau deu duoc giu va dua vao videos", () => {
  const tot = [
    `https://youtu.be/${TOT}`,
    `https://youtu.be/${TOT}?si=abcDEF`,
    `https://www.youtube.com/watch?v=${TOT}`,
    `https://m.youtube.com/watch?v=${TOT}&t=10s`,
    `https://www.youtube.com/embed/${TOT}`,
    `youtu.be/${TOT}`,
  ];
  for (const link of tot) {
    for (const vb of [`${link}`, `(${link})`, `Xem ${link}.`, `Xem ${link}, rồi làm bài.`, `"${link}"`]) {
      const kq = kiemLink(vb, duLieu);
      assert.deepEqual(kq.videos.map((v) => v.id), [TOT], vb);
      assert.equal(kq.videos[0].link, `https://youtu.be/${TOT}`);
      assert.deepEqual(kq.daXoa, [], vb);
    }
  }
});

test("them/kiem-link: link that boc trong dau sao markdown (**link**) van phai duoc giu", () => {
  for (const link of [`https://youtu.be/${TOT}`, `https://www.youtube.com/watch?v=${TOT}`, `https://www.youtube.com/playlist?list=${DS_TOT}`]) {
    const kq = kiemLink(`**${link}**`, duLieu);
    assert.deepEqual(kq.daXoa, [], `**${link}** bi xoa nham`);
  }
});

test("them/kiem-link: videos chi lay ten va link tu du lieu, khong lay tu chu cua model", () => {
  const kq = kiemLink(`<img src=x onerror=alert(1)> Ten gia https://youtu.be/${TOT}`, duLieu);
  assert.equal(kq.videos[0].ten, duLieu.idVideo.get(TOT).ten);
  assert.deepEqual(Object.keys(kq.videos[0]).sort(), ["id", "link", "ten"]);
});

test("them/kiem-link: mot link bia + mot link that -> giu link that, bo link bia", () => {
  const kq = kiemLink(`A\nhttps://youtu.be/${TOT}\nB\nhttps://youtu.be/KHONGCO0001\nC`, duLieu);
  assert.deepEqual(kq.videos.map((v) => v.id), [TOT]);
  assert.ok(!kq.vanBan.includes("KHONGCO0001"));
  assert.equal(kq.soLinkGiu, 1);
});

test("them/kiem-link: id trong Object.prototype khong duoc coi la hop le", () => {
  for (const id of ["constructor", "__proto__", "toString", "hasOwnProperty"]) {
    assert.equal(kiemLink(`https://youtu.be/${id}`, duLieu).soLinkGiu, 0, id);
    assert.equal(kiemLink(`https://www.youtube.com/playlist?list=${id}`, duLieu).soLinkGiu, 0, id);
  }
});

test("them/kiem-link: link that kem danh sach phat BIA trong cung link thi phan bia phai bi bo", () => {
  const kq = kiemLink(`https://www.youtube.com/watch?v=${TOT}&list=PLkhongcoDanhSachNay`, duLieu);
  assert.ok(!kq.vanBan.includes("PLkhongcoDanhSachNay"), kq.vanBan);
});

test("them/kiem-link: link trang kenh co ../ khong duoc dan sang kenh khac", () => {
  const kq = kiemLink("https://www.youtube.com/@baitaptoan99/../@kenhkhac", duLieu);
  // Trinh duyet chuan hoa link nay thanh https://www.youtube.com/@kenhkhac
  for (const l of linkBamDuocTrong(kq.vanBan)) assert.ok(new URL(l).pathname.startsWith("/@baitaptoan99"), new URL(l).href);
});

test("them/chat: model chi bia link -> tra loi nhan 'chua tim duoc', videos rong, ke ca khi bia bang markdown", async () => {
  const chat = taoChat({
    model: taoModelGia({ traLoi: "Đây nhé: [Parabol](https://youtu.be/KHONGCO0001) và [Vi-ét](https://www.youtube.com/watch?v=KHONGCO0002)" }),
    layDuLieu: () => duLieu,
    layPrompt: taoBoPrompt(cauHinhTest().filePrompt),
    log: logCam,
  });
  const kq = await chat({ cauHoi: "lớp 10 parabol" });
  assert.equal(kq.ma, 200);
  assert.equal(kq.than.traLoi, THONG_BAO.khongTimThay);
  assert.deepEqual(kq.than.videos, []);
  assert.deepEqual(Object.keys(kq.than).sort(), ["traLoi", "videos"], "khong lo thongTin ra ngoai");
});

// ---------- loc-truoc

test("them/loc-truoc: timLop voi cac cach noi thuong gap", () => {
  assert.equal(timLop("em học lớp 9"), 9);
  assert.equal(timLop("LỚP 10 parabol"), 10);
  assert.equal(timLop("toán 8 hằng đẳng thức"), 8);
  assert.equal(timLop("ôn thi vào lớp 10"), 9);
  assert.equal(timLop("lớp 9 ôn thi vào 10"), 9);
  assert.equal(timLop("phương trình bậc 2"), null);
  assert.equal(timLop("hệ phương trình 3 ẩn"), null);
  assert.equal(timLop("bài toán 2 ẩn"), null);
  assert.equal(timLop("lớp 13"), null);
  assert.equal(timLop(""), null);
  assert.equal(timLop(null), null);
});

test("them/loc-truoc: so di sau chu 'toán' ma khong phai lop thi khong duoc hieu la lop", () => {
  assert.equal(timLop("cho em xin bài toán 8 điểm trong đề thi"), null);
  assert.equal(timLop("giải toán 10 câu trắc nghiệm hàm số"), null);
});

test("them/loc-truoc: hoc sinh lop 10 nhac 'vao 10' van la lop 10", () => {
  assert.equal(timLop("em lớp 10 mới vào 10 học hàm số bậc hai"), 10);
});

test("them/loc-truoc: cau hoi rong / toan ky tu la / rat dai khong lam hong", () => {
  const boLoc = taoBoLoc(duLieu.videos);
  for (const q of ["", "   ", "?!?!", "😀😀", "a".repeat(1000), "lớp 9 " + "vi-ét ".repeat(160), "\u0000\u0001", "$(rm -rf) <script>"]) {
    const kq = boLoc.chon(q);
    assert.ok(Array.isArray(kq.videos), q);
    for (const v of kq.videos) assert.ok(duLieu.idVideo.has(v.id));
  }
  assert.deepEqual(chuanHoa("Đ đ Ô ố"), ["d", "d", "o", "o"]);
});

test("them/loc-truoc: ung vien luon la video cua du lieu, khong trung, khong vuot soUngVien", () => {
  const videos = [];
  for (let i = 0; i < 900; i++) videos.push({ id: `v${String(i).padStart(10, "0")}`, ten: `9 1 ${i} Hệ thức Vi-ét bài ${i}`, lop: i % 3 === 0 ? 9 : i % 3 === 1 ? 10 : null, chuDe: [`Chủ đề ${i % 7}`] });
  const dl = dungDuLieu(videos, []);
  const boLoc = taoBoLoc(dl.videos);
  for (const q of ["lớp 9 vi-ét", "vi-ét", "lớp 9", "lớp 9 xyzkhongco", "lớp 12 vi-ét"]) {
    const kq = boLoc.chon(q, { soUngVien: 50 });
    assert.ok(kq.videos.length <= 50, `${q}: ${kq.videos.length}`);
    assert.equal(new Set(kq.videos.map((v) => v.id)).size, kq.videos.length, q);
    if (kq.lop !== null) for (const v of kq.videos) assert.ok(v.lop === kq.lop || v.lop === null, `${q}: lot video lop ${v.lop}`);
  }
});

// Du lieu gia: 500 video lop 9, trong do 5 video Vi-ét nam cuoi mot chu de lon.
function duLieuLon() {
  const videos = [];
  for (let i = 0; i < 495; i++) videos.push({ id: `f${String(i).padStart(10, "0")}`, ten: `9 ${i} Căn bậc hai rút gọn biểu thức số ${i}`, lop: 9, chuDe: [i < 400 ? "Căn bậc hai" : "Hình học"] });
  for (let i = 0; i < 5; i++) videos.splice(395 + i, 0, { id: `viet${String(i).padStart(7, "0")}`, ten: `9 5 ${i} Hệ thức Vi-ét tính tổng và tích hai nghiệm`, lop: 9, chuDe: ["Căn bậc hai"] });
  return dungDuLieu(videos, []);
}

test("them/loc-truoc: cau hoi noi tiep lan 1 muon tu khoa cua cau truoc", () => {
  const dl = duLieuLon();
  const kq = taoBoLoc(dl.videos).chon("còn bài nào khác không", { cauTruoc: ["lớp 9 hệ thức vi-ét tính tổng hai nghiệm"], soUngVien: 300 });
  assert.equal(kq.lop, 9);
  assert.equal(kq.videos.filter((v) => v.id.startsWith("viet")).length, 5);
});

test("them/loc-truoc: cau hoi noi tiep lan 2 lien tiep van phai giu duoc chu de", () => {
  const dl = duLieuLon();
  const kq = taoBoLoc(dl.videos).chon("nữa đi bạn", { cauTruoc: ["lớp 9 hệ thức vi-ét tính tổng hai nghiệm", "còn bài nào khác không"], soUngVien: 300 });
  assert.equal(kq.videos.filter((v) => v.id.startsWith("viet")).length, 5, `chi co ${kq.videos.filter((v) => v.id.startsWith("viet")).length}/5 video Vi-ét trong ${kq.videos.length} ung vien`);
});

test("them/loc-truoc: noi tiep lan 2 khi chua biet lop -> khong duoc tra ve 0 ung vien", () => {
  const dl = duLieuLon();
  const kq = taoBoLoc(dl.videos).chon("nữa đi bạn", { cauTruoc: ["hệ thức vi-ét tính tổng hai nghiệm", "còn bài nào khác không"], soUngVien: 300 });
  assert.ok(kq.videos.length > 0);
});

// ---------- HTTP

test("them/http: lich su hop le theo dung gioi han (12 muc, moi muc <= 2000 ky tu) phai duoc nhan", async () => {
  const lichSu = [];
  for (let i = 0; i < 6; i++) lichSu.push({ vai: "user", noiDung: "lớp 9 hệ thức vi-ét" }, { vai: "model", noiDung: "ấ".repeat(700) }); // 700 ky tu, duoi xa 2000
  const kq = await docThanJson({ headers: {}, body: { cauHoi: "còn bài nào khác không", lichSu } }, cauHinhTest().toiDaByteThan);
  assert.equal(typeof kq, "object", "bi tu choi vi QUA_LON");
});

test("them/http: than da doc het ma req.body = undefined thi khong duoc treo", async () => {
  const req = Readable.from([Buffer.from('{"cauHoi":"x"}')]);
  req.headers = {};
  for await (const _ of req) void _; // mot lop trung gian da doc het luong
  const kq = await Promise.race([docThanJson(req, 10240), new Promise((r) => setTimeout(() => r("TREO"), 300))]);
  assert.notEqual(kq, "TREO");
});

test("them/http: ipNguoiHoi cat ngan, khong nem loi voi header la", () => {
  assert.equal(ipNguoiHoi({ headers: { "x-forwarded-for": "1.2.3.4, 5.6.7.8" } }), "1.2.3.4");
  assert.equal(ipNguoiHoi({ headers: { "x-forwarded-for": ["9.9.9.9", "1.1.1.1"] } }), "9.9.9.9");
  assert.equal(ipNguoiHoi({ headers: { "x-forwarded-for": "a".repeat(5000) } }).length, 64);
  assert.equal(ipNguoiHoi({ headers: {}, socket: { remoteAddress: "127.0.0.1" } }), "127.0.0.1");
  assert.equal(ipNguoiHoi({}), "khong-ro");
});

test("them/gioi-han: bang IP khong duoc lon vo han khi moi yeu cau mot IP khac nhau", () => {
  const gh = taoGioiHan({ moiPhut: 10, moiNgay: 60, now: () => 1_000_000 });
  for (let i = 0; i < 200_000; i++) gh.kiemTra(`ip-${i}`);
  gh.don();
  assert.ok(gh.soIp() <= 100_000, `dang giu ${gh.soIp()} IP`);
});

// Model doi khi viet ma video thay cho ten: server phai doi lai thanh ten.
import { test as testTen } from "node:test";
import assertTen from "node:assert/strict";
import { taoChat as taoChatTen } from "../src/chat.js";
import { taoKhoDuLieu as taoKhoTen } from "../src/du-lieu.js";
import { fileURLToPath as duongDanTen } from "node:url";

testTen("them/chat: dong chi co ma video, hoac 'ma | ten', duoc doi thanh ten video", async () => {
  const thuMuc = duongDanTen(new URL("./du-lieu-mau/", import.meta.url));
  const kho = taoKhoTen(thuMuc);
  const v = [...kho.lay().idVideo.values()][0];
  const model = { ten: "gia", traLoi: async () => ({ text: `xem nhé:\n\n${v.id}\nhttps://youtu.be/${v.id}\n\n${v.id} | ${v.ten}\nhttps://youtu.be/${v.id}`, model: "gia" }) };
  const chat = taoChatTen({ model, layDuLieu: () => kho.lay(), layPrompt: () => "prompt", log: { warn() {}, error() {}, info() {} } });
  const kq = await chat({ cauHoi: "tim video", lichSu: [] });
  assertTen.equal(kq.ma, 200);
  const cacDong = kq.than.traLoi.split("\n");
  assertTen.ok(!cacDong.includes(v.id), "khong con dong nao chi la ma video");
  assertTen.ok(!kq.than.traLoi.includes(`${v.id} |`), "khong con 'ma |'");
  assertTen.equal(cacDong.filter((d) => d === v.ten).length, 2);
});
