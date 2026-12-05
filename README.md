# Hộp quà Noel AR · t90

Web AR chạy trên trình duyệt điện thoại (không cần cài app).

1. Bấm **Mở hộp quà**, cho phép camera (mặc định camera trước).
2. **Đưa bàn tay vào khung hình, xoè tay**: hạt sáng bay tới vẽ thành khung hộp quà → hộp hiện ra, rung lên → **bung nắp**, 4 thành hộp đổ ra, món quà 3D bay lên kèm tia sáng.
3. Thiệp lời chúc hiện ở dưới (có số thứ tự món quà và số món bạn đã mở).
4. **Nắm tay** để cất quà, **xoè tay** mở hộp mới (hoặc bấm *Mở quà khác*). Mỗi lần mở ưu tiên món chưa gặp, mở đủ 100 món thì quay vòng lại.
5. **Chạm** nút tròn để chụp ảnh, **giữ** để quay video (tối đa 15 giây) → chia sẻ hoặc lưu về máy. Ảnh/video có cả món quà, thiệp lời chúc và logo t90.

## 100 món quà

Toàn bộ 100 món quà được dựng bằng code three.js trong `gifts.js` (không dùng file model), mỗi món có tên và lời chúc riêng trong mảng `GIFTS`. Thêm/sửa lời chúc: sửa trường `g` của món đó.

## Tham số kiểm thử

- `?demo` : tay giả lập, không cần camera (xem trên máy tính)
- `?gift=37` : luôn ra món số 37 (rồi tăng dần)
- `?gallery&page=0` … `page=4` : xem 20 món một trang
- `?cam=back` : mở camera sau
- `?handy=-0.2` : (cùng `?demo`) đặt tay giả lập thấp hơn để thử vị trí thiệp
- `?nointro` : bỏ qua intro mèo t90 (tự bỏ qua khi có `?demo`, `?gallery`, `?autostart`) · `?introauto` : intro tự chạy không cần chạm
- `?debug` : biến `window.__ar` để kiểm tra, `__ar.advance(giây)` tua nhanh kịch bản

## Kỹ thuật

- MediaPipe Hand Landmarker (`lib/`, tự host) chạy trong Web Worker (`detector.worker.js`), tự chuyển về luồng chính nếu trình duyệt không hỗ trợ; three.js r160.
- Toạ độ bàn tay lọc rung bằng One Euro filter.
- Âm thanh chuông tự tổng hợp bằng Web Audio (nút loa góc phải để tắt).
- Thương hiệu: logo và font t90 Round từ bộ nhận diện t90 v3, phối màu Noel (xanh đêm, xanh thông, đỏ, vàng, trắng tuyết). Màn chào và màn chờ có cây thông hạt sáng (`fx.js`) thắp đèn theo tiến độ tải.
- Cần HTTPS để mở camera. Chạy thử local: `python3 -m http.server` rồi mở `http://localhost:8000`.
