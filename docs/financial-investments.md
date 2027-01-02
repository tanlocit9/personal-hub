# Danh mục, TCBS Daily và FIRE

Bản thực thi này bổ sung sổ thử nghiệm và bộ mô phỏng. [Roadmap](plans/frontend-fire-roadmap.md) ghi lại các giai đoạn dài hạn. Các phụ thuộc về nợ, tài sản và đối soát dòng tiền vẫn cần hoàn thiện.

## Cài và chạy

- Dùng Rust 1.89 trở lên, Node.js 20.19+ hoặc 22.12+ và Poppler bản đang được cập nhật. Kiểm tra `pdftotext -v` trong cùng môi trường khởi động Hub. Trên Debian dùng gói poppler-utils. Trên Windows thêm thư mục chứa pdftotext.exe vào PATH. Chỉ cần Poppler khi đọc PDF mới.
- Trong frontend chạy `npm ci` và `npm run build`. Từ gốc repo chạy `cargo run -- serve`. Dùng thư mục dữ liệu riêng từng hộp thư, sao lưu trước khi nâng cấp. Migration 0005 bổ sung bộ nhớ đệm SQLite. Không dùng --fresh trên dữ liệu cần giữ.
- Dùng cùng kết nối Gmail chỉ đọc của Thư tài chính. Kiểm tra tên nhãn tcbs_daily trong config/mail-labels.json hoặc HUB_CONFIG_DIR, giữ nguyên mail_type. Nhãn phải áp dụng cho cả thư cũ cần đọc. Thư mới cần được Gmail gắn nhãn. Đồng bộ theo chu kỳ hiện có hoặc bấm Đồng bộ Gmail. Chỉ truy vấn báo cáo kết quả giao dịch đúng người gửi trong nhãn đó.
- Mở thư và bấm Xem lệnh trong PDF hoặc chọn TCBS Daily ở menu bên trái. Đọc từng tệp hoặc cả trang, chọn báo cáo để đối chiếu. PDF cần có lớp văn bản theo mẫu TCBS được hỗ trợ. Tệp mã hóa, nhiều PDF, sai ngày hoặc lệch số liệu cần kiểm tra thủ công. Không cung cấp mật khẩu qua giao diện.
- Mỗi lần đọc mới tải một tệp từ hộp thư đã liên kết sau khi kiểm tra CSRF và nguồn. Bản PDF tạm được dọn sau khi đọc. Văn bản trích xuất được giữ trong SQLite cục bộ cùng tham chiếu thư. Bảo vệ thư mục dữ liệu và tệp xuất như sao kê ngân hàng. Khi không có mạng vẫn có thể xem lại bản đã lưu và còn thuộc nhãn.

## Đối chiếu

Nhập tiền và vị thế ban đầu qua sổ trước khi nhập lịch sử theo thời gian. Chọn **Lưu thay đổi** để ghi vào SQLite. Sổ đã lưu được mở lại tự động. Tệp portfolio.json chỉ sao lưu giao dịch. Thay sổ bằng tệp này sẽ bỏ lịch sử giá sau khi xác nhận và lưu. Chỉ bấm Ghi báo cáo vào sổ sau khi kiểm tra. Các dòng khớp giống nhau trong cùng PDF được giữ riêng. Trùng mã thư hoặc trùng ngày, chiều, mã, giá và số lượng với sổ hiện tại sẽ chặn cả báo cáo để kiểm tra. Lệnh lô lẻ đã khớp vẫn được ghi nhận từ TCBS. Mua thường thủ công theo lô 100. Bán và thực hiện quyền mua chấp nhận lô lẻ.

### Sao lưu và khôi phục danh mục

Mở **Sổ và giá Omni** rồi chọn **Sao lưu danh mục** trên localhost hoặc HTTPS. Tệp JSON v1 gồm cả thay đổi chưa lưu, giao dịch, phiên giá và nguồn giá, VN-Index, số dư, nợ và mục tiêu FIRE. Tệp không chứa thư, PDF hay khóa đăng nhập. Giữ riêng tư vì SHA-256 chỉ giúp phát hiện hỏng dữ liệu, không mã hóa hay xác thực người gửi. Chỉ mở bản sao tin cậy, tối đa 2 MiB.

Sao lưu trước khi thay sổ. Chọn **Khôi phục danh mục**, kiểm tra số dòng và phiên, xác nhận thay bản nháp. Số dư ngân hàng được lấy nguyên từ bản sao. Đóng hộp thoại và kiểm tra NAV trước khi bấm **Lưu thay đổi**. Tải lại trang để bỏ bản nháp. Sổ trống không thể thay sổ đã có giao dịch.

### Sự kiện cổ phiếu

Trong **Ghi giao dịch**, nhập theo thứ tự ngày thực tế ghi nhận. Chia tách hoặc gộp cần tổng số cổ phiếu trước và sau, cổ tức bằng cổ phiếu cần số nhận thêm. Cả hai giữ tổng giá vốn và tiền mặt, chỉ áp dụng khi đang giữ mã. Quyền mua ghi khi thực hiện với số lượng, đơn giá VND và tổng phí, làm tăng giá vốn và trừ tiền mặt. Không tự suy ra quyền chờ về hoặc phần lẻ từ tỷ lệ. Dùng giá chưa điều chỉnh đúng phiên để tránh tính hai lần.

Tiền và vị thế cập nhật ngày giao dịch. Khoản bán TCBS có ngày thanh toán sau ngày xem vẫn nằm trong NAV và được trừ khỏi ước tính tiền có thể rút. Màn hình ghi sổ kiểm tra giới hạn này theo ngày rút. Đối chiếu thực tế trước khi sử dụng tiền vì sổ chưa biết giờ thanh toán, ứng trước hay margin. Đối chiếu riêng cổ tức, chuyển khoản, quyền và các tài khoản khác. Phí và thuế đã được cộng vào chi phí. Nạp thêm phiên giá khi giao dịch mới hơn phiên đã chốt. Thiếu giá thì NAV chưa xác định.

## FIRE

Mở FIRE → Thiết lập FIRE → Từ tài sản ròng đến vốn FIRE. Mặc định vốn FIRE bằng NAV đầu tư cộng tiền ngân hàng, trừ dư nợ và phần dự phòng nằm trong ngân hàng. Tài sản khác chỉ được tính khi chọn. Khi loại ngân hàng, dự phòng cũng đã được loại. Khi nạp hoặc rút, chọn đối ứng ngân hàng để cập nhật hai số dư cùng lúc. Hoàn tác dòng vừa ghi sẽ đảo cả hai. Nếu đã tự cập nhật số dư hoặc dùng tiền ngoài sổ, chọn đối ứng ngoài sổ. Mở tệp giao dịch riêng không tự điều chỉnh tiền ngân hàng. Đối chiếu lại ngân hàng trước khi lưu. Chỉ ghi nợ chưa khấu trừ trong NAV. Kiểm tra các lựa chọn này khi mở sổ cũ lần đầu.

Trong Điều chỉnh mục tiêu và mức góp, mục tiêu bằng chi tiêu tháng nhân 12 chia tỷ lệ rút năm. Bỏ chọn dùng tài sản ròng để mô phỏng với vốn riêng. Lưu thay đổi ghi các giả định cơ sở cùng sổ vào SQLite. Thiết lập thử nghiệm của kịch bản giảm giá chỉ tồn tại trong phiên.

Dự phóng theo tháng, lãi suất thực bằng (1 + lợi suất danh nghĩa sau phí và thuế) / (1 + lạm phát) trừ 1. Góp cuối tháng theo sức mua cố định. Tăng mức góp sau số tháng trả nợ đã nhập. Khi thiếu tiền mô phỏng dừng. Mốc đầu tiên là ước tính, chưa mô hình hóa biến động lợi suất, lạm phát bất thường hoặc xác suất cạn vốn sau nghỉ hưu.

## Kiểm tra

Chạy `cargo test --locked` từ gốc và `node --test src/modules/financial/*.test.js` từ frontend. Dùng dữ liệu giả khi kiểm tra hoặc chụp giao diện.

## Tổng quan tài chính

Mở /financial để xem tài sản ròng, NAV và tiến độ FIRE. Bấm vào mỗi thẻ để mở chi tiết. Thư tài chính ở /financial?view=mail. Sổ, giá và giả định FIRE được giữ khi chuyển màn hình trong cùng phiên giao diện. Tải lại trang hoặc rời ứng dụng sẽ mất dữ liệu tạm. Tệp JSON của sổ chỉ lưu giao dịch. Chỉ giá đã chốt và đã lưu mới được khôi phục. Số dư ngoài sổ và giả định FIRE cơ sở được khôi phục từ lần lưu cuối. Kiểm tra lại số nhập tay khi ngày định giá thay đổi.

NAV đầu tư gồm tiền mặt trong sổ và giá trị cổ phiếu theo giá đóng cửa đã nhập. Lãi lỗ gồm phần đã chốt, phần đang giữ và cổ tức đã nhận. Dòng tiền nạp và rút vốn được hiển thị riêng. Khi thiếu giá, kiểm tra danh sách mã cần bổ sung ở đầu trang.

Tài sản ròng cá nhân cộng thêm số dư ngân hàng và tài sản ngoài sổ, trừ dư nợ hiện tại. Nhập cả ba khoản theo cùng ngày, ghi 0 khi không phát sinh. Sao kê không tự động thay thế dư nợ hiện tại vì có thể đã phát sinh thanh toán. Lương chưa được nhập tự động. Phần đã tích lũy từ lương nằm trong số dư hiện tại.

Lương là dòng thu nhập. Phần còn lại nằm trong số dư ngân hàng, phần chuyển sang đầu tư được ghi thành khoản nạp vào sổ và giảm số dư ngân hàng tương ứng. Không cộng lại lương vào giá trị tài sản hoặc lợi nhuận. Chưa đồng bộ bảng lương.

## Hiệu suất và dự phóng

Trong Hiệu suất và NAV → Chốt NAV và nạp giá, nạp một hoặc nhiều tệp omni-close-v1. Có thể nạp giá cũ sau khi đã ghi giao dịch mới. Mỗi ngày dùng các giao dịch ghi đến cuối ngày đó. Nạp một tệp trong Sổ và giá Omni sẽ hỏi xác nhận số NAV và ngày trước khi chốt. Phiên cũ chỉ bổ sung lịch sử. Tổng quan dùng phiên gần nhất đủ mới cho sổ. Chỉ nhận giá gốc VND mỗi cổ phiếu, từ chối cuối tuần, xác nhận khi giá dưới 1.000 đ hoặc chênh trên 5 lần. Tệp cũ thiếu thông tin đơn vị được hiểu theo quy ước gốc, cần tự kiểm tra. Xác nhận trước khi thay một phiên. Nhấn Lưu thay đổi trước khi đóng trang.

Migration 0006 dùng cùng SQLite theo thư mục dữ liệu. Một sổ cho một thư mục, chưa gom nhiều tài khoản. Sổ và giá chốt được lưu cùng giao dịch cơ sở dữ liệu và kiểm tra phiên bản trước khi ghi. Khi có xung đột giữa các tab, xuất sổ tạm trước khi tải lại để đối chiếu. NAV được tính lại từ giá và sổ, nên điều chỉnh giao dịch quá khứ cũng điều chỉnh lịch sử. Không có lịch tự lấy giá. Để trống giá khi chỉ giữ tiền. Không dùng giá đã điều chỉnh cổ tức nếu sổ đã ghi cổ tức tương ứng.

- Kỳ đo chạy từ NAV cuối ngày đầu đến NAV cuối ngày cuối. Nạp và rút sau ngày đầu là dòng vốn ngoài, quy ước cuối ngày. Phí, thuế và cổ tức nằm trong NAV. Giá trị đường NAV bao gồm cả tiền góp.
- XIRR là tỷ suất năm theo ngày thực tế trên cơ sở 365 ngày. Tìm nghiệm của giá trị cuối kỳ với các dòng tiền đúng ngày và số dư trung gian không âm. Không hiển thị khi không xác định được nghiệm phù hợp.
- TWR nhân các hệ số (NAV cuối trừ dòng tiền ròng cuối ngày) chia NAV đầu. Phải có giá từng ngày phát sinh dòng tiền ròng và NAV đầu mỗi đoạn phải dương.
- Hiệu suất cho phép chọn khoảng xem. FIRE dùng toàn bộ lịch sử đã chốt. Kịch bản kế hoạch giữ nguyên lợi suất nhập tay. Theo hiệu suất dùng TWR quy năm hoặc XIRR, có tùy chọn dùng mẫu dưới 365 ngày. Mô phỏng không chạy nếu lợi suất ngoài phạm vi trên -100% đến 100% hoặc kết quả vượt giới hạn tính toán.
- Kịch bản giảm giả định phần vốn đầu tư giảm ngay 30%, giá danh nghĩa hồi đều theo lãi kép trong 24 tháng, rồi quay về lợi suất kế hoạch. Có thể thay hai tham số. Tỷ trọng đầu tư bằng NAV được chọn chia tổng tài sản đủ điều kiện trước khi trừ nợ, giới hạn 100%. Khoản góp mới phân bổ theo cùng tỷ trọng. Phần ngoài đầu tư áp dụng lợi suất kế hoạch. Mô phỏng vốn riêng giả định toàn bộ vốn chịu cú giảm. Đây là giả định, không phải dữ liệu tái hiện năm 2022.
- Trong FIRE hoặc Đầu tư → Hiệu suất và NAV, chọn phiên đầu, phiên cuối và nhóm theo tháng, quý, năm hoặc toàn khoảng. Phiên đầu là số dư gốc. Các kỳ kế tiếp bắt đầu từ phiên cuối của kỳ trước. Nếu thiếu cả một kỳ, nhãn “Nhiều kỳ” chỉ toàn khoảng giữa các mốc quan sát. Đọc ngày hiển thị để nhận biết kỳ thiếu phiên. Lãi lỗ bằng NAV cuối trừ NAV đầu trừ nạp ròng. Chia cho mục tiêu FIRE hiện tại rồi nhân 100 để tính số điểm phần trăm đóng góp. TWR và lợi suất kế hoạch cùng kỳ dùng khoảng ngày thực tế. Mục tiêu vẫn lấy theo thiết lập hiện tại.
- Lợi nhuận kế hoạch áp dụng lợi suất danh nghĩa đã nhập với cùng ngày nạp, rút. Để ước tính số tháng sớm hoặc muộn, thay lãi thực tế bằng lãi kế hoạch trong vốn FIRE hiện tại, giữ nguyên các khoản khác và giả định tương lai. Chỉ so tháng khi NAV cuối kỳ khớp ngày và giá trị hiện tại, cả hai dự phóng đều đạt mục tiêu.

## Đóng góp và dự báo FIRE

- Vào FIRE → Ghi số dư theo phiên, chọn ngày, ghi tiền ngân hàng, tài sản khác, dư nợ và dự phòng trong ngân hàng. Bấm Lưu thay đổi. Các số dư lịch sử được lưu theo ngày trong financial.goals, độc lập với số dư hiện tại trên Tổng quan. Nếu bỏ phiên rồi chốt lại đúng ngày đó, số dư đã ghi cho ngày đó vẫn còn. Kiểm tra lại khi điều chỉnh sổ.
- Mở So sánh các kỳ và nguồn đóng góp. Mỗi cột tách lãi lỗ, dòng tiền và biến động khác theo quy tắc FIRE hiện tại. Dòng tiền bằng nạp ròng cộng thay đổi tiền ngân hàng được tính vào FIRE. Chuyển tiền nội bộ tự triệt tiêu khi cả hai tài khoản được chọn. Dòng tiền có thể gồm lãi ngân hàng và các khoản thu chi khác. Phần còn lại phản ánh thay đổi tài sản khác đủ điều kiện, nợ và dự phòng. Thiếu số dư hai đầu kỳ thì chỉ hiển thị kết quả đầu tư.
- Hai đường tiến độ lịch sử dùng sức mua của ngày đầu khoảng đã chọn. Áp dụng giả định hiện tại lên vốn và dư nợ ghi tại ngày đầu. Kế hoạch dùng kỳ tháng, phần tháng lẻ tính theo ngày trên cơ sở 365 ngày. Bảng gồm số danh nghĩa. Hai đường cùng chia cho mục tiêu hiện tại. Chưa lưu phiên bản kế hoạch cũ.
- Mở Dự báo FIRE, nhập số tháng nguyên trong kỳ dự phóng đã cấu hình. Dự báo bắt đầu từ vốn hiện tại và dùng sức mua hôm nay. Tăng trưởng thực bằng vốn cuối trừ vốn đầu, góp ròng và phần giảm dư nợ thực. Khoản góp là tiền còn lại sau trả gốc và lãi. Khi thiếu vốn, mô phỏng dừng. Đổi khoảng lịch sử không tự thay lợi suất dự báo. Bộ lọc và mốc xem dự báo chỉ áp dụng trong phiên.

## Dòng tiền và giả định bổ sung

- Với nợ thực, nhập số tháng còn lại. Giả định trả gốc danh nghĩa đều trong kỳ và lãi trên dư nợ giảm dần, thanh toán từ thu nhập. Lãi suất vay dùng để tách chi phí, không trừ lãi lần hai. Tài sản trước khi trừ nợ hưởng lợi suất. Dư nợ còn lại quy về sức mua hiện tại. Mức góp thêm sau hết nợ do người dùng chọn. Vốn mô phỏng riêng không tự nhận nợ thực.
- Nợ 120 triệu, tài sản 200 triệu, trả gốc 10 triệu và góp thêm 10 triệu mỗi tháng từ thu nhập thì vốn ròng sau 12 tháng là 320 triệu khi lãi và lạm phát bằng 0. Tháng có NAV đầu bằng 0 vẫn hiện nạp ròng và lãi lỗ, để trống TWR.
- Lương và ngân sách tháng tính số tiền có thể góp từ thu nhập sau chi phí và trả nợ. Chỉ nút áp dụng mới thay mức góp. Thư tài chính hiển thị các sao kê hợp lệ đến hạn trong 30 ngày tới, chưa xác nhận thanh toán và không tự ghi nợ.
- DCA sử dụng tiền khả dụng và tiền dự kiến nạp thêm, giá đã chốt, tỷ trọng mục tiêu và phí mua. Ưu tiên phần thiếu lớn nhất, mua tròn lô 100, giữ tiền dư và không gợi ý bán. Có thể nạp giá cho mã chưa sở hữu. Đây là mô phỏng, chưa ghi lệnh.
- Rủi ro FIRE dùng 500 đường lợi suất lognormal độc lập theo tháng với hạt giống cố định. Độ biến động log năm do người dùng nhập. Tần suất chạm đích ít nhất một lần trong kỳ mô phỏng không dự báo khả năng duy trì chi tiêu sau khi nghỉ hưu. Kịch bản cạn tiền kết thúc ở 0.

## Điều hướng

Menu bên trái đánh dấu trang đang mở. Bấm mũi tên cạnh Đầu tư để ẩn hoặc hiện Hiệu suất và NAV cùng TCBS Daily. Khi thu gọn thanh bên, mỗi trang có biểu tượng riêng. Rê chuột hoặc dùng Tab để xem tên trang. Trên màn hình rộng tối đa 860 px, bấm nút ở góc trên bên trái để mở menu. Chọn một mục hoặc nhấn Escape để đóng.

Bấm biểu tượng thông tin cạnh thuật ngữ để xem giải thích, hoặc dùng chuột và phím Tab. Nhấn Escape để đóng chú giải trước khi đóng hộp thoại.

- Tổng quan ở `/financial`. Bấm thẻ tài sản ròng để chỉnh số dư hiện tại. Biểu đồ dùng các phiên đã ghi đủ số dư, so sánh phiên mới nhất với phiên cuối tháng liền trước. Thẻ số dư hiện tại có thể khác điểm cuối biểu đồ nếu bạn chưa ghi số dư lịch sử tương ứng.
- Đầu tư ở `/financial?view=portfolio`. Mở Ghi giao dịch hoặc Sổ và giá Omni. Chọn TCBS Daily trong menu để nhập báo cáo. Bấm Tiền mặt và cổ phiếu để xem phân bổ, lãi lỗ và cổ tức. Hiệu suất và NAV ở `/financial?view=portfolio#perf`.
- FIRE ở `/financial?view=fire`. Liên kết cũ `/financial?view=portfolio#fire` vẫn mở trang này. Mục Thiết lập FIRE chứa cả quy tắc tài sản lẫn giả định dự phóng.
- Thư tài chính → Đồng bộ Gmail mở phần kết nối và đồng bộ. Với các thay đổi trong sổ và mục tiêu, đóng hộp thoại rồi bấm Lưu thay đổi để ghi vào SQLite.


## Dữ liệu tùy chọn

- So sánh VN-Index được tách vào `frontend/src/modules/financial/features/vnIndex.js`. Giao diện và các phép tính hiện tại không nạp mô-đun này. Điểm chỉ số đã lưu được giữ khi cập nhật giá cùng phiên. Không cần nhập chỉ số để chốt NAV.
- Chỉ số hiệu suất chỉ hiện khi tính được. Khi thiếu mục tiêu hoặc lợi suất kế hoạch, vẫn có thể xem lãi lỗ thực tế. Để trống kết quả phụ thuộc vào dữ liệu thiếu. Lương chưa có nguồn riêng và không được cộng thêm.
- FIRE cần dư nợ và số dư của những khoản được chọn. Tài sản bị loại khỏi FIRE có thể để trống. Tổng tài sản ròng cá nhân vẫn cần dữ liệu đầy đủ. Chỉ ghi 0 khi đã xác nhận số dư bằng 0.

### Kiểm tra khi ghi sổ

Sổ chặn báo cáo trùng tổng số lượng và giá trị theo ngày, chiều và mã. Khi chỉ trùng một phần, đối chiếu từng lệnh trước khi xác nhận. Sổ kiểm tra tiền bán chờ về ở từng ngày rút, kể cả khi mở JSON. Không thể hoàn tác đến sổ trống sau khi đã lưu giao dịch.

Nạp nhiều phiên sẽ kiểm tra biến động theo thứ tự ngày cho từng mã. Nếu tệp có thông tin nguồn, mở phiên đã chốt để xem nguồn, thời điểm lấy giá, đơn vị gốc và phiên bản dữ liệu.

### Đối chiếu khi nhập lệnh và dùng tiền chờ về

Khi nhập thủ công sau TCBS, sổ chặn lệnh trùng từng dòng hoặc trùng tổng các lần khớp. Nếu chỉ trùng một phần, hãy kiểm tra lại ngày, chiều, mã, khối lượng và giá trước khi xác nhận.

Khi lệnh mua cần dùng tiền bán TCBS chưa thanh toán, sổ yêu cầu xác nhận số tiền ứng trước, kể cả khi nhập lại JSON. Khoản này chỉ ghi nhận nghiệp vụ đã xảy ra. Sổ không yêu cầu ứng tiền tại công ty chứng khoán và không tự tính phí. Tiền có thể rút tối thiểu là 0. Giá cũ quá 3 ngày lịch sẽ hiện cảnh báo.
