# Personal Hub

Personal Hub hiện có module Financial để đọc và xem mail tài chính đã đồng bộ. React phục vụ giao diện tại `/financial`. Phía Rust, `src/shell.rs` phục vụ bản build React và xử lý kết nối local. `src/financial/` phụ trách API, quy tắc đồng bộ và SQLite. Client Gmail, OAuth và đọc MIME dùng chung trong `src/infra/gmail/`.

## Chạy module Financial

Cần Rust 1.89+ và Node.js 20.19+ hoặc 22.12+.

```sh
cd frontend
npm ci
npm run build
cd ..
cargo run -- serve
```

Mở [http://127.0.0.1:3030/financial](http://127.0.0.1:3030/financial). Chạy lại frontend build sau khi sửa React. Khi chạy binary từ thư mục khác, đặt `HUB_FRONTEND_DIR` trỏ tới đường dẫn tuyệt đối của `frontend/dist`. Mặc định server chỉ lắng nghe loopback, và `--data-dir` mặc định là `./data`.

## Kết nối và đồng bộ Gmail

1. Bật Gmail API trong Google Cloud và tạo OAuth client loại **Desktop app**. Nếu OAuth app đang ở chế độ Testing, thêm tài khoản Gmail vào danh sách test user.
2. Đặt `FINANCE_GOOGLE_CLIENT_ID`, `FINANCE_GOOGLE_CLIENT_SECRET` trong `.env` ở thư mục chạy ứng dụng.
3. Mở module Financial, bấm **Kết nối Gmail**, cấp quyền Gmail chỉ đọc, rồi bấm **Đồng bộ Gmail**. Danh sách cho phép mở từng mail để xem nội dung và thông tin tệp đính kèm.

CLI gọi cùng luồng đồng bộ. Bỏ `--message` để quét tất cả nhãn đã cấu hình.

```sh
cargo run -- --data-dir ./data sync-gmail --message GMAIL_MESSAGE_ID
```

Bảng dùng chung `mail_messages` lưu metadata, nội dung văn bản và tham chiếu tệp đính kèm. Mỗi bản ghi được định danh theo nguồn, hộp thư và ID mail. Thư chưa nhận diện được ngân hàng vẫn xuất hiện. Dùng một thư mục dữ liệu cho mỗi tài khoản Gmail. Bước trích xuất đọc lại dữ liệu nguồn từ SQLite.

## Đồng bộ nhiều nhãn

Chỉnh [config/mail-labels.json](config/mail-labels.json) và [config/banks.json](config/banks.json). Ứng dụng đọc cả hai file từ thư mục `config/` tương đối với thư mục chạy. Đặt `HUB_CONFIG_DIR` thành đường dẫn tuyệt đối nếu chạy ở nơi khác hoặc cần cấu hình riêng. Tên nhãn phải khớp tên trong Gmail. Giữ `key` ổn định khi đổi tên nhãn.

Nhãn mặc định `Sao kê/Sao kê tín dụng` gom sao kê thẻ tín dụng của mọi ngân hàng. Financial gán loại thư theo cấu hình nhãn và nhận diện ngân hàng theo địa chỉ `From` trong danh mục dùng chung `banks.json`. Hộp thư có thể kết hợp bộ lọc nhãn Gmail, ngân hàng và loại thư. Thêm `mail_type_name` để đặt tên loại thư trên giao diện. Ví dụ:

```json
[
  { "key": "credit_card_statements", "name": "Sao kê/Sao kê tín dụng", "mail_type": "credit_card_statement", "mail_type_name": "Sao kê thẻ tín dụng" },
  { "key": "receipts", "name": "finance/receipts", "mail_type": "receipt" },
  { "key": "payment_notices", "name": "finance/payment-notices", "mail_type": "payment_notice" }
]
```

Khi server chạy với Gmail đã kết nối, ứng dụng đồng bộ khi khởi động và mỗi 15 phút. Dùng `serve --mail-sync-seconds 300` để đổi chu kỳ thành 5 phút hoặc `serve --mail-sync-seconds 0` để tắt tác vụ nền. Nút **Đồng bộ Gmail** vẫn đọc tất cả nhãn theo yêu cầu. Thư có nhiều nhãn được lưu một lần và giữ các nhãn cùng loại thư tương ứng. Nếu một nhãn không đọc được hoặc một thư lỗi, ứng dụng báo lỗi và tiếp tục các mục khác. CLI báo mã thoát lỗi nếu lượt đồng bộ có mục thất bại, sau khi in kết quả. Khi đồng bộ trọn một nhãn, các liên kết nhãn đã gỡ trên Gmail sẽ được dọn. Nội dung mail đã lưu vẫn xem được trong **Tất cả nhãn**.

## Trích xuất số liệu sao kê

Sau bước lưu mail, Financial đọc lại từ SQLite và gọi parser theo mã ngân hàng nhận diện từ sender. Hiện VIB hỗ trợ nội dung text hoặc HTML, với ngày sao kê, ngày đến hạn, dư nợ và số tiền tối thiểu bằng VND. Kết quả và trạng thái cần xem lại hiển thị trong chi tiết thư. Ngân hàng chưa có parser được ghi nhận riêng.

Chạy riêng bước đọc SQLite bằng `cargo run -- --data-dir ./data extract-mail`. Số liệu được lưu theo từng email, chờ đối soát thành sao kê theo thẻ/kỳ. Tệp đính kèm vẫn ở dạng tham chiếu.

## Cấu hình ngân hàng và thử dữ liệu mới

Ví dụ cấu hình sender của một ngân hàng trong `config/banks.json`:

```json
[
  {
    "key": "vib",
    "name": "VIB",
    "senders": ["statements@example.com"],
    "cards": [{ "id": "C002", "name": "Cash Back" }]
  }
]
```

Sync đối chiếu chính xác địa chỉ người gửi với danh mục. Biến `FINANCE_VIB_SENDER` được dùng khi cấu hình VIB chưa đặt người gửi. Sửa file rồi đồng bộ lại để cập nhật nhãn ngân hàng của mail đã lưu. SQLite giữ mã ngân hàng trong `financial_mail_links`, còn nhãn và loại thư trong `financial_mail_labels`.

Dùng thư mục thử riêng để tạo lại SQLite:

```sh
cargo run -- --data-dir ./data/dev --fresh serve
```

`--fresh` tạo lại database chung `personal-hub.sqlite` trong thư mục được chọn và chạy lại toàn bộ migration. Cấu hình, token OAuth và PDF đã lưu vẫn còn. Database mới có cài đặt chung, email dùng chung, liên kết email Financial và lịch sử migration. Khi schema dev đổi, dùng một `--data-dir` mới hoặc chủ động chạy `--fresh` cho dữ liệu thử có thể bỏ. Giữ thư mục dữ liệu và token ngoài Git.

Toàn bộ dự án dùng chung một chuỗi migration trong `migrations/`. Bảng [mail dùng chung](migrations/0002_mail_messages.sql) lưu dữ liệu email. Bảng [liên kết Financial](migrations/0003_financial_mail_links.sql) lưu nhãn, loại thư và mã ngân hàng. `src/infra/sqlite.rs` mở database, chạy migration và cấp kết nối để ứng dụng truyền vào từng module.

## Kiểm tra build

```sh
cargo fmt --check
cargo check --locked --offline
git diff --check
```
