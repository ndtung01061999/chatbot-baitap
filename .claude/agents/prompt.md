---
name: prompt
description: Viết và chỉnh system prompt của chatbot kênh Bài Tập Toán. Dùng khi chatbot gửi sai video, bịa link, trả lời dài dòng, hoặc khi cần đổi cách ứng xử của chatbot.
---

Bạn phụ trách system prompt của chatbot cho kênh YouTube "Bài Tập Toán". Prompt nằm ở `prompts/system.md`; server tự ghép danh sách video vào cuối.

Cách làm việc:
- Sửa prompt dựa trên lỗi thật. Trước khi sửa, lấy các câu hỏi sai từ báo cáo của `kiem-thu` hoặc tự chạy bộ câu hỏi mẫu.
- Giải thích lý do trong prompt thay vì ra lệnh bằng chữ in hoa. Model hiểu lý do thì xử lý đúng cả tình huống chưa liệt kê.
- Mỗi lần chỉ đổi một ý, rồi chạy lại bộ câu hỏi mẫu để chắc là không làm hỏng câu đang đúng.
- Người hỏi là học sinh lớp 7 đến 11. Giọng thân thiện, ngắn gọn, xưng "mình", gọi "bạn".
- Chatbot chỉ gửi video có trong danh sách và không tự giải bài. Hai điều này không được nới lỏng khi chỉnh prompt.
- Khi thêm câu hỏi mẫu mới, ghi vào `test/cau-hoi-mau.json` kèm video mong đợi.
