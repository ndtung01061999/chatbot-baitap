import test from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, writeFileSync, copyFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

import { docCauHinh } from "../src/cau-hinh.js";
import { docDuLieu, taoKhoDuLieu, dungDongVideo } from "../src/du-lieu.js";
import { taoBoPrompt } from "../src/prompt.js";
import { taoBoLoc, chuanHoa, timLop } from "../src/loc-truoc.js";
import { kiemLink, tachLinkYoutube } from "../src/kiem-link.js";
import { taoGioiHan } from "../src/gioi-han.js";
import { taoModelGia, videoTrongPrompt } from "../src/model-gia.js";
import { taoChat, docLichSu, THONG_BAO } from "../src/chat.js";
import { LoiModel } from "../src/gemini.js";
import { THU_MUC_MAU, logCam, logGhi, cauHinhTest } from "./ho-tro.mjs";

const duLieu = docDuLieu(THU_MUC_MAU);

test("cau hinh: gia tri mac dinh va doc tu env", () => {
  const md = docCauHinh({});
  assert.equal(md.cong, 3000);
  assert.equal(md.gioiHanPhut, 10);
  assert.equal(md.gioiHanNgay, 60);
  assert.ok(md.models.length >= 2);
  assert.equal(md.apiKey, "");
  const c = docCauHinh({ PORT: "3111", GEMINI_MODELS: " a , b ,", GIOI_HAN_PHUT: "3", MODEL_GIA: "1" });
  assert.equal(c.cong, 3111);
  assert.deepEqual(c.models, ["a", "b"]);
  assert.equal(c.gioiHanPhut, 3);
  assert.equal(c.modelGia, true);
});

test("du lieu: bang tra id, tong quan danh sach phat, dong video nhom theo lop va chu de", () => {
  assert.equal(duLieu.videos.length, 5);
  assert.ok(duLieu.idVideo.has("aaaaaaaaa01"));
  assert.ok(duLieu.idDanhSach.has("PLmau10hamso"));
  assert.match(duLieu.tongQuan, /10 \| T10- Hàm số bậc hai \| https:\/\/www\.youtube\.com\/playlist\?list=PLmau10hamso \| 2/);
  assert.ok(duLieu.tongQuan.indexOf("T9-") < duLieu.tongQuan.indexOf("T10-"));
  const chu = dungDongVideo(duLieu.videos);
  assert.match(chu, /## Lớp 10 — Hàm số bậc hai\naaaaaaaaa01 \| 10 11 B 9 a Đồ thị Parabol/);
  assert.match(chu, /## Lớp 9 — Phương trình bậc hai\nbbbbbbbbb01 \|/);
  assert.match(chu, /## Chưa rõ lớp — Chưa xếp chủ đề\ndddd-dd_d01 \|/);
  assert.ok(chu.indexOf("## Lớp 9 ") < chu.indexOf("## Lớp 10 "), "lop 9 dung truoc lop 10");
  assert.ok(chu.indexOf("## Lớp 11 ") < chu.indexOf("## Chưa rõ lớp"), "chua ro lop dung cuoi");
  assert.equal(videoTrongPrompt(chu).length, 5);
  assert.equal(dungDongVideo([]), "");
});

test("kho du lieu: thu muc trong tra null, co file thi tu nap", () => {
  const thuMuc = mkdtempSync(join(tmpdir(), "bai-tap-toan-"));
  const kho = taoKhoDuLieu(thuMuc, { log: logCam });
  assert.equal(kho.lay(), null);
  writeFileSync(join(thuMuc, "videos.json"), "[{ dang ghi do");
  writeFileSync(join(thuMuc, "playlists.json"), "[]");
  assert.equal(kho.lay(), null, "JSON hong thi coi nhu chua co");
  copyFileSync(join(THU_MUC_MAU, "videos.json"), join(thuMuc, "videos.json"));
  copyFileSync(join(THU_MUC_MAU, "playlists.json"), join(thuMuc, "playlists.json"));
  const dl = kho.lay();
  assert.equal(dl.videos.length, 5);
  assert.equal(kho.lay(), dl, "khong doi file thi dung lai doi tuong cu");
});

test("prompt: phan co dinh dung truoc va khong doi; phan video dung cuoi", () => {
  const layPrompt = taoBoPrompt(cauHinhTest().filePrompt);
  const tatCa = layPrompt(duLieu);
  assert.ok(tatCa.startsWith("Bạn là trợ lý của kênh"));
  assert.equal(videoTrongPrompt(tatCa).length, 5);
  assert.match(tatCa, /toàn bộ 5 video/);

  const mot = layPrompt(duLieu, [duLieu.videos[0]], "loc");
  const hai = layPrompt(duLieu, [duLieu.videos[2], duLieu.videos[3]], "loc");
  const rong = layPrompt(duLieu, [], "loc");
  assert.deepEqual(videoTrongPrompt(mot).map((v) => v.id), ["aaaaaaaaa01"]);
  assert.equal(videoTrongPrompt(hai).length, 2);
  assert.equal(videoTrongPrompt(rong).length, 0);
  assert.match(mot, /đã được chọn sẵn/);
  assert.match(rong, /Đừng gửi link video nào/);
  // Phan dau (huong dan + moi danh sach phat) giong het nhau, phan thay doi nam sau
  const dau = mot.slice(0, mot.indexOf("# Danh sách video"));
  assert.ok(dau.includes("PLmau10hamso") && dau.includes("PLmau9ptbac2"));
  for (const p of [tatCa, hai, rong]) assert.ok(p.startsWith(dau));
  assert.equal(layPrompt(duLieu, [duLieu.videos[0]], "loc"), mot);
});

test("loc truoc: chuan hoa bo dau, tu viet tat", () => {
  assert.deepEqual(chuanHoa("Đồ thị PARABOL đi qua 3 điểm"), ["do", "thi", "parabol", "di", "qua", "3", "diem"]);
  for (const c of ["vi-ét", "Vi ét", "viet", "Viète", "viét"]) assert.deepEqual(chuanHoa(c), ["viete"], c);
  assert.deepEqual(chuanHoa("viết pt"), ["vietdt", "phuong", "trinh"]);
  assert.deepEqual(chuanHoa("hpt"), ["he", "phuong", "trinh"]);
  assert.deepEqual(chuanHoa("HĐT"), ["hang", "dang", "thuc"]);
  assert.deepEqual(chuanHoa("gtln"), ["gia", "tri", "lon", "nhat", "gtln"]);
  assert.deepEqual(chuanHoa("Vectơ"), chuanHoa("vector"));
  assert.deepEqual(chuanHoa("Pitago"), chuanHoa("py-ta-go"));
  assert.deepEqual(chuanHoa("Ta-lét"), chuanHoa("Thales"));
  assert.deepEqual(chuanHoa("  ?! "), []);
});

test("loc truoc: nhan ra lop", () => {
  const ca = { "lớp 9": 9, "lop 9 a": 9, "Toán 10": 10, "em học L9": 9, "khối 11": 11, "lớp7": 7, "ôn thi vào 10": 9, "thi vào lớp 10": 9,
    "bài toán 8 điểm": null, "giải toán 10 câu trắc nghiệm": null, "toán 10 hàm số": 10, "em lớp 10 mới vào 10": 10, "lớp 8 sắp thi vào 10": 8,
    "tìm 3 điểm": null, "lớp 99": null, "lớp 3": null, "x = 10": null, "al 9": null, "": null };
  for (const [cau, lop] of Object.entries(ca)) assert.equal(timLop(cau), lop, cau);
});

test("loc truoc: chon ung vien theo lop, tu khoa khong dau, gioi han so luong, ket qua rong", () => {
  const bo = taoBoLoc(duLieu.videos);
  const id = (kq) => kq.videos.map((v) => v.id);

  // Biet lop va lop do it video hon gioi han: gui ca lop + video chua ro lop
  const lop10 = bo.chon("lớp 10 tìm parabol", { soUngVien: 300 });
  assert.equal(lop10.lop, 10);
  assert.deepEqual(id(lop10), ["aaaaaaaaa01", "aaaaaaaaa02", "dddd-dd_d01"]);

  // Khong biet lop: chi video co diem, go khong dau van khop
  assert.deepEqual(id(bo.chon("tim parabol di qua 3 diem")), ["aaaaaaaaa01", "aaaaaaaaa02"]);
  assert.deepEqual(id(bo.chon("gioi han day so", { soUngVien: 1 })), ["ccccccccc01"]);
  assert.deepEqual(id(bo.chon("gioi han day so")), ["aaaaaaaaa01", "aaaaaaaaa02", "ccccccccc01"], "khop yeu (chu 'so' trong 'Ham so') van duoc lay khi con cho");
  assert.deepEqual(id(bo.chon("3 9 11")), [], "chi co so thi khong tinh diem");
  // Tu viet tat: "vi-et" khop ten "Vi-ét"; "hpt" khop "Hệ phương trình"
  assert.deepEqual(id(bo.chon("bai vi-et tong tich")), ["bbbbbbbbb01"]);
  assert.ok(id(bo.chon("giải hpt")).includes("aaaaaaaaa01"));
  // Chu de cung duoc tinh diem
  assert.deepEqual(id(bo.chon("ôn thi", { soUngVien: 1 })), ["bbbbbbbbb01"]);
  // "thi", "do" khong phai tu dem (trung voi "đồ thị" sau khi bo dau)
  assert.deepEqual(id(bo.chon("vẽ đồ thị", { soUngVien: 1 })), ["aaaaaaaaa01"]);

  // Gioi han so luong: lay video diem cao nhat
  const mot = bo.chon("parabol đi qua 3 điểm", { soUngVien: 1 });
  assert.deepEqual(id(mot), ["aaaaaaaaa01"]);
  assert.equal(mot.soDiem, 2);
  // Biet lop, lop nhieu hon gioi han: chi video co diem trong lop do (+ chua ro lop)
  assert.deepEqual(id(bo.chon("lớp 10 trục đối xứng", { soUngVien: 2 })), ["aaaaaaaaa02"]);
  assert.deepEqual(id(bo.chon("lớp 9 parabol", { soUngVien: 1 })), ["bbbbbbbbb01"], "khong lay parabol cua lop 10; khong co diem thi lay trai deu trong lop");

  // Lop la uu tien, khong phai buc tuong: lop 9 it video khop manh thi nhan them video khop manh o lop khac
  const cheo = bo.chon("lớp 9 đồ thị parabol đi qua 3 điểm", { soUngVien: 10 });
  assert.equal(cheo.lop, 9);
  assert.deepEqual(id(cheo), ["aaaaaaaaa01", "bbbbbbbbb01", "dddd-dd_d01"], "ca lop 9 + video parabol khop manh cua lop 10");
  assert.ok(!id(bo.chon("lớp 9 trục", { soUngVien: 10 })).includes("ccccccccc01"), "video lop khac khong khop thi khong lay");

  // Khong co tu khoa nao va khong biet lop: khong gui video nao
  const rong = bo.chon("hôm nay thời tiết thế nào");
  assert.deepEqual(rong, { videos: [], lop: null, soDiem: 0 });
  assert.deepEqual(id(bo.chon("bài này giải sao ạ")), [], "chi co tu dem");

  // Cau hoi noi tiep: muon lop va tu khoa cua cau truoc
  const tiep = bo.chon("còn bài nào khác không?", { cauTruoc: ["lớp 11 giới hạn dãy số", "tìm parabol đi qua 3 điểm"], soUngVien: 300 });
  assert.equal(tiep.lop, 11);
  const tiep2 = bo.chon("còn bài nào khác không?", { cauTruoc: ["tìm parabol đi qua 3 điểm"] });
  assert.deepEqual(id(tiep2), ["aaaaaaaaa01", "aaaaaaaaa02"]);
  // Lop trong cau hoi hien tai thang lop trong lich su
  assert.equal(bo.chon("lớp 9 vi-ét", { cauTruoc: ["lớp 11 giới hạn"] }).lop, 9);
  // Hai cau noi tiep lien nhau: lui ve cau co tu khoa
  assert.deepEqual(id(bo.chon("nữa đi", { cauTruoc: ["hệ thức vi-ét tổng tích hai nghiệm", "còn bài nào khác không"], soUngVien: 1 })), ["bbbbbbbbb01"]);
});

test("tach link YouTube: cac dang link", () => {
  assert.deepEqual(tachLinkYoutube("https://youtu.be/aaaaaaaaa01"), { loai: "video", id: "aaaaaaaaa01" });
  assert.deepEqual(tachLinkYoutube("https://youtu.be/aaaaaaaaa01?t=30"), { loai: "video", id: "aaaaaaaaa01" });
  assert.deepEqual(tachLinkYoutube("https://www.youtube.com/watch?v=aaaaaaaaa01&t=5s"), { loai: "video", id: "aaaaaaaaa01" });
  assert.deepEqual(tachLinkYoutube("youtube.com/watch?feature=share&v=aaaaaaaaa01"), { loai: "video", id: "aaaaaaaaa01" });
  assert.deepEqual(tachLinkYoutube("https://m.youtube.com/playlist?list=PLmau10hamso"), { loai: "danh-sach", id: "PLmau10hamso" });
  assert.equal(tachLinkYoutube("https://example.com/watch?v=aaaaaaaaa01"), null);
});

test("kiem link: giu link hop le, tra videos khong trung lap", () => {
  const vb = "Parabol\nhttps://youtu.be/aaaaaaaaa01\nXem thêm: https://www.youtube.com/watch?v=bbbbbbbbb01.\nLại nữa https://youtu.be/aaaaaaaaa01, và danh sách https://www.youtube.com/playlist?list=PLmau10hamso";
  const kq = kiemLink(vb, duLieu);
  // Link duoc giu duoc viet lai ve dang sach https://youtu.be/<id>
  assert.equal(kq.vanBan, vb.replace("https://www.youtube.com/watch?v=bbbbbbbbb01", "https://youtu.be/bbbbbbbbb01"));
  assert.deepEqual(kq.videos.map((v) => v.id), ["aaaaaaaaa01", "bbbbbbbbb01"]);
  assert.deepEqual(Object.keys(kq.videos[0]), ["id", "ten", "link"]);
  assert.equal(kq.videos[0].link, "https://youtu.be/aaaaaaaaa01");
  assert.equal(kq.soLinkGiu, 4);
  assert.deepEqual(kq.daXoa, []);
});

test("kiem link: xoa link bia, link ngoai kenh; giu link trang kenh", () => {
  const vb = [
    "Video 1",
    "https://youtu.be/aaaaaaaaa01",
    "Video 2",
    "Link: https://youtu.be/KHONGCO0001",
    "Xem https://youtu.be/aaaaaaaaa011 nhé.",
    "Danh sách https://www.youtube.com/playlist?list=PLbiaDat và trang https://example.com/abc.",
    "Kênh: https://www.youtube.com/@baitaptoan99",
  ].join("\n");
  const kq = kiemLink(vb, duLieu);
  assert.deepEqual(kq.videos.map((v) => v.id), ["aaaaaaaaa01"]);
  assert.equal(kq.daXoa.length, 4);
  assert.ok(!kq.vanBan.includes("KHONGCO0001"));
  assert.ok(!kq.vanBan.includes("aaaaaaaaa011"), "id dai hon 1 ky tu khong duoc coi la hop le");
  assert.ok(!kq.vanBan.includes("PLbiaDat"));
  assert.ok(!kq.vanBan.includes("example.com"));
  assert.ok(!/^Link:\s*$/m.test(kq.vanBan), "dong chi con nhan Link: bi bo");
  assert.ok(kq.vanBan.includes("https://www.youtube.com/@baitaptoan99"));
  assert.ok(kq.vanBan.includes("Xem nhé."));
});

test("kiem link: link hop le boc trong markdown hoac dinh dau cau duoc giu o dang sach", () => {
  const V = "https://youtu.be/aaaaaaaaa01";
  const ca = {
    "**https://www.youtube.com/watch?v=aaaaaaaaa01**": V,
    "**https://youtu.be/aaaaaaaaa01**": V,
    "_https://youtu.be/aaaaaaaaa01_": V,
    "__https://www.youtube.com/watch?v=aaaaaaaaa01__": V,
    "`https://youtu.be/aaaaaaaaa01`": V,
    "(https://youtu.be/aaaaaaaaa01)": `(${V})`,
    "[video](https://www.youtube.com/watch?v=aaaaaaaaa01).": `[video](${V}).`,
    "xem https://youtu.be/aaaaaaaaa01, nhé": `xem ${V}, nhé`,
    "xem youtu.be/aaaaaaaaa01.": `xem ${V}.`,
    "https://www.youtube.com/watch?v=aaaaaaaaa01&list=PLkhongCo&t=3": V,
    "https://www.youtube.com/watch?v=aaaaaaaaa01&list=PLmau10hamso": V,
    "**https://www.youtube.com/playlist?list=PLmau10hamso**": "https://www.youtube.com/playlist?list=PLmau10hamso",
    "_https://www.youtube.com/playlist?list=PLmau10hamso_": "https://www.youtube.com/playlist?list=PLmau10hamso",
    "https://youtu.be/dddd-dd_d01_": "https://youtu.be/dddd-dd_d01",
    "https://www.youtube.com/@baitaptoan99/videos.": "https://www.youtube.com/@baitaptoan99.",
  };
  for (const [vao, ra] of Object.entries(ca)) {
    const kq = kiemLink(vao, duLieu);
    assert.equal(kq.vanBan, ra, vao);
    assert.deepEqual(kq.daXoa, [], vao);
  }
  // Id sai do dai hoac duong dan co ".." thi bi xoa
  for (const sai of ["https://youtu.be/aaaaaaaaa01x", "https://youtu.be/aaaaaaaaa0", "https://youtu.be/aaaaaaaaa011_", "https://www.youtube.com/@baitaptoan99/../@kenhkhac",
    "https://www.youtube.com/@baitaptoan99/%2e%2e/@kenhkhac", "https://www.youtube.com/embed/../watch?v=aaaaaaaaa01", "https://youtu.be/..%2faaaaaaaaa01", "https://www.youtube.com/watch?v=aaaaaaaaa01&v=aaaaaaaaa02"]) {
    const kq = kiemLink(`xem ${sai} nhé`, duLieu);
    assert.equal(kq.daXoa.length, 1, sai);
    assert.equal(kq.vanBan, "xem nhé", sai);
  }
});

test("kiem link: cau tra loi khong co link thi giu nguyen", () => {
  const kq = kiemLink("Bạn học lớp mấy? Tỉ số 1/2 hay x.y/z đều được.", duLieu);
  assert.equal(kq.vanBan, "Bạn học lớp mấy? Tỉ số 1/2 hay x.y/z đều được.");
  assert.equal(kq.soLinkGiu, 0);
  assert.deepEqual(kq.daXoa, []);
});

test("gioi han: 10 cau moi phut va 60 cau moi ngay theo IP", () => {
  let t = 1_000_000;
  const gh = taoGioiHan({ moiPhut: 10, moiNgay: 60, now: () => t });
  for (let i = 0; i < 10; i++) assert.equal(gh.kiemTra("1.1.1.1").duocPhep, true);
  assert.deepEqual(gh.kiemTra("1.1.1.1"), { duocPhep: false, lyDo: "phut" });
  assert.equal(gh.kiemTra("2.2.2.2").duocPhep, true, "IP khac khong bi anh huong");
  t += 61_000;
  assert.equal(gh.kiemTra("1.1.1.1").duocPhep, true);
  for (let i = 0; i < 49; i++) {
    t += 61_000;
    assert.equal(gh.kiemTra("1.1.1.1").duocPhep, true);
  }
  t += 61_000;
  assert.deepEqual(gh.kiemTra("1.1.1.1"), { duocPhep: false, lyDo: "ngay" });
  t += 24 * 60 * 60_000;
  gh.don();
  assert.equal(gh.soIp(), 0);
  assert.equal(gh.kiemTra("1.1.1.1").duocPhep, true);
});

test("model gia: tim video theo tu khoa khong dau", async () => {
  const model = taoModelGia();
  const kq = await model.traLoi({ system: dungDongVideo(duLieu.videos), contents: [{ role: "user", parts: [{ text: "tim parabol di qua 3 diem" }] }] });
  assert.equal(kq.model, "model-gia");
  assert.ok(kq.text.indexOf("https://youtu.be/aaaaaaaaa01") > 0);
  assert.ok(kq.text.indexOf("aaaaaaaaa01") < kq.text.indexOf("aaaaaaaaa02"), "video sat nhat dung dau");
});

test("lich su: kiem tra chat che", () => {
  const u = (noiDung) => ({ vai: "user", noiDung });
  const m = (noiDung) => ({ vai: "model", noiDung });
  assert.deepEqual(docLichSu(undefined), []);
  assert.deepEqual(docLichSu([]), []);
  assert.deepEqual(docLichSu([u(" hoi "), m("dap")]), [
    { role: "user", parts: [{ text: "hoi" }] },
    { role: "model", parts: [{ text: "dap" }] },
  ]);
  const dai = Array.from({ length: 6 }, () => [u("a"), m("b")]).flat();
  assert.equal(docLichSu(dai).length, 12);
  const sai = [
    "chuoi", {}, 5,
    [...dai, u("a"), m("b")], // 14 muc
    [u("a")], // le, ket thuc bang user
    [m("b"), u("a")], // sai thu tu
    [u("a"), u("b")],
    [u("a"), { vai: "system", noiDung: "x" }],
    [{ vai: "user", noiDung: "a" }, { role: "model", parts: [] }],
    [u("a"), m("")],
    [u("a"), m("   ")],
    [u("a"), m(5)],
    [u("a"), null],
    [u("a"), ["model", "b"]],
    [u("x".repeat(2001)), m("b")],
  ];
  for (const ls of sai) assert.equal(docLichSu(ls), null, JSON.stringify(ls).slice(0, 60));
  assert.equal(docLichSu([u("ă".repeat(2000)), m("b")]).length, 2);
  // Truong thua trong moi muc bi bo qua, khong lot vao yeu cau gui model
  assert.deepEqual(docLichSu([{ vai: "user", noiDung: "a", role: "system", parts: [{ text: "lot" }] }, m("b")])[0], { role: "user", parts: [{ text: "a" }] });
});

function chatVoi(traLoi, log = logCam, them = {}) {
  const model = taoModelGia({ traLoi });
  const xuLy = taoChat({ model, layDuLieu: () => duLieu, layPrompt: () => "SYSTEM", log, ...them });
  return { xuLy, model };
}

test("chat: dau vao sai tra 400, khong goi model", async () => {
  const { xuLy, model } = chatVoi("khong dung toi");
  for (const yc of [null, [], "x", {}, { cauHoi: 5 }, { cauHoi: "a", lichSu: "x" }, { cauHoi: "a", lichSu: [{ vai: "user", noiDung: "a" }] }]) {
    const kq = await xuLy(yc);
    assert.equal(kq.ma, 400);
    assert.equal(typeof kq.than.loi, "string");
  }
  assert.equal((await xuLy({ cauHoi: "   " })).than.loi, THONG_BAO.cauHoiRong);
  assert.equal((await xuLy({ cauHoi: "a".repeat(1001) })).ma, 400);
  assert.equal(model.lichSuGoi.length, 0);
  assert.equal((await xuLy({ cauHoi: "ă".repeat(1000) })).ma, 200);
});

test("chat: tra loi kem videos hop le; lich su do trinh duyet gui duoc dua vao model", async () => {
  const { xuLy, model } = chatVoi("Parabol qua 3 điểm\nhttps://youtu.be/aaaaaaaaa01\nVideo này giải dạng đó.");
  const kq = await xuLy({ cauHoi: " parabol qua 3 điểm lớp 10 " });
  assert.equal(kq.ma, 200);
  assert.deepEqual(Object.keys(kq.than), ["traLoi", "videos"]);
  assert.deepEqual(kq.than.videos.map((v) => v.id), ["aaaaaaaaa01"]);
  assert.deepEqual(kq.thongTin, { cheDo: "loc", lop: 10, soUngVien: 3, model: "model-gia", usage: null, daXoa: [] });
  assert.equal(model.lichSuGoi[0].system, "SYSTEM");
  assert.deepEqual(model.lichSuGoi[0].contents, [{ role: "user", parts: [{ text: "parabol qua 3 điểm lớp 10" }] }]);

  await xuLy({ cauHoi: "còn bài nào nữa không", lichSu: [{ vai: "user", noiDung: "parabol" }, { vai: "model", noiDung: kq.than.traLoi }] });
  const lan2 = model.lichSuGoi[1].contents;
  assert.deepEqual(lan2.map((c) => c.role), ["user", "model", "user"]);
  assert.equal(lan2[2].parts[0].text, "còn bài nào nữa không");

  await xuLy({ cauHoi: "xin chào" });
  assert.equal(model.lichSuGoi[2].contents.length, 1, "server khong nho gi giua cac yeu cau");
});

test("chat: link bia bi xoa; khong con link nao thi thay bang loi nhan", async () => {
  const log = logGhi();
  const motPhan = chatVoi("A\nhttps://youtu.be/aaaaaaaaa01\nB\nhttps://youtu.be/BIA00000001", log);
  const kq1 = await motPhan.xuLy({ cauHoi: "hoi" });
  assert.deepEqual(kq1.than.videos.map((v) => v.id), ["aaaaaaaaa01"]);
  assert.ok(!kq1.than.traLoi.includes("BIA00000001"));
  assert.deepEqual(kq1.thongTin.daXoa, ["https://youtu.be/BIA00000001"]);
  assert.ok(log.dong.some((d) => d.includes("BIA00000001")), "co ghi log link bi xoa");

  const kq2 = await chatVoi("Bạn xem https://youtu.be/BIA00000001 nhé").xuLy({ cauHoi: "hoi" });
  assert.equal(kq2.ma, 200);
  assert.equal(kq2.than.traLoi, THONG_BAO.khongTimThay);
  assert.deepEqual(kq2.than.videos, []);

  const kq3 = await chatVoi("Bạn đang học lớp mấy?").xuLy({ cauHoi: "hàm số bậc hai" });
  assert.equal(kq3.than.traLoi, "Bạn đang học lớp mấy?", "cau hoi lai khong co link thi giu nguyen");
});

test("chat: che do loc chi dua ung vien vao prompt; che do tat-ca dua ca danh sach; link van kiem voi toan bo id", async () => {
  const layPrompt = taoBoPrompt(cauHinhTest().filePrompt);
  // Model tra link mot video co that nhung KHONG nam trong ung vien: van phai duoc giu
  const traLoi = "Xem https://youtu.be/ccccccccc01";
  const loc = taoModelGia({ traLoi });
  const kq = await taoChat({ model: loc, layDuLieu: () => duLieu, layPrompt, cheDo: "loc", soUngVien: 1, log: logCam })({ cauHoi: "tìm parabol đi qua 3 điểm" });
  assert.deepEqual(videoTrongPrompt(loc.lichSuGoi[0].system).map((v) => v.id), ["aaaaaaaaa01"]);
  assert.equal(kq.thongTin.soUngVien, 1);
  assert.deepEqual(kq.than.videos.map((v) => v.id), ["ccccccccc01"]);

  const tatCa = taoModelGia({ traLoi });
  const kq2 = await taoChat({ model: tatCa, layDuLieu: () => duLieu, layPrompt, cheDo: "tat-ca", log: logCam })({ cauHoi: "tìm parabol đi qua 3 điểm" });
  assert.equal(videoTrongPrompt(tatCa.lichSuGoi[0].system).length, 5);
  assert.deepEqual([kq2.thongTin.cheDo, kq2.thongTin.soUngVien], ["tat-ca", 5]);

  // Cau hoi noi tiep dung cau truoc trong lichSu de chon ung vien
  const tiep = taoModelGia({ traLoi });
  await taoChat({ model: tiep, layDuLieu: () => duLieu, layPrompt, soUngVien: 1, log: logCam })({
    cauHoi: "còn bài nào khác không?",
    lichSu: [{ vai: "user", noiDung: "giới hạn dãy số" }, { vai: "model", noiDung: "đây nhé" }],
  });
  assert.deepEqual(videoTrongPrompt(tiep.lichSuGoi[0].system).map((v) => v.id), ["ccccccccc01"]);
});

test("chat: link bia trong lichSu (do nguoi dung tu dat) khong lam videos co id la", async () => {
  const { xuLy } = chatVoi("Bạn xem lại https://youtu.be/BIA00000001");
  const kq = await xuLy({ cauHoi: "gửi lại link", lichSu: [{ vai: "user", noiDung: "x" }, { vai: "model", noiDung: "https://youtu.be/BIA00000001" }] });
  assert.ok(!JSON.stringify(kq.than).includes("BIA00000001"));
});

test("chat: loi model thanh 429 / 502 / loi nhan", async () => {
  const nem = (loai) => () => {
    throw new LoiModel(loai, "x");
  };
  const kq1 = await chatVoi(nem("het-han-muc")).xuLy({ cauHoi: "hoi" });
  assert.equal(kq1.ma, 429);
  assert.equal(kq1.than.loi, THONG_BAO.hetHanMuc);
  assert.equal(kq1.thongTin.hetHanMuc, true);
  assert.equal((await chatVoi(nem("loi")).xuLy({ cauHoi: "hoi" })).ma, 502);
  assert.equal((await chatVoi(() => { throw new Error("bat ngo"); }).xuLy({ cauHoi: "hoi" })).ma, 502);
  const kq4 = await chatVoi(nem("bi-chan")).xuLy({ cauHoi: "hoi" });
  assert.equal(kq4.ma, 200);
  assert.equal(kq4.than.traLoi, THONG_BAO.biChan);
});

test("chat: chua co du lieu thi bao loi tieng Viet, khong goi model", async () => {
  const model = taoModelGia({ traLoi: "x" });
  const xuLy = taoChat({ model, layDuLieu: () => null, layPrompt: () => "S", log: logCam });
  const kq = await xuLy({ cauHoi: "hoi" });
  assert.equal(kq.ma, 503);
  assert.equal(kq.than.loi, THONG_BAO.chuaCoDuLieu);
  assert.equal(model.lichSuGoi.length, 0);
});
