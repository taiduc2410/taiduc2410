import React, { useState } from 'react';
import type { ConfigFieldSpec } from '@partybox/shared';
import { AvatarBadge, NativeModal } from '@partybox/game-ui';
import {
  CheckCircle2,
  Gamepad2,
  HelpCircle,
  LogOut,
  Play,
  QrCode,
  Settings2,
  Trophy,
  UserX,
  Users,
  Volume2,
  VolumeX,
} from 'lucide-react';
import { CLIENT_GAME_CATALOG, getClientGame } from '../games/registry';
import { usePartyStore } from '../store/usePartyStore';
import { InviteModal, SocialActionBar } from './SocialOverlay';

function DynamicConfigForm({
  fields,
  values,
  editable,
  onChange,
}: {
  fields: ConfigFieldSpec[];
  values: Record<string, unknown>;
  editable: boolean;
  onChange: (patch: Record<string, unknown>) => void;
}) {
  return (
    <div className="space-y-3">
      {fields.map((field) => {
        const current = values[field.key] ?? field.defaultValue;
        if (field.type === 'select') {
          return (
            <div key={field.key} className="space-y-1">
              <label className="text-xs font-bold text-slate-300">{field.label}</label>
              <select
                disabled={!editable}
                value={String(current)}
                onChange={(e) => onChange({ [field.key]: e.target.value })}
                className="h-11 w-full rounded-xl bg-slate-950 px-3 text-sm font-semibold text-white ring-1 ring-white/15 focus:outline-none focus:ring-2 focus:ring-violet-400 disabled:opacity-60"
              >
                {field.options.map((opt) => (
                  <option key={opt.value} value={opt.value}>
                    {opt.label}
                  </option>
                ))}
              </select>
            </div>
          );
        }

        if (field.type === 'number') {
          const num = Number(current);
          const step = field.step ?? 1;
          return (
            <div key={field.key} className="flex items-center justify-between gap-3">
              <span className="text-xs font-bold text-slate-300">{field.label}</span>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  disabled={!editable || num <= field.min}
                  onClick={() => onChange({ [field.key]: Math.max(field.min, num - step) })}
                  className="flex h-9 w-9 items-center justify-center rounded-xl bg-white/10 text-base font-black text-white active:scale-90 disabled:opacity-35"
                >
                  −
                </button>
                <span className="min-w-16 text-center text-sm font-black tabular-nums text-white">
                  {num}
                  {field.unit ? ` ${field.unit}` : ''}
                </span>
                <button
                  type="button"
                  disabled={!editable || num >= field.max}
                  onClick={() => onChange({ [field.key]: Math.min(field.max, num + step) })}
                  className="flex h-9 w-9 items-center justify-center rounded-xl bg-white/10 text-base font-black text-white active:scale-90 disabled:opacity-35"
                >
                  +
                </button>
              </div>
            </div>
          );
        }

        return (
          <label
            key={field.key}
            className="flex items-center justify-between gap-3 rounded-xl bg-white/5 px-3 py-2.5"
          >
            <span className="text-xs font-bold text-slate-200">{field.label}</span>
            <input
              type="checkbox"
              disabled={!editable}
              checked={Boolean(current)}
              onChange={(e) => onChange({ [field.key]: e.target.checked })}
              className="h-5 w-5 rounded accent-violet-500"
            />
          </label>
        );
      })}
    </div>
  );
}

export function LobbyScreen() {
  const {
    room,
    session,
    soundMuted,
    toggleMute,
    leaveRoom,
    selectGame,
    updateConfig,
    toggleReady,
    kickPlayer,
    startGame,
  } = usePartyStore();

  const [inviteOpen, setInviteOpen] = useState(false);
  const [catalogOpen, setCatalogOpen] = useState(false);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [rulesOpen, setRulesOpen] = useState(false);

  if (!room || !session) return null;

  const me = room.players.find((p) => p.id === session.playerId);
  const isHost = Boolean(me?.isHost);
  const activeGame = getClientGame(room.selectedGameId) ?? CLIENT_GAME_CATALOG[0]!;
  const manifest = activeGame.manifest;
  const onlineCount = room.players.filter((p) => p.connected).length;
  const canStart = onlineCount >= manifest.minPlayers && onlineCount <= manifest.maxPlayers;

  return (
    <div className="mx-auto flex min-h-[100dvh] w-full max-w-md flex-col gap-3.5 px-4 safe-top safe-bottom pb-28">
      {/* Top Bar */}
      <header className="flex items-center justify-between gap-2 pt-1">
        <button
          type="button"
          onClick={() => setInviteOpen(true)}
          className="flex items-center gap-2 rounded-2xl bg-slate-900/90 px-3.5 py-2 ring-1 ring-cyan-400/35 active:scale-95"
        >
          <QrCode className="h-4 w-4 text-cyan-400" />
          <div className="text-left">
            <p className="text-[10px] font-bold uppercase tracking-wider text-slate-400">Mã phòng</p>
            <p className="text-base font-black leading-none tracking-[0.2em] text-cyan-300">
              {room.code}
            </p>
          </div>
        </button>

        <div className="flex items-center gap-1.5">
          <button
            type="button"
            onClick={() => setInviteOpen(true)}
            className="h-10 rounded-xl bg-cyan-400/15 px-3 text-xs font-extrabold text-cyan-300 ring-1 ring-cyan-400/30 active:scale-95"
          >
            + Mời QR
          </button>
          <button
            type="button"
            onClick={toggleMute}
            aria-label={soundMuted ? 'Bật âm thanh' : 'Tắt âm thanh'}
            className="flex h-10 w-10 items-center justify-center rounded-xl bg-slate-900/90 text-slate-300 ring-1 ring-white/10"
          >
            {soundMuted ? <VolumeX className="h-4 w-4" /> : <Volume2 className="h-4 w-4" />}
          </button>
          <button
            type="button"
            onClick={leaveRoom}
            aria-label="Rời phòng"
            className="flex h-10 w-10 items-center justify-center rounded-xl bg-rose-500/15 text-rose-300 ring-1 ring-rose-500/25"
          >
            <LogOut className="h-4 w-4" />
          </button>
        </div>
      </header>

      {/* Selected Game Card */}
      <section
        className="relative overflow-hidden rounded-3xl p-4 ring-1 ring-white/15 shadow-xl"
        style={{
          background: `linear-gradient(135deg, ${manifest.accentColor}2e 0%, rgba(15,23,42,0.95) 70%)`,
        }}
      >
        <div className="flex items-start gap-3.5">
          <div
            className="flex h-14 w-14 shrink-0 items-center justify-center rounded-2xl text-3xl shadow-lg ring-1 ring-white/20"
            style={{ backgroundColor: `${manifest.accentColor}35` }}
          >
            {manifest.iconEmoji}
          </div>
          <div className="min-w-0 flex-1 space-y-1">
            <div className="flex flex-wrap items-center gap-1.5">
              <span className="rounded-full bg-white/15 px-2 py-0.5 text-[10px] font-extrabold uppercase tracking-wider text-white">
                Game đang chọn
              </span>
              <span className="text-[11px] font-semibold text-slate-300">
                {manifest.minPlayers}-{manifest.maxPlayers} người • {manifest.estimatedMinutes}
              </span>
            </div>
            <h2 className="text-xl font-black text-white">{manifest.name}</h2>
            <p className="text-xs leading-relaxed text-slate-200/85">{manifest.shortDescription}</p>
          </div>
        </div>

        <div className="mt-3.5 grid grid-cols-3 gap-2">
          <button
            type="button"
            onClick={() => setCatalogOpen(true)}
            className="flex h-10 items-center justify-center gap-1.5 rounded-xl bg-white/15 px-2 text-xs font-extrabold text-white active:scale-95"
          >
            <Gamepad2 className="h-4 w-4" />
            <span>{isHost ? 'Đổi game' : 'Kho game'}</span>
          </button>
          <button
            type="button"
            onClick={() => setSettingsOpen(true)}
            className="flex h-10 items-center justify-center gap-1.5 rounded-xl bg-white/10 px-2 text-xs font-bold text-slate-100 active:scale-95"
          >
            <Settings2 className="h-4 w-4" />
            <span>Cài đặt</span>
          </button>
          <button
            type="button"
            onClick={() => setRulesOpen(true)}
            className="flex h-10 items-center justify-center gap-1.5 rounded-xl bg-white/10 px-2 text-xs font-bold text-slate-100 active:scale-95"
          >
            <HelpCircle className="h-4 w-4" />
            <span>Luật chơi</span>
          </button>
        </div>
      </section>

      {/* Player Roster */}
      <section className="flex-1 rounded-3xl bg-slate-900/75 p-4 ring-1 ring-white/10 space-y-3">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2">
            <Users className="h-4 w-4 text-violet-400" />
            <h3 className="text-sm font-extrabold text-white">
              Người chơi ({onlineCount}/{manifest.maxPlayers})
            </h3>
          </div>
          {!canStart && (
            <span className="rounded-full bg-amber-500/20 px-2.5 py-0.5 text-[11px] font-bold text-amber-300">
              Cần thêm {Math.max(0, manifest.minPlayers - onlineCount)} người
            </span>
          )}
        </div>

        <div className="grid grid-cols-1 gap-2">
          {room.players.map((p) => {
            const isMe = p.id === session.playerId;
            return (
              <div
                key={p.id}
                className={`flex items-center gap-3 rounded-2xl p-2.5 ring-1 transition ${
                  isMe
                    ? 'bg-violet-500/15 ring-violet-400/40'
                    : 'bg-slate-950/60 ring-white/5'
                } ${!p.connected ? 'opacity-55' : ''}`}
              >
                <AvatarBadge
                  avatarId={p.avatarId}
                  size="md"
                  isHost={p.isHost}
                  connected={p.connected}
                />
                <div className="min-w-0 flex-1">
                  <div className="flex items-center gap-1.5">
                    <p className="truncate text-sm font-extrabold text-white">
                      {p.name}
                      {isMe && <span className="ml-1 text-xs font-normal text-violet-300">(Bạn)</span>}
                    </p>
                  </div>
                  <div className="flex items-center gap-2 text-[11px] text-slate-400">
                    <span>{p.isHost ? 'Chủ phòng' : p.connected ? (p.isReady ? 'Đã sẵn sàng' : 'Đang chờ') : 'Mất kết nối...'}</span>
                    {p.partyScore > 0 && (
                      <span className="inline-flex items-center gap-0.5 font-bold text-amber-300">
                        <Trophy className="h-3 w-3" /> {p.partyScore}đ
                      </span>
                    )}
                  </div>
                </div>

                {p.isReady && p.connected && (
                  <CheckCircle2 className="h-5 w-5 shrink-0 text-emerald-400" />
                )}

                {isHost && !p.isHost && (
                  <button
                    type="button"
                    onClick={() => kickPlayer(p.id)}
                    title={`Mời ${p.name} ra khỏi phòng`}
                    aria-label={`Mời ${p.name} ra khỏi phòng`}
                    className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-white/5 text-slate-400 hover:bg-rose-500/20 hover:text-rose-300"
                  >
                    <UserX className="h-4 w-4" />
                  </button>
                )}
              </div>
            );
          })}
        </div>
      </section>

      {/* Social Reaction Bar */}
      <SocialActionBar />

      {/* Sticky Bottom Primary Action (Thumb Zone) */}
      <div className="fixed inset-x-0 bottom-0 z-30 border-t border-white/10 bg-[#0b0d17]/95 px-4 pt-3 safe-bottom backdrop-blur-md">
        <div className="mx-auto max-w-md">
          {isHost ? (
            <button
              type="button"
              disabled={!canStart}
              onClick={startGame}
              className="flex h-13 w-full items-center justify-center gap-2 rounded-2xl bg-gradient-to-r from-violet-500 via-fuchsia-500 to-rose-500 text-base font-black text-white shadow-xl shadow-fuchsia-500/25 transition active:scale-[0.98] disabled:from-slate-700 disabled:to-slate-700 disabled:text-slate-400 disabled:shadow-none"
            >
              <Play className="h-5 w-5 fill-current" />
              <span>
                {canStart
                  ? `Bắt đầu ${manifest.name}`
                  : `Chờ đủ ${manifest.minPlayers} người để bắt đầu`}
              </span>
            </button>
          ) : (
            <button
              type="button"
              onClick={toggleReady}
              className={`flex h-13 w-full items-center justify-center gap-2 rounded-2xl text-base font-black transition active:scale-[0.98] ${
                me?.isReady
                  ? 'bg-emerald-500/20 text-emerald-300 ring-2 ring-emerald-400'
                  : 'bg-gradient-to-r from-cyan-400 to-violet-500 text-slate-950 shadow-lg'
              }`}
            >
              <CheckCircle2 className="h-5 w-5" />
              <span>{me?.isReady ? 'Đã sẵn sàng! Chờ chủ phòng...' : 'Sẵn sàng chơi!'}</span>
            </button>
          )}
        </div>
      </div>

      {/* Modals */}
      <InviteModal open={inviteOpen} onClose={() => setInviteOpen(false)} roomCode={room.code} />

      <NativeModal
        open={catalogOpen}
        onClose={() => setCatalogOpen(false)}
        title="🎮 Kho Game PartyBox"
      >
        <div className="space-y-2.5">
          {CLIENT_GAME_CATALOG.map(({ manifest: g }) => {
            const selected = g.id === room.selectedGameId;
            return (
              <button
                key={g.id}
                type="button"
                disabled={!isHost}
                onClick={() => {
                  if (isHost) {
                    selectGame(g.id);
                    setCatalogOpen(false);
                  }
                }}
                className={`flex w-full items-start gap-3 rounded-2xl p-3.5 text-left transition ${
                  selected
                    ? 'bg-violet-500/20 ring-2 ring-violet-400'
                    : 'bg-slate-950/70 ring-1 ring-white/10 hover:bg-slate-800/80'
                } ${!isHost ? 'cursor-default' : 'active:scale-[0.98]'}`}
              >
                <div
                  className="flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl text-2xl"
                  style={{ backgroundColor: `${g.accentColor}2e` }}
                >
                  {g.iconEmoji}
                </div>
                <div className="min-w-0 flex-1 space-y-1">
                  <div className="flex items-center justify-between gap-2">
                    <p className="font-extrabold text-white">{g.name}</p>
                    <span className="shrink-0 text-[11px] font-bold text-slate-400">
                      {g.minPlayers}-{g.maxPlayers} người
                    </span>
                  </div>
                  <p className="text-xs text-slate-300">{g.shortDescription}</p>
                  <div className="flex flex-wrap gap-1 pt-0.5">
                    {g.tags.map((t) => (
                      <span
                        key={t}
                        className="rounded-full bg-white/10 px-2 py-0.5 text-[10px] font-semibold text-slate-300"
                      >
                        {t}
                      </span>
                    ))}
                  </div>
                </div>
              </button>
            );
          })}
          {!isHost && (
            <p className="pt-1 text-center text-xs text-slate-400">
              Chỉ chủ phòng mới có thể chuyển đổi game cho cả phòng.
            </p>
          )}
        </div>
      </NativeModal>

      <NativeModal
        open={settingsOpen}
        onClose={() => setSettingsOpen(false)}
        title={`⚙️ Cài đặt — ${manifest.name}`}
      >
        <div className="space-y-4">
          <DynamicConfigForm
            fields={manifest.configFields}
            values={room.gameConfig}
            editable={isHost}
            onChange={updateConfig}
          />
          {!isHost && (
            <p className="text-center text-xs text-slate-400">
              Bạn đang xem cài đặt do chủ phòng thiết lập.
            </p>
          )}
        </div>
      </NativeModal>

      <NativeModal
        open={rulesOpen}
        onClose={() => setRulesOpen(false)}
        title={`📖 Luật chơi — ${manifest.name}`}
      >
        <ol className="space-y-3">
          {manifest.howToPlay.map((step, idx) => (
            <li
              key={idx}
              className="flex items-start gap-3 rounded-2xl bg-slate-950/70 p-3 ring-1 ring-white/10"
            >
              <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-violet-500 text-xs font-black text-white">
                {idx + 1}
              </span>
              <p className="text-sm leading-relaxed text-slate-200">{step}</p>
            </li>
          ))}
        </ol>
      </NativeModal>
    </div>
  );
}
