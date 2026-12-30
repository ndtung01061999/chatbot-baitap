// Loc truoc tai may (khong goi mang): voi moi cau hoi, chon ra mot so video ung vien
// de dua vao prompt, thay vi gui ca ~2.000 video cho model moi lan.

// ---- Bang de sua: tu viet tat / cach viet khac -> dang chuan. Ap dung cho CA cau hoi va ten video,
// nen hai ben luon khop nhau. Viet khong dau, chu thuong; ve trai co the gom nhieu tu.
export const TU_DONG_NGHIA = [
  ["vi et", "viete"],
  ["viet", "viete"], // "viết" (dong tu, co dau) duoc tach rieng truoc khi bo dau, xem chuanHoa()
  ["viete", "viete"],
  ["hdt", "hang dang thuc"],
  ["pt", "phuong trinh"],
  ["hpt", "he phuong trinh"],
  ["bpt", "bat phuong trinh"],
  ["ptdt", "phuong trinh duong thang"],
  ["gtln", "gia tri lon nhat gtln"],
  ["gtnn", "gia tri nho nhat gtnn"],
  ["dths", "do thi ham so"],
  ["tgv", "tam giac vuong"],
  ["hbh", "hinh binh hanh"],
  ["hcn", "hinh chu nhat"],
  ["vector", "vecto"],
  ["vec to", "vecto"],
  ["pitago", "pytago"],
  ["pi ta go", "pytago"],
  ["py ta go", "pytago"],
  ["pythagoras", "pytago"],
  ["thales", "talet"],
  ["ta let", "talet"],
  ["talets", "talet"],
  ["parapol", "parabol"],
  ["dao ham", "daoham dao ham"],
];

// ---- Bang de sua: tu dem, khong tinh diem.
// Can than khi them: sau khi bo dau, tu dem co the trung voi tu toan hoc. Vi vay KHONG dua vao day:
// do/thi (đồ thị), ve (vẽ), tap (tập hợp), hoc (hình học), dang (hằng đẳng thức, đồng dạng), cach (khoảng cách),
// tu (tử số, tứ giác), trong (trọng tâm), day (dãy số, đáy), the (thể tích, phương pháp thế), can (căn).
// Nhung tu do neu chi la tu dem thi da co trong so thap vi xuat hien o rat nhieu ten video.
export const TU_BO_QUA = new Set(
  ("bai giai video tim cho em minh lop toan la cua co khong nao lam sao nhu voi va cac nhung mot o a oi giup muon xem " +
    "duoc nay gi hay de hoi ban xin chao nhe toi con khac nua them ah nhi vay roi " +
    "khi neu thay anh chi biet ra den tren duoi vao theo ay kia")
    .split(" "),
);

const RE_THAY = TU_DONG_NGHIA.map(([tu, thanh]) => [new RegExp(`(?<![a-z0-9])${tu.replace(/ /g, " +")}(?![a-z0-9])`, "g"), thanh]);

// Chu thuong, bo dau tieng Viet, tach thanh cac tu chu-so, roi doi ve dang chuan theo bang tren.
export function chuanHoa(chu) {
  let s = String(chu ?? "").normalize("NFC").toLowerCase();
  // "viết" (dong tu) khac "Vi-ét" (dinh ly): giu rieng de khong lan sang "viete"
  s = s.replace(/(?<![\p{L}\p{N}])viết(?![\p{L}\p{N}])/gu, " vietdt ");
  s = s
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/đ/g, "d")
    .replace(/[^a-z0-9]+/g, " ")
    .trim();
  for (const [re, thanh] of RE_THAY) s = s.replace(re, thanh);
  return s ? s.split(/ +/) : [];
}

// Tu chi so luong: "toán 10 câu", "toán 8 điểm" khong phai la lop.
const TU_DEM = "cau|diem|bai|an|de|phan|y|phut|nghiem|chu|so|buoc|cach|dang|vi du";

// Lop duoc nhac trong cau hoi: "lớp 9", "lop 9", "toán 10", "khối 8", "l9", "thi vào 10" (= lop 9). Khong co thi null.
// Thu tu uu tien: "lớp N" noi ro (khong dung sau chu "vào") > "vào 10" (= lop 9) > "khối N", "toán N", "lN".
export function timLop(chu) {
  const s = String(chu ?? "")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[đĐ]/g, "d")
    .toLowerCase();
  const hopLe = (m) => {
    const lop = m ? Number(m[1]) : NaN;
    return lop >= 6 && lop <= 12 ? lop : null;
  };
  const ro = hopLe(s.match(/(?<![a-z0-9])(?<!vao +)lop\s*(\d{1,2})(?![0-9])/));
  if (ro !== null) return ro;
  if (/(?<![a-z0-9])vao +(?:lop +)?10(?![0-9])/.test(s)) return 9;
  const khoi = hopLe(s.match(/(?<![a-z0-9])(?:khoi|l)\s*(\d{1,2})(?![0-9])/));
  if (khoi !== null) return khoi;
  // "toán 10" la lop, nhung "bài toán 8 điểm", "giải toán 10 câu" thi khong.
  return hopLe(s.match(new RegExp(`(?<![a-z0-9])(?<!bai +)toan\\s*(\\d{1,2})(?![0-9])(?! *(?:${TU_DEM})(?![a-z0-9]))`)));
}

const laSo = (t) => /^\d+$/.test(t);

function tuCoNghia(cacTu) {
  return cacTu.filter((t) => !TU_BO_QUA.has(t) && (t.length > 1 || laSo(t)));
}

// Chon `soLuong` video trai deu tren cac chu de (giu thu tu goc trong moi chu de).
function traiDeu(videos, soLuong) {
  const nhom = new Map();
  for (const v of videos) {
    const k = v.chuDe?.[0] ?? "";
    if (!nhom.has(k)) nhom.set(k, []);
    nhom.get(k).push(v);
  }
  const hang = [...nhom.values()];
  const chon = [];
  for (let i = 0; chon.length < soLuong; i++) {
    let them = false;
    for (const ds of hang) {
      if (i < ds.length && chon.length < soLuong) {
        chon.push(ds[i]);
        them = true;
      }
    }
    if (!them) break;
  }
  return chon;
}

// Tinh san trong so tu (kieu IDF) mot lan khi nap du lieu.
const TI_LE_LOP_KHAC = 0.2; // toi da 20% so ung vien danh cho video khop manh o lop khac
const NGUONG_KHOP_MANH = 0.6; // "khop manh" = dat it nhat 60% tong trong so cac tu khoa cua cau hoi
const SO_TU_KHOA_DU = 3; // cau hoi co it hon ngan nay tu khoa thi muon them tu cac cau truoc

export function taoBoLoc(videos) {
  const N = videos.length;
  const df = new Map();
  const muc = videos.map((v, thuTu) => {
    const cacTu = chuanHoa(`${v.ten} . ${(v.chuDe ?? []).join(" . ")}`);
    const tu = new Set(cacTu);
    const cap = new Set();
    for (let i = 0; i + 1 < cacTu.length; i++) cap.add(`${cacTu[i]} ${cacTu[i + 1]}`);
    for (const t of tu) df.set(t, (df.get(t) ?? 0) + 1);
    return { v, thuTu, tu, cap };
  });
  const mucTheoVideo = new Map(muc.map((m) => [m.v, m]));
  const trongSo = (t) => {
    const n = df.get(t);
    if (!n) return 0;
    const w = Math.log(1 + N / n);
    return laSo(t) ? w * 0.3 : w; // so hay trung voi ma sap xep o dau ten video
  };

  // cauHoi: chuoi; cauTruoc: cac cau hoi truoc cua hoc sinh (cu -> moi), chi dung lam chu.
  // Tra { videos (theo thu tu goc), lop, soDiem: so video co diem > 0 }
  function chon(cauHoi, { cauTruoc = [], soUngVien = 300 } = {}) {
    let lop = timLop(cauHoi);
    for (let i = cauTruoc.length - 1; lop === null && i >= 0; i--) lop = timLop(cauTruoc[i]);

    let tuHoi = tuCoNghia(chuanHoa(cauHoi));
    // Cau hoi noi tiep ("con bai nao khac khong?", "nua di") khong co tu khoa: lui dan ve cac cau truoc
    // (moi nhat truoc) cho den khi du tu khoa.
    const soTuKhoa = () => new Set(tuHoi.filter((t) => !laSo(t) && trongSo(t) > 0)).size;
    for (let i = cauTruoc.length - 1; i >= 0 && soTuKhoa() < SO_TU_KHOA_DU; i--) {
      tuHoi = [...tuHoi, ...tuCoNghia(chuanHoa(cauTruoc[i]))];
    }
    const tuRieng = [...new Set(tuHoi)].filter((t) => trongSo(t) > 0);
    const capHoi = [];
    for (let i = 0; i + 1 < tuHoi.length; i++) capHoi.push([tuHoi[i], tuHoi[i + 1]]);
    const tongTrongSo = tuRieng.filter((t) => !laSo(t)).reduce((tong, t) => tong + trongSo(t), 0);

    const trongLop = (m) => lop === null || m.v.lop === lop || m.v.lop === null || m.v.lop === undefined;
    const pham = lop === null ? muc : muc.filter(trongLop);
    const theoThuTu = (ds) => [...ds].sort((a, b) => a.thuTu - b.thuTu).map((m) => m.v);
    const theoDiem = (a, b) => b.diem - a.diem || a.m.thuTu - b.m.thuTu;

    const coDiem = []; // trong pham vi lop
    const lopKhac = []; // khop manh nhung o lop khac
    let soManhTrongLop = 0;
    for (const m of muc) {
      let diemChu = 0;
      let diemSo = 0; // so chi duoc cong khi da khop it nhat mot tu chu (so hay trung ma sap xep dau ten)
      for (const t of tuRieng) {
        if (!m.tu.has(t)) continue;
        if (laSo(t)) diemSo += trongSo(t);
        else diemChu += trongSo(t);
      }
      if (diemChu <= 0) continue;
      const manh = tongTrongSo > 0 && diemChu >= NGUONG_KHOP_MANH * tongTrongSo;
      let diem = diemChu + diemSo;
      for (const [a, b] of capHoi) if (m.cap.has(`${a} ${b}`)) diem += 0.5 * Math.min(trongSo(a), trongSo(b));
      if (trongLop(m)) {
        coDiem.push({ m, diem });
        if (manh) soManhTrongLop++;
      } else if (manh) {
        lopKhac.push({ m, diem });
      }
    }

    // Lop la uu tien manh chu khong phai buc tuong: khi lop da biet co it video khop manh,
    // nhan them video khop manh o lop khac (vi du parabol xep o lop 10 cho cau hoi lop 9).
    const choLopKhac = Math.max(0, Math.floor(TI_LE_LOP_KHAC * soUngVien) - soManhTrongLop);
    const themLopKhac = (soCho) => lopKhac.sort(theoDiem).slice(0, Math.max(0, Math.min(choLopKhac, soCho))).map((x) => x.m);

    let chonRa;
    if (lop !== null && pham.length <= soUngVien) {
      chonRa = [...pham, ...themLopKhac(soUngVien - pham.length)];
    } else if (coDiem.length > 0) {
      const them = themLopKhac(soUngVien);
      chonRa = [...coDiem.sort(theoDiem).slice(0, soUngVien - them.length).map((x) => x.m), ...them];
    } else if (lop !== null) {
      // Lop da biet nhung khong video nao trong lop khop: trai deu tren cac chu de cua lop, kem video khop manh o lop khac.
      const them = themLopKhac(soUngVien);
      chonRa = [...traiDeu(pham.map((m) => m.v), soUngVien - them.length).map((v) => mucTheoVideo.get(v)), ...them];
    } else {
      return { videos: [], lop: null, soDiem: 0 };
    }
    return { videos: theoThuTu(chonRa), lop, soDiem: coDiem.length };
  }

  return { chon, trongSo };
}
