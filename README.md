# 🎉 PartyBox — Kho Game Party Nhiều Người Chơi Trên Điện Thoại

Nền tảng **Mobile Web / PWA Multiplayer Party Games** được xây dựng theo kiến trúc **Game Cartridge / Plugin** với **Full-stack TypeScript** và **Realtime Server (Fastify + Socket.IO)**.

Người chơi chỉ cần mở trình duyệt trên điện thoại, nhập biệt danh và **quét mã QR / nhập mã phòng 4 ký tự** là vào chơi ngay — không cần tải app hay đăng ký tài khoản.

## ✨ Tính năng nổi bật

- **Vào chơi siêu nhanh (Zero-Friction)**: Chọn Avatar + nhập tên + mã phòng/QR.
- **Tối ưu cho điện thoại (Mobile-First PWA)**: Giao diện một tay, vùng chạm lớn, `100dvh` + `safe-area`, cài ra Home Screen, rung phản hồi, âm thanh Web Audio tổng hợp.
- **Chống mất mạng trên mobile**: Tự lưu `sessionToken` và giữ chỗ 90 giây khi khóa màn hình hoặc chuyển app; tự động chuyển quyền chủ phòng (**Host Migration**) nếu Host rời phòng.
- **Chuyển game liền mạch không cần tạo lại phòng**: Điểm cộng dồn vào **Bảng điểm buổi chơi (Party Scoreboard)** xuyên suốt nhiều game.
- **Kiến trúc Game Cartridge dễ mở rộng hàng chục game**: Xem hướng dẫn chi tiết tại [docs/ADDING_A_GAME.md](docs/ADDING_A_GAME.md).

## 🎮 Bộ 3 Game MVP (Wave 1)

1. **🕵️ Ai Là Gián Điệp?** (`3–12 người`): Thẻ mật nhấn giữ chống nhìn lén, kho 60+ cặp từ tiếng Việt, bỏ phiếu loại người, cơ hội Gián Điệp đoán từ lật kèo cuối ván.
2. **🎨 Vẽ & Đoán** (`2–12 người`): Bảng vẽ cảm ứng 60fps đồng bộ realtime, 80+ từ khóa tiếng Việt, chấm đáp án không cần gõ dấu và gợi ý riêng khi đoán gần đúng.
3. **⚡ Đố Vui Tốc Độ** (`2–16 người`): 40+ câu hỏi Việt Nam / Đố mẹo / Khoa học / Giải trí, 4 nút bấm lớn trên mobile, tính điểm tốc độ + chuỗi thắng (Streak) + biểu đồ thống kê sau mỗi câu.

## 🚀 Chạy dự án trên máy & Test trên điện thoại thật

```bash
# 1. Cài dependencies (nếu chưa cài)
npm install

# 2. Chạy đồng thời Realtime Server (3001) và Mobile Web App (5173)
npm run dev
```

- Trên máy tính: mở `http://localhost:5173`.
- **Chơi thử bằng điện thoại thật (cùng mạng Wi-Fi)**: tạo phòng trên máy tính và bấm **+ Mời QR** — ứng dụng tự động nhận địa chỉ IP Wi-Fi nội bộ (LAN) để điện thoại quét QR vào chơi trực tiếp!

## 🧪 Kiểm thử & Build

```bash
npm run typecheck   # Kiểm tra TypeScript toàn monorepo
npm test            # Chạy Unit Test 3 Game Engine + Integration Test Socket.IO
npm run build       # Build production cho Server & Web PWA
```

## 🌐 Triển khai (GitHub Pages + Realtime Server)

1. **Frontend (GitHub Pages)**:
   - Workflow [.github/workflows/deploy-pages.yml](.github/workflows/deploy-pages.yml) tự động build và deploy `apps/web` lên GitHub Pages mỗi khi push lên `develop` hoặc `main`.
   - Trong **Settings → Pages** của repo GitHub, chọn **Source = GitHub Actions** (hoặc dùng nhánh `gh-pages` nếu bật deploy theo nhánh).
2. **Backend Realtime (`apps/server`)**:
   - GitHub Pages chỉ host web tĩnh nên cần triển khai thêm `apps/server` (hỗ trợ WebSocket/Socket.IO) bằng [render.yaml](render.yaml) (Render miễn phí tại region Singapore) hoặc [Dockerfile](Dockerfile) (Railway / Fly.io).
   - Sau khi có URL backend (VD `https://partybox-realtime-server.onrender.com`), bạn có thể:
     - Thêm Repository Variable `VITE_SERVER_URL` trong GitHub (**Settings → Secrets and variables → Actions → Variables**) rồi chạy lại workflow Pages; **hoặc**
     - Nhập trực tiếp URL server ngay trên màn hình chính của web app (và mã QR mời bạn sẽ tự gắn kèm tham số `?server=...`).

