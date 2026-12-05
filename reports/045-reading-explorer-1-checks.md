# Reading Explorer 1 v6 · Mục lục và kiểm tra bài viết

Mục lục hiển thị phần chứa trang hiện tại, kể cả sau khi đổi trang theo giáo viên. Các trang đứng trước mốc đầu tiên hiển thị nhãn **Mục lục**. [Hợp đồng tài liệu](../docs/document-contract.md)

V6 thêm nút **Kiểm tra** cho 48 nhóm, đạt 225 nhóm trên 176 trang. Cả 858 trường có phiếu chấm đều có nút kiểm tra trong bài. Trong đó có 789 trường với đáp án cố định và 69 trường cần giáo viên nhận xét. 24 nhóm từ vựng tự đánh dấu dùng để theo dõi tiến độ.

- Bài 10B và sơ đồ Venn trang 163 chấm theo tập ý trong từng ô. Cột phải đủ các mục, mỗi mục chỉ tính một lần. Chấp nhận chữ cái hoặc cụm từ đã đối chiếu với sách và các biến thể ghi trong phiếu chấm.
- Bài viết mở cho biết cần giáo viên chấm. Kết quả tự động chỉ tính điểm của các trường có đáp án cố định. Phiếu chấm riêng vẫn giữ tiêu chí cho giáo viên.
- Chrome 158 và MariaDB thử nghiệm đã mở đủ 176 trang và 24 track, kiểm tra 54 mục lục, mục 10B với đáp án thiếu, trùng, đúng và trống, cùng bài viết mở trang 17. Lượt duyệt mất 7,3 giây và có 0 lỗi tài sản. [Cách gắn v6 vào lớp](../docs/reading-explorer-1-plan.md)
- Chạy đạt 8 kiểm thử Playwright liên quan trên cơ sở dữ liệu thử nghiệm mới. Đã kiểm tra schema, tài sản mẫu, lint và bản dựng client/server. Máy chủ local cổng 5108 đã nhận v6 cùng với v5 trong lớp **Test class 2**.
