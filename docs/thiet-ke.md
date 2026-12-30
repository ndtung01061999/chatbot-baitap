# Thiết kế chatbot kênh Bài Tập Toán

## Mục tiêu

Học sinh hỏi bằng lời của mình, chatbot gửi lại tối đa 3 video của kênh giải đúng dạng bài đó, kèm link. Chatbot không tự giải bài, không gửi link ngoài danh sách của kênh.

Kênh: https://www.youtube.com/@baitaptoan99 (video giải bài tập toán lớp 7 đến 11).

## Triển khai trên Vercel (bổ sung, ưu tiên hơn các mục bên dưới khi mâu thuẫn)

Chủ kênh muốn đẩy lên Vercel. Vercel chạy code dạng hàm serverless: mỗi yêu cầu có thể rơi vào một bản chạy khác nhau, nên server không giữ được trạng thái trong RAM một cách đáng tin.

- `api/chat.js`, `api/suc-khoe.js`: hàm Vercel, `export default async function handler(req, res)`.
- `public/index.html`: Vercel phục vụ tĩnh.
- `server.mjs`: chỉ để chạy trên máy. Nó gọi đúng các hàm trong `api/`, nên máy và Vercel chạy cùng một code.
- `vercel.json`: thời gian tối đa 30 giây cho mỗi hàm, đóng gói kèm `data/` và `prompts/`.
- Biến môi trường (`GEMINI_API_KEY`, `GEMINI_MODELS`) đặt trong trang quản trị Vercel. File `.env` chỉ dùng trên máy và không được đẩy lên.
- **Lịch sử hội thoại do trình duyệt giữ** và gửi kèm mỗi câu hỏi: `{ cauHoi, lichSu: [{ vai: "user" | "model", noiDung }] }`. Server kiểm tra chặt (tối đa 12 mục, mỗi mục tối đa 2.000 ký tự). Bỏ `src/phien.mjs`.
- **Giới hạn theo IP và bảng model tạm nghỉ chỉ còn là "cố gắng hết mức"** trên từng bản chạy còn ấm. Chuỗi model dự phòng vẫn hoạt động khi bảng trống: gặp 429 hoặc 404 thì thử model kế tiếp ngay trong cùng yêu cầu. Muốn giới hạn chắc chắn thì về sau dùng tính năng rate limit của Vercel Firewall hoặc một kho lưu ngoài.
- Code chạy trên Vercel không dùng tính năng mới hơn Node 20.

## Lọc trước danh sách video (bổ sung, ưu tiên hơn các mục bên dưới khi mâu thuẫn)

Dữ liệu thật: 1.997 video, 52 danh sách phát. Cả danh sách chiếm 53.198 token Gemini (đo bằng `countTokens`), quá nhiều để gửi trong mỗi câu hỏi ở gói miễn phí.

- Biến `CHE_DO_DANH_SACH`: `loc` (mặc định) hoặc `tat-ca` (gửi cả danh sách).
- Chế độ `loc`: trước khi gọi model, server tự chọn tối đa `SO_UNG_VIEN` (mặc định 300) video ứng viên bằng so khớp từ khóa không dấu, có nhận biết lớp, bảng viết tắt và từ đồng nghĩa. Không gọi mạng, không cần vector.
- System prompt gồm: hướng dẫn, rồi bảng tổng quan mọi danh sách phát (luôn có), rồi các video ứng viên.
- Kiểm tra link vẫn đối chiếu với toàn bộ dữ liệu.
- `npm run danh-gia` chạy được ở cả hai chế độ để so sánh tỉ lệ đúng và lượng token.
- Script lấy dữ liệu đọc thẳng trang YouTube bằng `fetch`, không dùng `yt-dlp`.

## Quyết định chính

| Quyết định | Lý do | Phương án đã loại |
|---|---|---|
| Node.js thuần, không dependency | Chủ kênh muốn nhẹ. Node 26 có sẵn `http`, `fetch`, `node:test`, `process.loadEnvFile` | Express, Next.js: thừa cho một API và một trang tĩnh |
| Gọi Gemini bằng REST qua `fetch` | Không cần cài SDK, dễ thay nhà cung cấp | SDK `@google/genai` |
| Đưa cả danh sách video vào system prompt | Dữ liệu nhỏ, model đọc cả danh sách thì chọn chính xác hơn tìm kiếm | Vector search: chỉ cần khi danh sách quá lớn so với hạn mức chữ |
| Không dùng công cụ (tool calling) | Chatbot chỉ cần chọn bài trong danh sách đã có sẵn trong prompt | Vòng lặp agent |
| Chuỗi model dự phòng | Gói miễn phí có hạn mức riêng cho từng model; hết model này thì chuyển model khác | Một model cố định |
| Server kiểm tra lại mọi link trong câu trả lời | Model có thể bịa id video; link hỏng làm mất lòng tin | Chỉ dặn trong prompt |
| Lịch sử hội thoại giữ trong RAM | Đủ cho một server nhỏ; mất khi khởi động lại là chấp nhận được | Database |

## Cấu trúc thư mục

```
server.mjs                  Khởi động HTTP server
src/cau-hinh.mjs            Đọc .env, giá trị mặc định
src/du-lieu.mjs             Đọc data/*.json, dựng danh sách dạng chữ cho prompt, tập id hợp lệ
src/prompt.mjs              Ghép prompts/system.md với danh sách video
src/gemini.mjs              Gọi Gemini, chuỗi model dự phòng
src/model-gia.mjs           Model giả lập cho test (không gọi mạng)
src/phien.mjs               Lịch sử hội thoại theo phiên
src/gioi-han.mjs            Giới hạn số câu hỏi theo IP
src/kiem-link.mjs           Kiểm tra link trong câu trả lời
src/chat.mjs                Xử lý một câu hỏi: ghép các phần trên
public/index.html           Trang chat (HTML, CSS, JS trong một file)
prompts/system.md           System prompt, chỉnh được mà không sửa code
data/videos.json            [{ id, ten, link, lop, lopSuyDoan, chuDe: [] }]
data/playlists.json         [{ id, ten, link, lop, soVideo }]
scripts/cap-nhat-du-lieu.mjs  Lấy lại dữ liệu kênh bằng yt-dlp
test/*.test.mjs             Test bằng node:test
test/cau-hoi-mau.json       Câu hỏi mẫu kèm video mong đợi
test/danh-gia.mjs           Chạy câu hỏi mẫu với Gemini thật, báo tỉ lệ đúng
```

## API

`POST /api/chat`

- Yêu cầu: `{ "phien": "<chuỗi ngẫu nhiên do trình duyệt tạo>", "cauHoi": "<tối đa 1000 ký tự>" }`
- Thành công 200: `{ "traLoi": "<chữ>", "videos": [{ "id", "ten", "link" }] }`
  - `videos` là các video hợp lệ mà câu trả lời nhắc tới, để trang chat hiện thành thẻ bấm được.
- Lỗi: `{ "loi": "<thông báo tiếng Việt cho người dùng>" }` với mã 400 (đầu vào sai), 429 (vượt giới hạn hoặc mọi model đều hết hạn mức), 502 (Gemini lỗi).

`GET /` trả `public/index.html`. `GET /api/suc-khoe` trả `{ ok: true, soVideo, model }`.

Các đường dẫn khác trả 404. Không phục vụ file ngoài `public/`.

## Gọi Gemini

```
POST https://generativelanguage.googleapis.com/v1beta/models/{model}:generateContent
Header: x-goog-api-key: <GEMINI_API_KEY>
Body: {
  "systemInstruction": { "parts": [{ "text": "<system prompt + danh sách video>" }] },
  "contents": [ { "role": "user" | "model", "parts": [{ "text": "..." }] }, ... ],
  "generationConfig": { "temperature": 0.2, "maxOutputTokens": 4096 }
}
Trả lời: candidates[0].content.parts[].text
```

Lập trình viên cần đối chiếu định dạng này với tài liệu hiện hành của Gemini trước khi viết, và gọi thử thật một lần.

### Chuỗi model dự phòng

- `.env` có `GEMINI_MODELS` là danh sách tên model, ưu tiên từ trái sang phải.
- Gọi model đầu tiên chưa bị đánh dấu hết hạn mức.
- Nếu Gemini trả 429 (hết hạn mức) hoặc 404 (model không tồn tại hoặc không có trong gói miễn phí): đánh dấu model đó tạm nghỉ rồi thử model kế tiếp ngay trong cùng yêu cầu.
  - 429 có kèm thời gian chờ (`retryDelay`) ngắn thì nghỉ đúng khoảng đó; hết hạn mức theo ngày thì nghỉ 1 giờ rồi thử lại.
  - 404 thì nghỉ đến khi khởi động lại server.
- Lỗi 500, 503 hoặc lỗi mạng: thử lại model đó một lần, vẫn lỗi thì chuyển model kế tiếp.
- Mọi model đều nghỉ: trả 429 cho người dùng với lời nhắn thử lại sau.
- Ghi log mỗi lần chuyển model (tên model, mã lỗi), không ghi API key.

## System prompt và dữ liệu

`prompts/system.md` chứa phần hướng dẫn. Server ghép vào cuối:

1. Danh sách phát: `lớp | tên | link`
2. Danh sách video, nhóm theo lớp rồi theo chủ đề để tiết kiệm chữ:

```
## Lớp 10 — Hàm số bậc hai
abc123XYZ_0 | 10 11 B 9 a Đồ thị Parabol đi qua 3 điểm Hệ phương trình 3 ẩn
```

Prompt dặn model ghi link dạng `https://youtu.be/<id>`.

System prompt giống hệt nhau giữa các yêu cầu (không chèn ngày giờ hay tên người dùng), để Gemini tận dụng được cache ngầm.

## Kiểm tra link

Sau khi nhận câu trả lời, server tìm mọi link YouTube (`youtu.be/<id>`, `youtube.com/watch?v=<id>`, `youtube.com/playlist?list=<id>`):

- Id có trong dữ liệu: giữ, và thêm video vào `videos` của phản hồi.
- Id không có trong dữ liệu: xóa link khỏi câu trả lời và ghi log. Nếu sau khi xóa không còn link nào, thay câu trả lời bằng lời nhắn rằng chưa tìm được video phù hợp.

## Phiên và giới hạn

- Phiên: giữ tối đa 6 lượt hỏi đáp gần nhất, tự xóa sau 30 phút không hoạt động, tối đa 5.000 phiên trong RAM.
- Giới hạn theo IP: 10 câu mỗi phút và 60 câu mỗi ngày (chỉnh qua `.env`). Vượt thì trả 429.
- Thân yêu cầu tối đa 64 KB.

## Trang chat

Một file HTML, dùng được trên điện thoại. Hiện câu trả lời bằng `textContent` (không chèn HTML từ model), tự chuyển link thành thẻ `<a>` mở tab mới. Video trong `videos` hiện thành thẻ có ảnh thu nhỏ `https://i.ytimg.com/vi/<id>/mqdefault.jpg`, tên và nút mở. Có vài câu hỏi gợi ý sẵn để học sinh bấm thử.

## Kiểm thử

- `npm test`: test đơn vị và test API bằng model giả lập, không gọi mạng, không cần key.
- `npm run danh-gia`: chạy `test/cau-hoi-mau.json` với Gemini thật. Mỗi câu hỏi đạt khi ít nhất một video mong đợi nằm trong `videos` trả về. Báo tỉ lệ đạt, danh sách câu trượt, số link bị xóa vì bịa, và model nào đã trả lời. Gọi tuần tự có nghỉ giữa các câu để không chạm hạn mức theo phút.

## Việc để sau

- Nối Zalo OA, Messenger hoặc Telegram.
- Đưa lên máy chủ công khai (cần HTTPS và giới hạn chặt hơn).
- Tìm kiếm trước khi gọi model, nếu danh sách video vượt hạn mức chữ của gói miễn phí.
