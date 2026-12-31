# Hướng dẫn gửi link web cho người yêu (1 phút)

Vì ứng dụng hoàn toàn là web tĩnh (không cần backend), camera trên điện thoại chỉ cần chạy trên địa chỉ **HTTPS**. Chọn một trong 4 cách nhanh nhất dưới đây:

---

## Cách 1: Kéo thả lên Netlify Drop (nhanh nhất, không cần lệnh)

1. Chạy lệnh build (nếu chưa có thư mục `dist/`):
   ```bash
   npm run build
   ```
2. Mở [https://app.netlify.com/drop](https://app.netlify.com/drop).
3. Kéo nguyên thư mục `new-year-hand-magic/dist` thả vào trang web.
4. Nhận ngay link dạng `https://ten-cua-ban.netlify.app`.
5. Mở link đó trên máy của bạn → bấm **"Tùy chỉnh tên & tạo link gửi người yêu"** → nhập tên, ngày yêu, bức thư và 3 lời chúc → bấm **Sao chép link** (hoặc tải mã QR) rồi gửi cho người thương!

---

## Cách 2: Gửi thử ngay từ máy tính bằng Cloudflare Tunnel (`cloudflared`)

Máy của bạn đã cài sẵn `cloudflared.exe`, nên có thể tạo link HTTPS tạm thời để gửi thử qua Zalo/Messenger ngay mà không cần tạo tài khoản:

1. Chạy bản preview ở cửa sổ terminal thứ nhất:
   ```bash
   npm run build
   npm run preview -- --port 4173 --host 127.0.0.1
   ```
2. Mở terminal thứ hai và chạy:
   ```bash
   cloudflared tunnel --url http://127.0.0.1:4173
   ```
3. Copy đường link `https://...trycloudflare.com` vừa hiện ra. Mở link đó để cá nhân hóa lời chúc rồi gửi cho người yêu. *(Lưu ý: link dạng này hoạt động khi máy tính của bạn vẫn bật.)*

---

## Cách 3: Vercel

```bash
npx vercel --prod
```

Vercel sẽ tự nhận dự án Vite, build thư mục `dist/` và trả về link HTTPS cố định miễn phí.

---

## Cách 4: GitHub Pages

1. Đưa thư mục dự án lên GitHub repository mới.
2. Build với `npm run build` (file `vite.config.ts` đã đặt `base: './'` nên chạy tốt trên mọi subpath).
3. Đẩy nội dung thư mục `dist/` lên nhánh `gh-pages`, sau đó bật GitHub Pages trong **Settings → Pages**.

---

## Mẹo nhỏ để người yêu có trải nghiệm mượt nhất

- Nên mở link bằng **Safari** (trên iPhone) hoặc **Chrome** (trên Android/Laptop). Nếu mở trong khung trình duyệt của Zalo/Messenger mà không hiện quyền camera, chạm biểu tượng `⋯` → **Mở bằng trình duyệt**.
- Giữ phòng đủ sáng và đưa tay cách camera khoảng **30–60 cm**.
- Nếu thiết bị cấu hình thấp, mở biểu tượng **Cài đặt** (góc trên bên phải) → chọn mức hiệu năng **Nhẹ (Siêu mượt)**.
