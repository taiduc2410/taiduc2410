import React, { useEffect, useRef, useState } from 'react';
import QRCode from 'qrcode';
import { QUICK_REACTIONS } from '@partybox/shared';
import { AvatarBadge, NativeModal } from '@partybox/game-ui';
import { Check, Copy, MessageCircle, Send, Share2 } from 'lucide-react';
import { usePartyStore } from '../store/usePartyStore';
import { getConfiguredServerUrl } from '../lib/socket';

/* -------------------------------------------------------------------------- */
/* Floating Emoji Reactions Layer                                             */
/* -------------------------------------------------------------------------- */
export function FloatingReactionsLayer() {
  const reactions = usePartyStore((s) => s.floatingReactions);
  return (
    <div
      className="pointer-events-none fixed inset-x-0 bottom-24 z-40 h-64 overflow-clip"
      aria-hidden="true"
    >
      {reactions.map((r) => (
        <div
          key={r.id}
          className="animate-float-reaction absolute bottom-0 flex flex-col items-center"
          style={{ left: `${r.leftPercent}%` }}
        >
          <span className="text-3xl drop-shadow-lg">{r.emoji}</span>
          <span className="rounded-full bg-black/60 px-2 py-0.5 text-[10px] font-bold text-white">
            {r.playerName}
          </span>
        </div>
      ))}
    </div>
  );
}

/* -------------------------------------------------------------------------- */
/* Quick Reaction Strip + Chat Trigger                                        */
/* -------------------------------------------------------------------------- */
export function SocialActionBar() {
  const { sendReaction, unreadChatCount, setChatOpen } = usePartyStore();

  return (
    <div className="flex items-center gap-2 rounded-2xl bg-slate-900/90 p-2 ring-1 ring-white/10">
      <div className="flex min-w-0 flex-1 items-center gap-1 overflow-x-auto">
        {QUICK_REACTIONS.map((emoji) => (
          <button
            key={emoji}
            type="button"
            onClick={() => sendReaction(emoji)}
            aria-label={`Thả biểu cảm ${emoji}`}
            className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-white/5 text-lg transition active:scale-125 hover:bg-white/15"
          >
            {emoji}
          </button>
        ))}
      </div>
      <button
        type="button"
        onClick={() => setChatOpen(true)}
        className="relative flex h-9 shrink-0 items-center gap-1.5 rounded-xl bg-violet-500/20 px-3 text-xs font-bold text-violet-200 ring-1 ring-violet-400/30 active:scale-95"
      >
        <MessageCircle className="h-4 w-4" />
        <span>Chat</span>
        {unreadChatCount > 0 && (
          <span className="absolute -top-1.5 -right-1.5 flex h-5 min-w-5 items-center justify-center rounded-full bg-rose-500 px-1 text-[10px] font-black text-white">
            {unreadChatCount > 9 ? '9+' : unreadChatCount}
          </span>
        )}
      </button>
    </div>
  );
}

/* -------------------------------------------------------------------------- */
/* Room Chat Modal (Native <dialog>)                                          */
/* -------------------------------------------------------------------------- */
export function ChatModal() {
  const { room, session, chatOpen, setChatOpen, sendChat } = usePartyStore();
  const [text, setText] = useState('');
  const endRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (chatOpen) {
      endRef.current?.scrollIntoView({ behavior: 'smooth' });
    }
  }, [chatOpen, room?.messages.length]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!text.trim()) return;
    await sendChat(text);
    setText('');
  };

  return (
    <NativeModal open={chatOpen} onClose={() => setChatOpen(false)} title="💬 Trò chuyện trong phòng">
      <div className="flex flex-col gap-3">
        <div className="flex max-h-72 min-h-48 flex-col gap-2 overflow-y-auto overscroll-contain pr-1">
          {room?.messages.map((m) => {
            if (m.system) {
              return (
                <div
                  key={m.id}
                  className="mx-auto rounded-full bg-white/5 px-3 py-1 text-center text-[11px] font-medium text-slate-400"
                >
                  {m.text}
                </div>
              );
            }
            const isMe = m.playerId === session?.playerId;
            return (
              <div
                key={m.id}
                className={`flex items-end gap-2 ${isMe ? 'flex-row-reverse' : 'flex-row'}`}
              >
                <AvatarBadge avatarId={m.avatarId} size="xs" />
                <div
                  className={`max-w-[78%] rounded-2xl px-3 py-2 text-sm ${
                    isMe
                      ? 'bg-violet-600 text-white rounded-br-sm'
                      : 'bg-slate-800 text-slate-100 rounded-bl-sm'
                  }`}
                >
                  {!isMe && (
                    <p className="mb-0.5 text-[10px] font-bold text-slate-400">{m.playerName}</p>
                  )}
                  <p className="break-words leading-snug">{m.text}</p>
                </div>
              </div>
            );
          })}
          <div ref={endRef} />
        </div>

        <form onSubmit={handleSubmit} className="flex gap-2 pt-1">
          <input
            type="text"
            value={text}
            onChange={(e) => setText(e.target.value)}
            maxLength={200}
            placeholder="Nhắn gì đó cho cả phòng..."
            className="h-11 min-w-0 flex-1 rounded-xl bg-slate-950 px-3.5 text-sm text-white ring-1 ring-white/15 focus:outline-none focus:ring-2 focus:ring-violet-400"
          />
          <button
            type="submit"
            disabled={!text.trim()}
            aria-label="Gửi tin nhắn"
            className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-violet-500 text-white disabled:opacity-40"
          >
            <Send className="h-4 w-4" />
          </button>
        </form>
      </div>
    </NativeModal>
  );
}

/* -------------------------------------------------------------------------- */
/* Invite QR Code Modal (Auto-detects LAN IP when hosted on localhost)        */
/* -------------------------------------------------------------------------- */
export function InviteModal({
  open,
  onClose,
  roomCode,
}: {
  open: boolean;
  onClose: () => void;
  roomCode: string;
}) {
  const [qrDataUrl, setQrDataUrl] = useState<string>('');
  const [lanIp, setLanIp] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);

  const isLocalhost =
    typeof window !== 'undefined' &&
    (window.location.hostname === 'localhost' || window.location.hostname === '127.0.0.1');

  const joinUrl = (() => {
    if (typeof window === 'undefined') return '';
    const pathname = window.location.pathname || '/';
    const customServer = getConfiguredServerUrl();
    const serverParam =
      customServer && !import.meta.env.VITE_SERVER_URL
        ? `&server=${encodeURIComponent(customServer)}`
        : '';
    if (isLocalhost && lanIp) {
      const port = window.location.port ? `:${window.location.port}` : '';
      return `${window.location.protocol}//${lanIp}${port}${pathname}?room=${roomCode}${serverParam}`;
    }
    return `${window.location.origin}${pathname}?room=${roomCode}${serverParam}`;
  })();

  useEffect(() => {
    if (!open || !isLocalhost) return;
    fetch('/api/network')
      .then((r) => r.json())
      .then((data: { lanIps?: string[] }) => {
        if (data.lanIps && data.lanIps.length > 0) {
          setLanIp(data.lanIps[0]!);
        }
      })
      .catch(() => {});
  }, [open, isLocalhost]);

  useEffect(() => {
    if (!open || !joinUrl) return;
    QRCode.toDataURL(joinUrl, {
      width: 240,
      margin: 2,
      color: { dark: '#0f172a', light: '#ffffff' },
    })
      .then(setQrDataUrl)
      .catch(() => {});
  }, [open, joinUrl]);

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(joinUrl);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1800);
    } catch {
      // Ignore
    }
  };

  const handleShare = async () => {
    if (navigator.share) {
      try {
        await navigator.share({
          title: `Tham gia phòng PartyBox ${roomCode}`,
          text: `Vào chơi game nhóm cùng mình nhé! Mã phòng: ${roomCode}`,
          url: joinUrl,
        });
        return;
      } catch {
        // Fallback to copy
      }
    }
    await handleCopy();
  };

  return (
    <NativeModal open={open} onClose={onClose} title="📲 Mời bạn bè vào phòng">
      <div className="flex flex-col items-center gap-4 text-center">
        <div className="rounded-3xl bg-white p-3 shadow-xl">
          {qrDataUrl ? (
            <img src={qrDataUrl} alt={`Mã QR vào phòng ${roomCode}`} className="h-52 w-52" />
          ) : (
            <div className="flex h-52 w-52 items-center justify-center text-slate-400">
              Đang tạo QR...
            </div>
          )}
        </div>

        <div className="space-y-1">
          <p className="text-xs font-bold uppercase tracking-wider text-slate-400">Mã phòng</p>
          <p className="text-4xl font-black tracking-[0.25em] text-cyan-300">{roomCode}</p>
        </div>

        <div className="w-full rounded-xl bg-slate-950/90 px-3 py-2 text-xs text-slate-300 break-all ring-1 ring-white/10">
          {joinUrl}
        </div>

        {isLocalhost && lanIp && (
          <p className="text-[11px] text-emerald-300">
            Đã tự động gắn IP mạng Wi-Fi ({lanIp}) để điện thoại cùng mạng quét QR vào chơi ngay!
          </p>
        )}

        <div className="grid w-full grid-cols-2 gap-2.5">
          <button
            type="button"
            onClick={handleCopy}
            className="flex h-12 items-center justify-center gap-2 rounded-2xl bg-white/10 text-sm font-bold text-white active:scale-95"
          >
            {copied ? <Check className="h-4 w-4 text-emerald-400" /> : <Copy className="h-4 w-4" />}
            <span>{copied ? 'Đã sao chép!' : 'Chép link'}</span>
          </button>
          <button
            type="button"
            onClick={handleShare}
            className="flex h-12 items-center justify-center gap-2 rounded-2xl bg-gradient-to-r from-cyan-400 to-violet-500 text-sm font-black text-slate-950 active:scale-95"
          >
            <Share2 className="h-4 w-4" />
            <span>Chia sẻ ngay</span>
          </button>
        </div>
      </div>
    </NativeModal>
  );
}
