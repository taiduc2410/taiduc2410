# Hướng Dẫn Thêm Game Mới Vào PartyBox (3 Bước)

Kiến trúc **Game Cartridge** giúp bạn thêm game thứ 4, 5, ..., 20+ mà **không cần đụng vào** code Lobby, QR, Chat, Reconnect, hay Bảng xếp hạng buổi chơi.

## Bước 1: Tạo package mới trong `packages/games/<game-id>/`

Cấu trúc chuẩn của mỗi game:

```text
packages/games/<game-id>/
├── package.json       # Khai báo exports: ./manifest, ./server, ./client
└── src/
    ├── manifest.ts    # GameManifest (tên, mô tả, min/maxPlayers, configFields...)
    ├── server.ts      # ServerGameModule (luật chơi, state projection ẩn thông tin)
    └── client.tsx     # ClientGameModule (giao diện React mobile, tái sử dụng @partybox/game-ui)
```

> **Lưu ý bảo mật (Anti-cheat)**: Trong `server.ts`, hàm `getViewForPlayer(state, playerId)` chỉ được phép trả về thông tin mà `playerId` được phép biết. Khi `playerId === null` (chế độ Spectator), trả về view không chứa bí mật của bất kỳ ai.

## Bước 2: Đăng ký vào Server Registry

Mở `apps/server/src/registry.ts`, import `server.ts` và thêm vào mảng `REGISTERED_GAMES`:

```ts
import { myNewGameServer } from '@partybox/game-my-new-game/server';

const REGISTERED_GAMES = [
  spyUndercoverServer,
  drawGuessServer,
  partyTriviaServer,
  myNewGameServer,
];
```

## Bước 3: Đăng ký vào Client Registry (Lazy-loaded)

Mở `apps/web/src/games/registry.ts`, thêm 1 entry vào `CLIENT_GAME_CATALOG`:

```ts
{
  manifest: myNewGameManifest,
  Board: lazyBoard(() => import('@partybox/game-my-new-game/client')),
}
```

Xong! Game mới sẽ tự động:
- Xuất hiện trong **Kho Game** ở Trang chủ & Sảnh chờ.
- Tự sinh giao diện **Cài đặt phòng** từ `manifest.configFields` và **Luật chơi** từ `manifest.howToPlay`.
- Được tải lười (code-splitting) riêng nên không làm phình kích thước ứng dụng mobile.
- Tích hợp sẵn QR mời bạn, Chat, Emoji Reactions, Reconnect giữ chỗ, và cộng điểm vào **Party Scoreboard**.
