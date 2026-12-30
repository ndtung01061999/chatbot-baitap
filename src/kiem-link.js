// Kiem tra moi link trong cau tra loi cua model. Chi giu link video / danh sach phat
// co trong du lieu cua kenh (va link trang kenh). Link khac bi xoa.
// Link duoc giu luon duoc viet lai ve dang sach: https://youtu.be/<id> hoac
// https://www.youtube.com/playlist?list=<id>, nen khong con ky tu la hay tham so thua dinh theo.

// Link ung vien, kem dau nhan manh markdown (* _ `) dinh sat hai ben.
const RE_LINK = /[*_`]*(?:(?:https?:\/\/|www\.)[^\s<>"'()\[\]{}*`]+|(?:m\.)?(?:youtu\.be|youtube\.com)\/[^\s<>"'()\[\]{}*`]+)[*`]*/gi;
const RE_DAU = /^(?:https?:\/\/)?(?:www\.|m\.|music\.)?(youtu\.be|youtube\.com)\/(.*)$/i;
const RE_KENH = /^@baitaptoan99(?:\/(?:videos|playlists|featured|shorts|streams))?\/?$/i;
const LINK_KENH = "https://www.youtube.com/@baitaptoan99";
const DO_DAI_ID_VIDEO = 11;

// Duong dan co ".." (ke ca dang ma hoa) hoac gach cheo ma hoa: khong tin.
function duongDanDangNgo(duongDan) {
  let s = duongDan;
  for (let i = 0; i < 3; i++) {
    try {
      const giai = decodeURIComponent(s);
      if (giai === s) break;
      s = giai;
    } catch {
      return true;
    }
  }
  return s.includes("..") || s.includes("\\") || /%2e|%2f|%5c/i.test(duongDan);
}

// Id video dung 11 ky tu [A-Za-z0-9_-]. Neu dai hon chi vi dinh them "_" / "-" o cuoi (dau markdown, dau cau)
// thi uu tien id 11 ky tu co trong du lieu.
function idVideo(doan, duLieu) {
  if (!/^[\w-]+$/.test(doan) || doan.length < DO_DAI_ID_VIDEO) return null;
  if (doan.length === DO_DAI_ID_VIDEO) return doan;
  const dau = doan.slice(0, DO_DAI_ID_VIDEO);
  return /^[_-]+$/.test(doan.slice(DO_DAI_ID_VIDEO)) && duLieu.idVideo.has(dau) ? dau : null;
}

function idDanhSach(doan, duLieu) {
  if (!/^[\w-]+$/.test(doan)) return null;
  if (duLieu.idDanhSach.has(doan)) return doan;
  const bo = doan.replace(/[_-]+$/, "");
  return bo && duLieu.idDanhSach.has(bo) ? bo : doan;
}

// Phan loai mot link. Tra { loai: "video" | "danh-sach" | "kenh", id } hoac null neu khong nhan ra / khong tin duoc.
// (Chua kiem id co trong du lieu hay khong, tru viec chon giua cac cach cat id.)
export function tachLinkYoutube(link, duLieu = { idVideo: new Map(), idDanhSach: new Map() }) {
  const m = String(link).match(RE_DAU);
  if (!m) return null;
  const may = m[1].toLowerCase();
  const [truocDau, ...sauDau] = m[2].split("#")[0].split("?");
  const duongDan = truocDau;
  const truyVan = sauDau.join("?");
  if (duongDanDangNgo(duongDan)) return null;

  if (may === "youtu.be") {
    const id = idVideo(duongDan, duLieu);
    return id ? { loai: "video", id } : null;
  }
  if (RE_KENH.test(duongDan)) return { loai: "kenh", id: "baitaptoan99" };
  const duong = duongDan.match(/^(?:shorts|embed|live|v)\/([^/]+)\/?$/i);
  if (duong) {
    const id = idVideo(duong[1], duLieu);
    return id ? { loai: "video", id } : null;
  }
  const thamSo = new URLSearchParams(truyVan);
  if (/^watch\/?$/i.test(duongDan)) {
    const cacV = thamSo.getAll("v");
    if (cacV.length !== 1) return null; // khong co v, hoac v lap lai
    const id = idVideo(cacV[0], duLieu);
    return id ? { loai: "video", id } : null;
  }
  if (/^playlist\/?$/i.test(duongDan)) {
    const cacDs = thamSo.getAll("list");
    if (cacDs.length !== 1) return null;
    const id = idDanhSach(cacDs[0], duLieu);
    return id ? { loai: "danh-sach", id } : null;
  }
  return null;
}

// Tra { vanBan, videos: [{ id, ten, link }], soLinkGiu, daXoa: [link] }
export function kiemLink(vanBan, duLieu) {
  const videos = [];
  const daThay = new Set();
  const daXoa = [];
  let soLinkGiu = 0;
  const DANH_DAU = "\u0000";

  let moi = String(vanBan).replace(RE_LINK, (khop) => {
    const tran = khop.replace(/^[*_`]+/, "").replace(/[*`]+$/, ""); // bo dau nhan manh markdown hai ben
    const duoi = tran.match(/[.,;:!?…]+$/)?.[0] ?? ""; // dau cau dinh sau link
    const link = duoi ? tran.slice(0, -duoi.length) : tran;

    const yt = tachLinkYoutube(link, duLieu);
    if (yt?.loai === "kenh") return LINK_KENH + duoi;
    if (yt?.loai === "video" && duLieu.idVideo.has(yt.id)) {
      soLinkGiu++;
      if (!daThay.has(yt.id)) {
        daThay.add(yt.id);
        const v = duLieu.idVideo.get(yt.id);
        videos.push({ id: v.id, ten: v.ten, link: `https://youtu.be/${v.id}` });
      }
      return `https://youtu.be/${yt.id}${duoi}`; // viet lai: bo tham so thua (ke ca list= la)
    }
    if (yt?.loai === "danh-sach" && duLieu.idDanhSach.has(yt.id)) {
      soLinkGiu++;
      return `https://www.youtube.com/playlist?list=${yt.id}${duoi}`;
    }
    daXoa.push(link);
    return DANH_DAU;
  });

  if (daXoa.length > 0) {
    moi = moi
      .split("\n")
      .map((dong) => {
        if (!dong.includes(DANH_DAU)) return dong;
        const con = dong.replaceAll(DANH_DAU, "").replace(/[ \t]{2,}/g, " ").trimEnd();
        // Dong chi con nhan "Link:" hoac dau cau thi bo ca dong.
        return /^[\s\-–•*:.,]*(?:link(?:\s+video)?|xem(?:\s+tại)?(?:\s+đây)?)?[\s:：\-–.,]*$/i.test(con) ? null : con;
      })
      .filter((dong) => dong !== null)
      .join("\n")
      .replace(/\n{3,}/g, "\n\n")
      .trim();
  }

  return { vanBan: moi, videos, soLinkGiu, daXoa };
}
