# Chatbot kênh Bài Tập Toán

Học sinh hỏi bằng lời của mình, chatbot gửi lại tối đa 3 video của kênh
[Bài Tập Toán](https://www.youtube.com/@baitaptoan99) giải đúng dạng bài đó. Chatbot không tự giải bài
và chỉ gửi link có trong danh sách video của kênh.

Viết bằng Node.js thuần, không cần cài thêm gói nào (không có `npm install`). Cần Node 20.12 trở lên.

## Chạy ở máy

1. Chép `.env.example` thành `.env` rồi điền `GEMINI_API_KEY` (lấy ở Google AI Studio).
2. Lấy dữ liệu kênh nếu chưa có thư mục `data/` (xem mục "Cập nhật dữ liệu").
3. Chạy:

```
npm start
```

Mở http://localhost:3000 (đổi cổng bằng `PORT` trong `.env`).

Muốn xem thử giao diện mà không tốn lượt gọi Gemini: `MODEL_GIA=1 npm start`
(chatbot giả lập, chỉ tìm video theo từ khóa).

## Chạy test

```
npm test
```

Test dùng model giả lập và dữ liệu mẫu trong `test/du-lieu-mau/`, không gọi mạng, không cần key.

```
npm run danh-gia
npm run danh-gia -- --che-do ca-hai --gioi-han 5 --nghi 10 --bo-hanh-vi
```

Chạy các câu hỏi trong `test/cau-hoi-mau.json` với Gemini thật (có tốn hạn mức) rồi báo tỉ lệ trả lời đúng,
tổng token đầu vào, số link bị xóa và model nào đã trả lời. Tham số:

- `--che-do loc` (mặc định), `--che-do tat-ca`, hoặc `--che-do ca-hai` để chạy lần lượt cả hai rồi so sánh
- `--gioi-han N`: chỉ chạy N câu đầu
- `--nghi GIÂY`: nghỉ giữa các câu (mặc định 5)
- `--bo-hanh-vi`: bỏ các câu kiểm tra hành vi (những câu không chấm điểm, chỉ in ra để người đọc đánh giá)
- `--han-cho GIÂY`: mặc định lệnh chờ đúng như bản chạy thật (15 giây mỗi lần gọi, 27 giây mỗi câu); thêm tham số này để chờ lâu hơn

Khi mọi model đều hết hạn mức, lệnh dừng sớm và in kết quả của phần đã chạy.

## Chatbot chọn video thế nào

Kênh có khoảng 2.000 video. Gửi cả danh sách cho Gemini ở mỗi câu hỏi tốn hơn 50.000 token, quá nhiều với gói
miễn phí. Vì vậy server lọc trước ngay tại chỗ (không gọi mạng): nhận ra lớp trong câu hỏi, so từ khóa với tên
video và chủ đề (không phân biệt dấu, hiểu vài chữ viết tắt như hpt, hđt, vi-ét), rồi chỉ gửi tối đa 300 video
ứng viên kèm danh sách phát của kênh. Gemini chọn trong số đó.

- `CHE_DO_DANH_SACH=loc` (mặc định) hoặc `tat-ca` (gửi cả danh sách như thiết kế ban đầu)
- `SO_UNG_VIEN=300`: số video ứng viên tối đa
- Bảng chữ viết tắt và từ đệm nằm ở đầu file `src/loc-truoc.js`, sửa được dễ dàng.

Mọi link trong câu trả lời vẫn được kiểm tra với toàn bộ video và danh sách phát của kênh; link lạ bị xóa.

## Cập nhật dữ liệu

Khi kênh có video mới:

```
npm run du-lieu
```

Lệnh này đọc thẳng từ YouTube, không cần cài thêm gì và không cần key. Nó chỉ lấy tên và mã video
(không tải video) rồi ghi vào `data/videos.json` và `data/playlists.json`. Sau đó đưa thư mục `data/` lên lại (commit rồi push,
hoặc deploy lại) để bản trên Vercel dùng dữ liệu mới.

## Đưa lên Vercel

1. Đưa thư mục này lên một repo GitHub (file `.env` đã nằm trong `.gitignore` nên không bị đưa lên).
   Nhớ đưa cả thư mục `data/`.
2. Vào vercel.com, chọn Add New > Project, rồi Import repo đó. Framework Preset để "Other",
   không cần sửa lệnh build.
3. Trong Environment Variables, thêm:
   - `GEMINI_API_KEY`: khóa Gemini của bạn
   - `GEMINI_MODELS`: danh sách model cách nhau bằng dấu phẩy, ưu tiên từ trái sang phải
     (ví dụ `gemini-flash-lite-latest,gemini-flash-latest`)
4. Bấm Deploy. Xong thì mở địa chỉ Vercel cấp; kiểm tra nhanh bằng `/api/suc-khoe`.

Trên Vercel: trang chat là `public/index.html`, API là `api/chat.js` và `api/suc-khoe.js`.
File `server.mjs` chỉ dùng khi chạy ở máy và gọi đúng hai hàm API đó.

Tùy chọn thêm (Environment Variables): `GIOI_HAN_PHUT` (mặc định 10 câu mỗi phút cho mỗi IP),
`GIOI_HAN_NGAY` (mặc định 60 câu mỗi ngày cho mỗi IP), `CHE_DO_DANH_SACH`, `SO_UNG_VIEN`.

### Điều cần biết khi chạy trên Vercel

- Server không lưu cuộc trò chuyện. Trình duyệt giữ lịch sử và gửi kèm mỗi câu hỏi (tối đa 6 lượt gần nhất).
  Tải lại trang là bắt đầu cuộc trò chuyện mới.
- Giới hạn số câu hỏi theo IP và bảng "model đang tạm nghỉ vì hết hạn mức" chỉ nằm trong bộ nhớ của
  từng bản chạy. Vercel có thể chạy nhiều bản cùng lúc và xóa bản đang rảnh, nên hai thứ này chỉ là
  cố gắng hết mức, không phải giới hạn chắc chắn. Hạn mức thật sự vẫn do gói Gemini quyết định.
- Khi một model hết hạn mức (lỗi 429) hoặc không tồn tại (lỗi 404), chatbot thử ngay model kế tiếp trong
  `GEMINI_MODELS` trong cùng câu hỏi đó. Mọi model đều hết thì học sinh nhận lời nhắn thử lại sau.
  Model trả lời quá chậm hoặc báo lỗi máy chủ cũng được cho nghỉ vài phút. Nên để `gemini-flash-lite-latest`
  đứng đầu: nó nhanh và có hạn mức miễn phí rộng hơn.
- Mỗi câu hỏi có tối đa 30 giây (đặt trong `vercel.json`).
- Không bao giờ ghi khóa Gemini vào code hay file nào ngoài `.env`. Khóa chỉ được dùng ở phía server.

## Cấu trúc

```
api/chat.js, api/suc-khoe.js   Hàm API (Vercel và server.mjs dùng chung)
public/index.html              Trang chat
server.mjs                     Server chạy ở máy
src/                           Phần xử lý: cấu hình, dữ liệu, lọc trước, prompt, Gemini, kiểm tra link, giới hạn
prompts/system.md              Lời dặn cho chatbot, sửa được mà không đụng code
data/                          Danh sách video và danh sách phát của kênh
scripts/cap-nhat-du-lieu.mjs   Lấy lại dữ liệu kênh
test/                          Test và bộ đánh giá
vercel.json                    Cấu hình Vercel
```
