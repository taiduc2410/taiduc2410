import React, { useEffect, useState } from 'react';
import { AVATARS } from '@partybox/shared';
import { AvatarBadge } from '@partybox/game-ui';
import { ArrowRight, PlusCircle, Server, Sparkles, Users, Wifi, WifiOff } from 'lucide-react';
import { CLIENT_GAME_CATALOG } from '../games/registry';
import { getConfiguredServerUrl, setCustomServerUrl } from '../lib/socket';
import { usePartyStore } from '../store/usePartyStore';

interface HomeScreenProps {
  initialRoomCode?: string;
}

export function HomeScreen({ initialRoomCode = '' }: HomeScreenProps) {
  const { profile, setProfile, createRoom, joinRoom, socketConnected, busy } = usePartyStore();
  const [nameInput, setNameInput] = useState(profile.name);
  const [roomCode, setRoomCode] = useState(initialRoomCode.toUpperCase());
  const [selectedPreviewGame, setSelectedPreviewGame] = useState(
    CLIENT_GAME_CATALOG[0]?.manifest.id ?? 'spy-undercover',
  );
  const [serverInput, setServerInput] = useState(() => getConfiguredServerUrl());
  const [showServerConfig, setShowServerConfig] = useState(false);
  const [connectTimedOut, setConnectTimedOut] = useState(false);

  useEffect(() => {
    if (socketConnected) {
      setConnectTimedOut(false);
      return;
    }
    const timer = window.setTimeout(() => setConnectTimedOut(true), 2500);
    return () => window.clearTimeout(timer);
  }, [socketConnected]);

  const handleSaveServerUrl = (e: React.FormEvent) => {
    e.preventDefault();
    setCustomServerUrl(serverInput);
    window.location.reload();
  };

  useEffect(() => {
    if (initialRoomCode) {
      setRoomCode(initialRoomCode.toUpperCase());
    }
  }, [initialRoomCode]);

  const handleNameChange = (value: string) => {
    setNameInput(value);
    setProfile({ ...profile, name: value });
  };

  const handleSelectAvatar = (avatarId: string) => {
    setProfile({ ...profile, name: nameInput, avatarId });
  };

  const handleCreate = async () => {
    setProfile({ ...profile, name: nameInput.trim() });
    await createRoom(selectedPreviewGame);
  };

  const handleJoin = async (e: React.FormEvent) => {
    e.preventDefault();
    setProfile({ ...profile, name: nameInput.trim() });
    await joinRoom(roomCode);
  };

  return (
    <main className="mx-auto flex min-h-[100dvh] w-full max-w-md flex-col gap-5 px-4 safe-top safe-bottom pb-8">
      {/* Top Status & Brand */}
      <header className="flex items-center justify-between pt-2">
        <div className="flex items-center gap-2.5">
          <div className="flex h-11 w-11 items-center justify-center rounded-2xl bg-gradient-to-br from-violet-500 via-fuchsia-500 to-cyan-400 text-2xl shadow-lg shadow-violet-500/30">
            🎉
          </div>
          <div>
            <h1 className="text-xl font-black tracking-tight text-white">PartyBox</h1>
            <p className="text-xs font-medium text-slate-400">Kho game tụ tập trên điện thoại</p>
          </div>
        </div>
        <button
          type="button"
          onClick={() => setShowServerConfig((v) => !v)}
          className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-[11px] font-bold transition ${
            socketConnected
              ? 'bg-emerald-500/15 text-emerald-300 ring-1 ring-emerald-500/30'
              : 'bg-rose-500/15 text-rose-300 ring-1 ring-rose-500/30'
          }`}
        >
          {socketConnected ? <Wifi className="h-3.5 w-3.5" /> : <WifiOff className="h-3.5 w-3.5" />}
          {socketConnected ? 'Sẵn sàng' : connectTimedOut ? 'Chưa kết nối Server' : 'Đang kết nối...'}
        </button>
      </header>

      {(showServerConfig || (!socketConnected && connectTimedOut)) && (
        <form
          onSubmit={handleSaveServerUrl}
          className="rounded-2xl bg-amber-500/10 p-3.5 ring-1 ring-amber-400/30 space-y-2.5"
        >
          <div className="flex items-center gap-1.5 text-xs font-extrabold text-amber-200">
            <Server className="h-4 w-4 shrink-0" />
            <span>Địa chỉ Realtime Server (Socket.IO)</span>
          </div>
          <p className="text-[11px] leading-relaxed text-slate-300">
            GitHub Pages chỉ chạy giao diện tĩnh. Hãy nhập URL server backend (Render/Railway/Fly.io) để tạo phòng chơi online cùng bạn bè:
          </p>
          <div className="flex gap-2">
            <input
              type="url"
              value={serverInput}
              onChange={(e) => setServerInput(e.target.value)}
              placeholder="https://partybox-server.onrender.com"
              className="h-10 min-w-0 flex-1 rounded-xl bg-slate-950/90 px-3 text-xs text-white ring-1 ring-white/15 focus:outline-none focus:ring-2 focus:ring-amber-400"
            />
            <button
              type="submit"
              className="h-10 shrink-0 rounded-xl bg-amber-400 px-3.5 text-xs font-black text-slate-950 active:scale-95"
            >
              Lưu & Kết nối
            </button>
          </div>
        </form>
      )}

      {/* Player Identity Card */}
      <section className="rounded-3xl bg-slate-900/80 p-4 ring-1 ring-white/10 shadow-xl space-y-4">
        <div className="flex items-center gap-3.5">
          <AvatarBadge avatarId={profile.avatarId} size="lg" />
          <div className="min-w-0 flex-1 space-y-1">
            <label htmlFor="nickname-input" className="block text-xs font-bold uppercase tracking-wider text-slate-400">
              Biệt danh của bạn
            </label>
            <input
              id="nickname-input"
              type="text"
              value={nameInput}
              onChange={(e) => handleNameChange(e.target.value)}
              maxLength={20}
              placeholder="Nhập tên (VD: Minh, Linh...)"
              className="h-11 w-full rounded-xl bg-slate-950/90 px-3.5 text-base font-bold text-white placeholder:font-normal placeholder:text-slate-500 ring-1 ring-white/15 focus:outline-none focus:ring-2 focus:ring-violet-400"
            />
          </div>
        </div>

        {/* Avatar Picker */}
        <div className="space-y-1.5">
          <p className="text-xs font-semibold text-slate-400">Chọn nhân vật đại diện</p>
          <div className="grid grid-cols-6 gap-2">
            {AVATARS.map((av) => {
              const selected = profile.avatarId === av.id;
              return (
                <button
                  key={av.id}
                  type="button"
                  title={av.label}
                  aria-label={`Chọn avatar ${av.label}`}
                  onClick={() => handleSelectAvatar(av.id)}
                  className={`flex h-11 items-center justify-center rounded-2xl bg-gradient-to-br ${av.bg} text-xl transition-transform active:scale-90 ${
                    selected
                      ? 'scale-105 ring-2 ring-white shadow-lg'
                      : 'opacity-65 hover:opacity-100'
                  }`}
                >
                  {av.emoji}
                </button>
              );
            })}
          </div>
        </div>
      </section>

      {/* Join Existing Room (Highlighted if opened via invite link / QR) */}
      <form
        onSubmit={handleJoin}
        className={`rounded-3xl p-4 ring-1 space-y-3 ${
          initialRoomCode
            ? 'bg-gradient-to-br from-cyan-500/20 to-violet-500/20 ring-cyan-400/50 shadow-lg shadow-cyan-500/10'
            : 'bg-slate-900/70 ring-white/10'
        }`}
      >
        <div className="flex items-center justify-between">
          <span className="text-sm font-extrabold text-white">
            {initialRoomCode ? '📲 Bạn được mời vào phòng!' : '🔑 Tham gia bằng mã phòng'}
          </span>
          <span className="text-xs text-slate-400">4 ký tự</span>
        </div>
        <div className="flex gap-2">
          <input
            type="text"
            value={roomCode}
            onChange={(e) => setRoomCode(e.target.value.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 4))}
            placeholder="VD: K7M2"
            aria-label="Mã phòng"
            className="h-12 min-w-0 flex-1 rounded-2xl bg-slate-950/90 px-4 text-center text-lg font-black tracking-[0.28em] text-cyan-300 uppercase placeholder:tracking-normal placeholder:font-medium placeholder:text-slate-600 ring-1 ring-white/15 focus:outline-none focus:ring-2 focus:ring-cyan-400"
          />
          <button
            type="submit"
            disabled={busy || !socketConnected || roomCode.length < 4}
            className="flex h-12 shrink-0 items-center gap-1.5 rounded-2xl bg-cyan-400 px-5 text-sm font-black text-slate-950 shadow-lg shadow-cyan-500/25 transition active:scale-95 disabled:opacity-40"
          >
            <span>Vào phòng</span>
            <ArrowRight className="h-4 w-4" />
          </button>
        </div>
      </form>

      {/* Create New Room + Game Preview Picker */}
      <section className="rounded-3xl bg-slate-900/80 p-4 ring-1 ring-white/10 space-y-3.5">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-1.5">
            <Sparkles className="h-4 w-4 text-violet-400" />
            <h2 className="text-sm font-extrabold text-white">Tạo phòng mới & rủ bạn bè</h2>
          </div>
          <span className="rounded-full bg-violet-500/20 px-2 py-0.5 text-[11px] font-bold text-violet-300">
            {CLIENT_GAME_CATALOG.length} game sẵn sàng
          </span>
        </div>

        <div className="space-y-2">
          {CLIENT_GAME_CATALOG.map(({ manifest }) => {
            const active = selectedPreviewGame === manifest.id;
            return (
              <button
                key={manifest.id}
                type="button"
                onClick={() => setSelectedPreviewGame(manifest.id)}
                className={`flex w-full items-center gap-3 rounded-2xl p-3 text-left transition active:scale-[0.99] ${
                  active
                    ? 'bg-violet-500/20 ring-2 ring-violet-400'
                    : 'bg-slate-950/60 ring-1 ring-white/10 hover:bg-slate-800/70'
                }`}
              >
                <div
                  className="flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl text-2xl shadow"
                  style={{ backgroundColor: `${manifest.accentColor}26` }}
                >
                  {manifest.iconEmoji}
                </div>
                <div className="min-w-0 flex-1">
                  <div className="flex items-center gap-2">
                    <p className="truncate text-sm font-extrabold text-white">{manifest.name}</p>
                    <span className="inline-flex items-center gap-0.5 text-[11px] font-semibold text-slate-400">
                      <Users className="h-3 w-3" />
                      {manifest.minPlayers}-{manifest.maxPlayers}
                    </span>
                  </div>
                  <p className="line-clamp-1 text-xs text-slate-400">{manifest.shortDescription}</p>
                </div>
              </button>
            );
          })}
        </div>

        <button
          type="button"
          onClick={handleCreate}
          disabled={busy || !socketConnected}
          className="flex h-13 w-full items-center justify-center gap-2 rounded-2xl bg-gradient-to-r from-violet-500 via-fuchsia-500 to-rose-500 text-base font-black text-white shadow-xl shadow-fuchsia-500/25 transition active:scale-[0.98] disabled:opacity-45"
        >
          <PlusCircle className="h-5 w-5" />
          <span>Tạo Phòng Ngay (Quét QR vào chơi)</span>
        </button>
      </section>
    </main>
  );
}
