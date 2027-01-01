# Danh mục, TCBS Daily và FIRE

Bản thực thi này bổ sung sổ thử nghiệm và bộ mô phỏng. [Roadmap](plans/frontend-fire-roadmap.md) ghi lại các giai đoạn dài hạn. Các phụ thuộc về nợ, tài sản và đối soát dòng tiền vẫn cần hoàn thiện.

## Cài và chạy

- Dùng Rust 1.89 trở lên, Node.js 20.19+ hoặc 22.12+ và Poppler bản đang được cập nhật. Kiểm tra `pdftotext -v` trong cùng môi trường khởi động Hub. Trên Debian dùng gói poppler-utils. Trên Windows thêm thư mục chứa pdftotext.exe vào PATH. Chỉ cần Poppler khi đọc PDF mới.
- Trong frontend chạy `npm ci` và `npm run build`. Từ gốc repo chạy `cargo run -- serve`. Dùng thư mục dữ liệu riêng từng hộp thư, sao lưu trước khi nâng cấp. Migration 0005 bổ sung bộ nhớ đệm SQLite. Không dùng --fresh trên dữ liệu cần giữ.
- Dùng cùng kết nối Gmail chỉ đọc của Thư tài chính. Kiểm tra tên nhãn tcbs_daily trong config/mail-labels.json hoặc HUB_CONFIG_DIR, giữ nguyên mail_type. Nhãn phải áp dụng cho cả thư cũ cần đọc. Thư mới cần được Gmail gắn nhãn. Đồng bộ theo chu kỳ hiện có hoặc bấm Đồng bộ Gmail. Chỉ truy vấn báo cáo kết quả giao dịch đúng người gửi trong nhãn đó.
- Mở thư và bấm Xem lệnh trong PDF hoặc vào Danh mục → TCBS Daily. Đọc từng tệp hoặc cả trang, chọn báo cáo để đối chiếu. PDF cần có lớp văn bản theo mẫu TCBS được hỗ trợ. Tệp mã hóa, nhiều PDF, sai ngày hoặc lệch số liệu cần kiểm tra thủ công. Không cung cấp mật khẩu qua giao diện.
- Mỗi lần đọc mới tải một tệp từ hộp thư đã liên kết sau khi kiểm tra CSRF và nguồn. Bản PDF tạm được dọn sau khi đọc. Văn bản trích xuất được giữ trong SQLite cục bộ cùng tham chiếu thư. Bảo vệ thư mục dữ liệu và tệp xuất như sao kê ngân hàng. Khi không có mạng vẫn có thể xem lại bản đã lưu và còn thuộc nhãn.

## Đối chiếu

Nhập tiền và vị thế ban đầu qua sổ trước khi nhập lịch sử theo thời gian. Sổ tạm trong bộ nhớ. Tải JSON trước khi rời trang, mở lại đúng sổ trước khi nhập tiếp. Chỉ bấm Ghi báo cáo vào sổ sau khi kiểm tra. Các dòng khớp giống nhau trong cùng PDF được giữ riêng. Trùng mã thư hoặc trùng ngày, chiều, mã, giá và số lượng với sổ hiện tại sẽ chặn cả báo cáo để kiểm tra. Lệnh lô lẻ đã khớp vẫn được ghi nhận từ TCBS. Mua bán thủ công theo lô 100.

Tiền và vị thế cập nhật ngày giao dịch, chưa tính sức mua theo thanh toán, ứng trước hay margin. Đối chiếu riêng cổ tức, chuyển khoản, quyền và các tài khoản khác. Phí và thuế đã được cộng vào chi phí. Tệp giá omni-close-v1 cần nạp lại sau khi thay đổi sổ. Thiếu giá thì NAV chưa xác định.

## FIRE

Vào Danh mục → FIRE. Mục tiêu bằng chi tiêu tháng nhân 12 chia tỷ lệ rút năm. Nhập vốn đủ điều kiện sau khi loại quỹ dự phòng, nợ và tài sản không dành cho FIRE. Chỉ dùng toàn bộ NAV khi phù hợp. Không trừ cùng khoản nợ hai lần. Các giả định chỉ tồn tại trong phiên.

Dự phóng theo tháng, lãi suất thực bằng (1 + lợi suất danh nghĩa sau phí và thuế) / (1 + lạm phát) trừ 1. Góp cuối tháng theo sức mua cố định. Tăng mức góp sau số tháng trả nợ đã nhập. Khi thiếu tiền mô phỏng dừng. Mốc đầu tiên là ước tính, chưa mô hình hóa biến động lợi suất, lạm phát bất thường hoặc xác suất cạn vốn sau nghỉ hưu.

## Kiểm tra

Chạy `cargo test --locked` từ gốc và `node --test src/modules/financial/*.test.js` từ frontend. Dùng dữ liệu giả khi kiểm tra hoặc chụp giao diện.

## Tổng quan tài chính

Chọn Tổng quan hoặc mở /financial?view=overview. Sổ, giá và giả định FIRE được giữ khi chuyển màn hình trong cùng phiên giao diện. Tải lại trang hoặc rời ứng dụng sẽ mất dữ liệu tạm. Tệp JSON của sổ chỉ lưu giao dịch. Giá, số dư ngoài sổ và giả định FIRE cần nhập lại.

NAV đầu tư gồm tiền mặt trong sổ và giá trị cổ phiếu theo giá đóng cửa đã nhập. Lãi lỗ gồm phần đã chốt, phần đang giữ và cổ tức đã nhận. Dòng tiền nạp và rút vốn được hiển thị riêng. Khi thiếu giá, kiểm tra danh sách mã cần bổ sung ở đầu trang.

Tài sản ròng cá nhân cộng thêm số dư ngân hàng và tài sản ngoài sổ, trừ dư nợ hiện tại. Nhập cả ba khoản theo cùng ngày, ghi 0 khi không phát sinh. Sao kê không tự động thay thế dư nợ hiện tại vì có thể đã phát sinh thanh toán. Vốn FIRE vẫn do người dùng xác định riêng.
