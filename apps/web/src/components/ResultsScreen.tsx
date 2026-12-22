import React, { useEffect } from 'react';
import confetti from 'canvas-confetti';
import { AvatarBadge } from '@partybox/game-ui';
import { ArrowLeft, RotateCcw, Sparkles, Trophy } from 'lucide-react';
import { usePartyStore } from '../store/usePartyStore';
import { SocialActionBar } from './SocialOverlay';

export function ResultsScreen() {
  const { room, session, playAgain, returnToLobby } = usePartyStore();

  const results = room?.lastResults;
  const me = room?.players.find((p) => p.id === session?.playerId);
  const isHost = Boolean(me?.isHost);

  useEffect(() => {
    if (!results) return;
    confetti({
      particleCount: 70,
      spread: 68,
      origin: { y: 0.6 },
    });
  }, [results?.gameId, results?.title]);

  if (!room || !results) return null;

  const topThree = results.standings.slice(0, 3);

  return (
    <div className="mx-auto flex min-h-[100dvh] w-full max-w-md flex-col gap-4 px-4 safe-top safe-bottom pb-28">
      {/* Banner */}
      <header className="rounded-3xl bg-gradient-to-br from-violet-600/35 via-fuchsia-600/25 to-amber-500/25 p-5 text-center ring-1 ring-white/15 shadow-xl space-y-2">
        <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl bg-amber-400/20 text-amber-300 ring-1 ring-amber-400/40">
          <Trophy className="h-6 w-6" />
        </div>
        <h1 className="text-2xl font-black text-white">{results.title}</h1>
        {results.subtitle && <p className="text-sm text-slate-200">{results.subtitle}</p>}
      </header>

      {/* Highlights */}
      {results.highlights && results.highlights.length > 0 && (
        <div className="grid grid-cols-2 gap-2.5">
          {results.highlights.map((h, i) => (
            <div
              key={i}
              className="rounded-2xl bg-slate-900/85 p-3 text-center ring-1 ring-white/10"
            >
              <p className="text-[11px] font-bold uppercase tracking-wider text-slate-400">
                {h.label}
              </p>
              <p className="mt-1 text-base font-black text-cyan-300">{h.value}</p>
            </div>
          ))}
        </div>
      )}

      {/* Top 3 Podium */}
      {topThree.length > 0 && (
        <section className="grid grid-cols-3 items-end gap-2 pt-2">
          {[topThree[1], topThree[0], topThree[2]].map((entry, slot) => {
            if (!entry) return <div key={slot} />;
            const isFirst = slot === 1;
            const medal = isFirst ? '🥇' : slot === 0 ? '🥈' : '🥉';
            return (
              <div
                key={entry.playerId}
                className={`flex flex-col items-center gap-1.5 rounded-2xl p-3 text-center ring-1 ${
                  isFirst
                    ? 'bg-gradient-to-b from-amber-500/25 to-slate-900/90 ring-amber-400/50 pb-5'
                    : 'bg-slate-900/80 ring-white/10'
                }`}
              >
                <span className="text-xl">{medal}</span>
                <AvatarBadge avatarId={entry.avatarId} size={isFirst ? 'lg' : 'md'} />
                <p className="w-full truncate text-xs font-extrabold text-white">{entry.name}</p>
                <p className="text-sm font-black text-amber-300">+{entry.roundPoints}đ</p>
              </div>
            );
          })}
        </section>
      )}

      {/* Full Party Scoreboard */}
      <section className="flex-1 rounded-3xl bg-slate-900/80 p-4 ring-1 ring-white/10 space-y-2.5">
        <div className="flex items-center justify-between">
          <h2 className="flex items-center gap-1.5 text-sm font-extrabold text-white">
            <Sparkles className="h-4 w-4 text-amber-400" />
            <span>Bảng điểm buổi chơi</span>
          </h2>
          <span className="text-[11px] font-semibold text-slate-400">Ván này / Tổng</span>
        </div>

        <div className="space-y-2">
          {results.standings.map((entry) => {
            const isMe = entry.playerId === session?.playerId;
            return (
              <div
                key={entry.playerId}
                className={`flex items-center gap-3 rounded-2xl p-2.5 ring-1 ${
                  isMe
                    ? 'bg-violet-500/20 ring-violet-400/40'
                    : 'bg-slate-950/60 ring-white/5'
                }`}
              >
                <span className="w-6 text-center text-sm font-black text-slate-400">
                  #{entry.rank}
                </span>
                <AvatarBadge avatarId={entry.avatarId} size="sm" />
                <div className="min-w-0 flex-1">
                  <p className="truncate text-sm font-bold text-white">{entry.name}</p>
                  {entry.badge && (
                    <p className="truncate text-[11px] font-semibold text-cyan-300">
                      {entry.badge}
                    </p>
                  )}
                </div>
                <div className="text-right tabular-nums">
                  <p className="text-sm font-black text-emerald-400">+{entry.roundPoints}đ</p>
                  <p className="text-[11px] font-semibold text-slate-400">
                    Tổng {entry.totalPartyScore}đ
                  </p>
                </div>
              </div>
            );
          })}
        </div>
      </section>

      <SocialActionBar />

      {/* Host controls */}
      <div className="fixed inset-x-0 bottom-0 z-30 border-t border-white/10 bg-[#0b0d17]/95 px-4 pt-3 safe-bottom backdrop-blur-md">
        <div className="mx-auto max-w-md">
          {isHost ? (
            <div className="grid grid-cols-2 gap-2.5">
              <button
                type="button"
                onClick={returnToLobby}
                className="flex h-12 items-center justify-center gap-1.5 rounded-2xl bg-white/10 text-sm font-bold text-white active:scale-95"
              >
                <ArrowLeft className="h-4 w-4" />
                <span>Đổi game khác</span>
              </button>
              <button
                type="button"
                onClick={playAgain}
                className="flex h-12 items-center justify-center gap-1.5 rounded-2xl bg-gradient-to-r from-violet-500 to-fuchsia-500 text-sm font-black text-white shadow-lg active:scale-95"
              >
                <RotateCcw className="h-4 w-4" />
                <span>Chơi lại ngay</span>
              </button>
            </div>
          ) : (
            <p className="py-2 text-center text-xs font-semibold text-slate-400">
              Đang chờ chủ phòng chọn chơi lại hoặc chuyển sang game mới...
            </p>
          )}
        </div>
      </div>
    </div>
  );
}
