// Gioi han so cau hoi theo IP: moi phut va moi ngay.
// Giu trong RAM: tren Vercel moi ban sao cua ham co bang rieng va mat khi ban sao bi xoa,
// nen day chi la gioi han "co gang het muc" (best effort).

const MOT_PHUT = 60 * 1000;
const MOT_NGAY = 24 * 60 * 60 * 1000;

export function taoGioiHan({ moiPhut = 10, moiNgay = 60, toiDaIp = 10_000, now = Date.now } = {}) {
  const kho = new Map(); // ip -> { phut: [thoi diem], batDauNgay, soNgay }

  // Tra { duocPhep: true } va tinh mot cau, hoac { duocPhep: false, lyDo: "phut" | "ngay" }.
  function kiemTra(ip) {
    const t = now();
    let b = kho.get(ip);
    if (!b) {
      b = { phut: [], batDauNgay: t, soNgay: 0 };
      kho.set(ip, b);
      // Bang khong duoc lon vo han: day IP cu nhat ra (Map giu thu tu chen).
      while (kho.size > toiDaIp) kho.delete(kho.keys().next().value);
    }
    if (t - b.batDauNgay >= MOT_NGAY) {
      b.batDauNgay = t;
      b.soNgay = 0;
    }
    b.phut = b.phut.filter((x) => t - x < MOT_PHUT);
    if (b.soNgay >= moiNgay) return { duocPhep: false, lyDo: "ngay" };
    if (b.phut.length >= moiPhut) return { duocPhep: false, lyDo: "phut" };
    b.phut.push(t);
    b.soNgay++;
    return { duocPhep: true };
  }

  function don() {
    const t = now();
    for (const [ip, b] of kho) if (t - b.batDauNgay >= MOT_NGAY) kho.delete(ip);
  }

  return { kiemTra, don, soIp: () => kho.size };
}
