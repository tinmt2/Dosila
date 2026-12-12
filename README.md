# Ứng Dụng Chỉnh Sửa Ảnh Áo (Điền Dài, Rộng & Giá)

Ứng dụng web chạy trực tiếp trên trình duyệt (không cần cài đặt server), giúp shop thời trang điền nhanh thông số **Chiều dài**, **Chiều rộng**, **Giá bán** và **Ghi chú/Size** trực tiếp lên ảnh sản phẩm.

## Cấu trúc thư mục
- `index.html` — Giao diện chính
- `style.css` — Giao diện & bố cục
- `app.js` — Xử lý ảnh, kéo thả nhãn chữ, chuyển đổi HEIC & xuất ảnh

## Các tính năng & yêu cầu đã chốt
- **Hỗ trợ định dạng ảnh**: JPG, PNG, WebP, JFIF và **HEIC (ảnh iPhone)** (tự động chuyển đổi bằng thư viện `heic-to`).
- **Tải ảnh linh hoạt**: Chọn file, kéo thả vào khung, hoặc dán trực tiếp từ clipboard (`Ctrl + V`).
- **Giữ nguyên ảnh gốc**: Không thêm khung viền trắng bên ngoài.
- **Hiển thị gọn gàng**: Bỏ đường kẻ/mũi tên vectơ, chỉ hiển thị chữ (**Dài**, **Rộng**, **Giá** và **Ghi chú** tùy chọn).
- **2 chế độ hiển thị**:
  1. *Chữ tách rời + Giá*: Kéo thả tự do từng chữ đến vị trí bất kỳ trên ảnh.
  2. *Thẻ thông số gọn*: Gộp tất cả thông số vào 1 khung duy nhất.
- **Tùy chỉnh**: Cỡ chữ, màu chữ, màu nhãn giá, độ đậm nền nhãn (kéo về `0%` để bỏ nền).
- **Xuất ảnh**: Tải xuống (JPG/PNG chất lượng cao) hoặc **Sao chép ảnh** để dán thẳng vào Zalo/Facebook.

## Hướng phát triển tiếp theo (Ý tưởng đã trao đổi)
- **Mở cả thư mục / nhiều ảnh cùng lúc**:
  - Hiện danh sách ảnh (1/20, 2/20...) để chuyển nhanh từng ảnh.
  - Nhập thông số Dài/Rộng/Giá cho từng áo và bấm **Lưu & qua ảnh kế tiếp**.
  - **Lazy load cho ảnh HEIC**: Chỉ chuyển đổi ảnh đang xem (và tải trước ảnh kế tiếp ở nền) để mở thư mục nhiều ảnh vẫn mượt, không bị chờ lâu.
