# Chúc Mừng Năm Mới 2027 • Phép Màu Đôi Tay

Ứng dụng theo dõi cử động **bàn tay và từng ngón tay** theo thời gian thực bằng **MediaPipe** và **OpenCV**, thiết kế riêng cho chủ đề **Chúc Mừng Năm Mới 2027** để gửi tặng người thương.

Dự án có đầy đủ **2 phiên bản**:
1. **Bản Web chia sẻ bằng link** (mở ngay trên điện thoại, iPad hoặc laptop — không cần cài đặt gì): thư mục gốc của project (`npm run dev` / `npm run build`).
2. **Bản Python Desktop** (chạy trực tiếp bằng `opencv-python` + `mediapipe` + `Pillow`): thư mục [`python-desktop/`](./python-desktop/).

## 7 cử chỉ và hiệu ứng

| # | Cử chỉ | Cách làm | Hiệu ứng trên màn hình |
|---|---|---|---|
| 1 | Xòe 5 ngón tay | Mở rộng cả 5 ngón, giữ ~0.5 giây | Khai pháo hoa Giao Thừa & chữ hạt ánh sáng **2027** |
| 2 | Giơ chữ V (2 ngón) | Giơ thẳng ngón trỏ và ngón giữa, gập 3 ngón còn lại | Mưa bao lì xì đỏ, hoa đào & lời chúc đầu năm |
| 3 | Chỉ 1 ngón trỏ | Giơ 1 ngón trỏ và di chuyển nhẹ | Bút phép vẽ vệt sao lấp lánh trên không |
| 4 | Chụm ngón cái & trỏ | Chạm đầu ngón cái & trỏ (bắn tim / dấu OK) | Bắn chùm tim hồng vàng + câu nhắn dễ thương |
| 5 | Ký hiệu I Love You (🤟) | Mở ngón cái, trỏ và út; gập ngón giữa & áp út | Cực quang tình yêu & chùm tim tỏa sáng |
| 6 | Nắm chặt bàn tay | Nắm chặt 5 ngón, giữ ~1 giây | Đếm ngược 3–2–1 rồi bung pháo hoa đại tiệc & đèn lồng |
| 7 | Ghép tim hai tay | Chạm 2 ngón cái ở dưới và 2 ngón trỏ ở trên | Mở **Bức Thư Tình 2027** có hiệu ứng sáp niêm phong |

*(Hoàn thành 4 cử chỉ đơn cũng tự động mở khóa nút xem thư tình ở góc trên!)*

## Tính năng nổi bật

- **Tạo link gửi người yêu ngay trên web**: bấm *"Tùy chỉnh tên & tạo link gửi người yêu"* để điền tên hai bạn, ngày bắt đầu yêu, nội dung thư tình và 3 lời chúc bao lì xì. Mọi thứ mã hóa gọn trong `#gift=...`, có sẵn nút **Sao chép link** và **mã QR**.
- **Tối ưu mượt trên mọi thiết bị**:
  - Tự động nhận diện cấu hình máy (*Cao / Trung bình / Nhẹ*) và hạ bậc nếu FPS giảm.
  - Pool hạt zero-GC + radial glow sprite vẽ sẵn (không dùng `shadowBlur` gây giật lag trên điện thoại).
  - Làm mượt 21 điểm khớp tay bằng bộ lọc **1-Euro Filter**.
  - Tự chuyển sang CPU delegate nếu thiết bị không hỗ trợ WebGL GPU.
  - **OpenCV.js** chạy bất đồng bộ trên vùng ảnh nhỏ `160x120` để đo độ sáng, năng lượng chuyển động, bật tăng sáng khi phòng tối và vẽ lớp viền vàng **Canny** tùy chọn.
- **Chế độ Demo không cần camera**: vẫn bấm thử được cả 7 cử chỉ và kéo chuột/chạm tay vẽ vệt sao.
- **Chụp ảnh kỷ niệm**: xuất ảnh PNG ghép khung viền vàng *Chúc Mừng Năm Mới 2027*.
- **Bảo mật riêng tư**: hình ảnh camera được xử lý hoàn toàn trên thiết bị của người dùng, không gửi lên bất kỳ máy chủ nào.

## Cách chạy bản Web trên máy

```bash
npm install
npm run setup-assets   # Sao chép WASM & tải model hand_landmarker.task về public/
npm run dev            # Chạy tại http://localhost:5173
```

Xuất bản tĩnh để gửi link cho người yêu:

```bash
npm run build
```

Thư mục `dist/` sau khi build có thể đưa thẳng lên Netlify Drop, Vercel hoặc GitHub Pages (xem hướng dẫn 1 phút trong [`DEPLOY.md`](./DEPLOY.md)).

## Cách chạy bản Python Desktop (OpenCV + MediaPipe)

```bash
cd python-desktop
pip install -r requirements.txt
python new_year_hand_magic.py --to "Em yêu" --from "Anh"
```

Chạy kiểm thử không cần webcam:

```bash
python new_year_hand_magic.py --self-test --to "Ngô Khánh Quỳnh" --from "Anh"
```

Phím tắt trong bản Python: `G` bật/tắt bảng hướng dẫn • `L` bật/tắt tăng sáng CLAHE • `H` mở/đóng thư tình • `Q`/`ESC` thoát.

## Kiểm thử

```bash
npm run typecheck
npm test
npm run verify:e2e
```
