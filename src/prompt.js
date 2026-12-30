// Ghep system prompt: prompts/system.md + tong quan danh sach phat (co dinh) + cac dong video (thay doi).
// Phan co dinh luon dung truoc va giong het nhau giua cac yeu cau (khong chen ngay gio hay ten nguoi dung)
// de Gemini tan dung duoc cache ngam; phan thay doi theo cau hoi dung cuoi.

import { readFileSync } from "node:fs";
import { dungDongVideo } from "./du-lieu.js";

export function ghepPhanCoDinh(huongDan, tongQuan) {
  return `${huongDan.trim()}\n\n${tongQuan}\n`;
}

// cheDo: "loc" (videos la tap ung vien da loc truoc) | "tat-ca" (videos la toan bo kenh)
export function ghepPhanVideo(videos, { cheDo, tongSoVideo }) {
  if (cheDo === "tat-ca") {
    return `\n# Danh sách video của kênh (mỗi dòng: mã video | tên video)\nĐây là toàn bộ ${tongSoVideo} video của kênh.\n\n${dungDongVideo(videos)}\n`;
  }
  if (videos.length === 0) {
    return (
      `\n# Danh sách video (mỗi dòng: mã video | tên video)\n` +
      `Kênh có khoảng ${tongSoVideo} video, nhưng với câu hỏi này chưa chọn được video nào để đưa vào đây. ` +
      `Đừng gửi link video nào. Hãy hỏi lại học sinh đang học lớp mấy và dạng toán gì, hoặc gửi danh sách phát gần nhất ở trên.\n`
    );
  }
  return (
    `\n# Danh sách video (mỗi dòng: mã video | tên video)\n` +
    `Đây là ${videos.length} video đã được chọn sẵn cho câu hỏi này trong khoảng ${tongSoVideo} video của kênh, không phải toàn bộ kênh. ` +
    `Nếu không video nào bên dưới phù hợp, hãy nói thẳng là chưa tìm thấy và gửi danh sách phát gần nhất ở trên.\n\n` +
    `${dungDongVideo(videos)}\n`
  );
}

// Tra ve ham layPrompt(duLieu, videos, cheDo). Phan co dinh duoc nho theo tung doi tuong du lieu.
export function taoBoPrompt(filePrompt) {
  const huongDan = readFileSync(filePrompt, "utf8");
  const nho = new WeakMap();
  return function layPrompt(duLieu, videos = duLieu.videos, cheDo = "tat-ca") {
    if (!nho.has(duLieu)) nho.set(duLieu, ghepPhanCoDinh(huongDan, duLieu.tongQuan));
    return nho.get(duLieu) + ghepPhanVideo(videos, { cheDo, tongSoVideo: duLieu.videos.length });
  };
}
