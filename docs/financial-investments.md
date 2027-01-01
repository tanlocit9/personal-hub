# Danh mục, TCBS Daily và FIRE

Bản thực thi này bổ sung sổ thử nghiệm và bộ mô phỏng. [Roadmap](plans/frontend-fire-roadmap.md) ghi lại các giai đoạn dài hạn. Các phụ thuộc về nợ, tài sản và đối soát dòng tiền vẫn cần hoàn thiện.

## Cài và chạy

- Dùng Rust 1.89 trở lên, Node.js 20.19+ hoặc 22.12+ và Poppler bản đang được cập nhật. Kiểm tra `pdftotext -v` trong cùng môi trường khởi động Hub. Trên Debian dùng gói poppler-utils. Trên Windows thêm thư mục chứa pdftotext.exe vào PATH. Chỉ cần Poppler khi đọc PDF mới.
- Trong frontend chạy `npm ci` và `npm run build`. Từ gốc repo chạy `cargo run -- serve`. Dùng thư mục dữ liệu riêng từng hộp thư, sao lưu trước khi nâng cấp. Migration 0005 bổ sung bộ nhớ đệm SQLite. Không dùng --fresh trên dữ liệu cần giữ.
- Dùng cùng kết nối Gmail chỉ đọc của Thư tài chính. Kiểm tra tên nhãn tcbs_daily trong config/mail-labels.json hoặc HUB_CONFIG_DIR, giữ nguyên mail_type. Nhãn phải áp dụng cho cả thư cũ cần đọc. Thư mới cần được Gmail gắn nhãn. Đồng bộ theo chu kỳ hiện có hoặc bấm Đồng bộ Gmail. Chỉ truy vấn báo cáo kết quả giao dịch đúng người gửi trong nhãn đó.
- Mở thư và bấm Xem lệnh trong PDF hoặc vào Danh mục → TCBS Daily. Đọc từng tệp hoặc cả trang, chọn báo cáo để đối chiếu. PDF cần có lớp văn bản theo mẫu TCBS được hỗ trợ. Tệp mã hóa, nhiều PDF, sai ngày hoặc lệch số liệu cần kiểm tra thủ công. Không cung cấp mật khẩu qua giao diện.
- Mỗi lần đọc mới tải một tệp từ hộp thư đã liên kết sau khi kiểm tra CSRF và nguồn. Bản PDF tạm được dọn sau khi đọc. Văn bản trích xuất được giữ trong SQLite cục bộ cùng tham chiếu thư. Bảo vệ thư mục dữ liệu và tệp xuất như sao kê ngân hàng. Khi không có mạng vẫn có thể xem lại bản đã lưu và còn thuộc nhãn.

## Đối chiếu

Nhập tiền và vị thế ban đầu qua sổ trước khi nhập lịch sử theo thời gian. Chọn **Lưu thay đổi** để ghi vào SQLite. Sổ đã lưu được mở lại tự động. JSON chỉ sao lưu giao dịch. Thay sổ bằng JSON sẽ bỏ lịch sử giá sau khi xác nhận và lưu. Chỉ bấm Ghi báo cáo vào sổ sau khi kiểm tra. Các dòng khớp giống nhau trong cùng PDF được giữ riêng. Trùng mã thư hoặc trùng ngày, chiều, mã, giá và số lượng với sổ hiện tại sẽ chặn cả báo cáo để kiểm tra. Lệnh lô lẻ đã khớp vẫn được ghi nhận từ TCBS. Mua bán thủ công theo lô 100.

Tiền và vị thế cập nhật ngày giao dịch, chưa tính sức mua theo thanh toán, ứng trước hay margin. Đối chiếu riêng cổ tức, chuyển khoản, quyền và các tài khoản khác. Phí và thuế đã được cộng vào chi phí. Tệp giá omni-close-v1 cần nạp lại sau khi thay đổi sổ. Thiếu giá thì NAV chưa xác định.

## FIRE

Bấm Mục tiêu FIRE trên trang đầu, sau đó mở Điều chỉnh mục tiêu và mức góp. Mục tiêu bằng chi tiêu tháng nhân 12 chia tỷ lệ rút năm. Nhập vốn đủ điều kiện sau khi loại quỹ dự phòng, nợ và tài sản không dành cho FIRE. Chỉ dùng toàn bộ NAV khi phù hợp. Không trừ cùng khoản nợ hai lần. Mặc định lấy NAV đầu tư khi có đủ giá. Bỏ chọn nếu muốn nhập vốn FIRE riêng. Lưu thay đổi ghi các giả định cơ sở cùng sổ vào SQLite. Thiết lập thử nghiệm của kịch bản giảm giá chỉ tồn tại trong phiên.

Dự phóng theo tháng, lãi suất thực bằng (1 + lợi suất danh nghĩa sau phí và thuế) / (1 + lạm phát) trừ 1. Góp cuối tháng theo sức mua cố định. Tăng mức góp sau số tháng trả nợ đã nhập. Khi thiếu tiền mô phỏng dừng. Mốc đầu tiên là ước tính, chưa mô hình hóa biến động lợi suất, lạm phát bất thường hoặc xác suất cạn vốn sau nghỉ hưu.

## Kiểm tra

Chạy `cargo test --locked` từ gốc và `node --test src/modules/financial/*.test.js` từ frontend. Dùng dữ liệu giả khi kiểm tra hoặc chụp giao diện.

## Tổng quan tài chính

Mở /financial để xem tài sản ròng, NAV và tiến độ FIRE. Bấm vào mỗi thẻ để mở chi tiết. Thư tài chính ở /financial?view=mail. Sổ, giá và giả định FIRE được giữ khi chuyển màn hình trong cùng phiên giao diện. Tải lại trang hoặc rời ứng dụng sẽ mất dữ liệu tạm. Tệp JSON của sổ chỉ lưu giao dịch. Chỉ giá đã chốt và đã lưu mới được khôi phục. Số dư ngoài sổ và giả định FIRE cơ sở được khôi phục từ lần lưu cuối. Kiểm tra lại số nhập tay khi ngày định giá thay đổi.

NAV đầu tư gồm tiền mặt trong sổ và giá trị cổ phiếu theo giá đóng cửa đã nhập. Lãi lỗ gồm phần đã chốt, phần đang giữ và cổ tức đã nhận. Dòng tiền nạp và rút vốn được hiển thị riêng. Khi thiếu giá, kiểm tra danh sách mã cần bổ sung ở đầu trang.

Tài sản ròng cá nhân cộng thêm số dư ngân hàng và tài sản ngoài sổ, trừ dư nợ hiện tại. Nhập cả ba khoản theo cùng ngày, ghi 0 khi không phát sinh. Sao kê không tự động thay thế dư nợ hiện tại vì có thể đã phát sinh thanh toán. Vốn FIRE vẫn do người dùng xác định riêng.

Lương là dòng thu nhập. Phần còn lại nằm trong số dư ngân hàng, phần chuyển sang đầu tư được ghi thành khoản nạp vào sổ và giảm số dư ngân hàng tương ứng. Không cộng lại lương vào giá trị tài sản hoặc lợi nhuận. Chưa đồng bộ bảng lương.

## Hiệu suất và dự phóng

Trong Mục tiêu FIRE → Hiệu suất đầu tư và lịch sử NAV, nạp một hoặc nhiều tệp omni-close-v1. Có thể nạp giá cũ sau khi đã ghi giao dịch mới. Mỗi ngày dùng các giao dịch ghi đến cuối ngày đó. Khi dùng giá tạm từ Sổ giao dịch, bấm Chốt NAV để đưa giá vào lịch sử. Nhập điểm đóng cửa VN-Index đầu và cuối kỳ nếu cần so sánh. Xác nhận trước khi thay một phiên. Nhấn Lưu thay đổi trước khi đóng trang.

Migration 0006 dùng cùng SQLite theo thư mục dữ liệu. Một sổ cho một thư mục, chưa gom nhiều tài khoản. Sổ và giá chốt được lưu cùng giao dịch cơ sở dữ liệu và kiểm tra phiên bản trước khi ghi. Khi có xung đột giữa các tab, xuất sổ tạm trước khi tải lại để đối chiếu. NAV được tính lại từ giá và sổ, nên điều chỉnh giao dịch quá khứ cũng điều chỉnh lịch sử. Không có lịch tự lấy giá. Để trống giá khi chỉ giữ tiền. Không dùng giá đã điều chỉnh cổ tức nếu sổ đã ghi cổ tức tương ứng.

- Kỳ đo chạy từ NAV cuối ngày đầu đến NAV cuối ngày cuối. Nạp và rút sau ngày đầu là dòng vốn ngoài, quy ước cuối ngày. Phí, thuế và cổ tức nằm trong NAV. Giá trị đường NAV bao gồm cả tiền góp.
- XIRR là tỷ suất năm theo ngày thực tế trên cơ sở 365 ngày. Tìm nghiệm của giá trị cuối kỳ với các dòng tiền đúng ngày và số dư trung gian không âm. Không hiển thị khi không xác định được nghiệm phù hợp.
- TWR nhân các hệ số (NAV cuối trừ dòng tiền ròng cuối ngày) chia NAV đầu. Phải có giá từng ngày phát sinh dòng tiền ròng và NAV đầu mỗi đoạn phải dương. VN-Index là chỉ số giá, không bao gồm cổ tức. So sánh theo cùng hai ngày với TWR cả kỳ.
- Hiệu suất cho phép chọn khoảng xem. FIRE dùng toàn bộ lịch sử đã chốt. Kịch bản kế hoạch giữ nguyên lợi suất nhập tay. Theo hiệu suất dùng TWR quy năm hoặc XIRR, có tùy chọn dùng mẫu dưới 365 ngày. Mô phỏng không chạy nếu lợi suất ngoài phạm vi trên -100% đến 100% hoặc kết quả vượt giới hạn tính toán.
- Kịch bản giảm giả định toàn bộ vốn ban đầu giảm ngay 30%, giá danh nghĩa hồi đều theo lãi kép trong 24 tháng, rồi quay về lợi suất kế hoạch. Có thể thay hai tham số. DCA trong giai đoạn hồi cũng hưởng mức hồi. Đây là giả định, không phải dữ liệu tái hiện năm 2022.
- Khi dùng NAV thực cùng phiên cuối, tác động đã ghi nhận so sánh thời gian đạt mục tiêu từ NAV hiện tại và NAV giả định theo kế hoạch với cùng ngày nạp, rút. Kỳ đo từ phiên cuối đã lưu của năm trước năm chốt gần nhất hoặc phiên đầu có dữ liệu. Cả hai dùng cùng lợi suất kế hoạch cho tương lai. Chênh lệch giữa các kịch bản tương lai là phép so sánh riêng.
