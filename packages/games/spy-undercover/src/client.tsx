import React, { useState } from 'react';
import type { ClientGameModule, ClientGameProps } from '@partybox/game-sdk';
import {
  AvatarBadge,
  CountdownBar,
  PlayerVoteGrid,
  SecretRevealCard,
} from '@partybox/game-ui';
import { Check, Eye, FastForward, Send, ShieldAlert, Skull, Vote } from 'lucide-react';
import { spyUndercoverManifest } from './manifest.js';
import type { SpyAction, SpyPlayerView } from './server.js';

function SpyUndercoverBoard({
  view,
  myPlayerId,
  isHost,
  isSpectator,
  players,
  phaseEndsAt,
  serverTimeOffset,
  sendAction,
  playSound,
  vibrate,
}: ClientGameProps<SpyPlayerView, SpyAction>) {
  const [clueText, setClueText] = useState('');
  const [guessText, setGuessText] = useState('');
  const [peekingInDiscuss, setPeekingInDiscuss] = useState(false);

  const playerMap = new Map(players.map((p) => [p.id, p]));
  const amAlive = view.aliveIds.includes(myPlayerId) && !isSpectator;
  const roundClues = view.clues.filter((c) => c.round === view.round);
  const mySubmittedClue = roundClues.some((c) => c.playerId === myPlayerId);
  const amReadyVote = view.readyVoteIds.includes(myPlayerId);
  const majorityNeeded = Math.ceil(view.aliveIds.length / 2);

  const handleSubmitClue = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!clueText.trim()) return;
    playSound('tap');
    const res = await sendAction({ type: 'submit_clue', text: clueText.trim() });
    if (res.ok) setClueText('');
  };

  const handleSpyGuess = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!guessText.trim()) return;
    playSound('reveal');
    await sendAction({ type: 'spy_guess', word: guessText.trim() });
    setGuessText('');
  };

  return (
    <div className="flex flex-col gap-3.5">
      {/* Round & Timer Header */}
      <div className="rounded-2xl bg-slate-900/85 p-3 ring-1 ring-white/10 space-y-2">
        <div className="flex items-center justify-between text-xs font-bold">
          <span className="rounded-full bg-rose-500/20 px-2.5 py-0.5 text-rose-300">
            Vòng {view.round}
          </span>
          <span className="text-slate-300">
            Còn sống: <strong className="text-white">{view.aliveIds.length}</strong>/{view.playerOrder.length}
          </span>
        </div>
        <CountdownBar
          phaseEndsAt={phaseEndsAt}
          serverTimeOffset={serverTimeOffset}
          onUrgentTick={() => playSound('tick')}
          label={
            view.phase === 'reveal'
              ? 'Xem từ khóa bí mật'
              : view.phase === 'discuss'
                ? 'Thảo luận & mô tả từ khóa'
                : view.phase === 'vote'
                  ? 'Bỏ phiếu tìm Gián Điệp!'
                  : view.phase === 'spy_guess'
                    ? 'Cơ hội cuối của Gián Điệp!'
                    : 'Kết quả vòng này'
          }
        />
      </div>

      {/* PHASE 1: REVEAL */}
      {view.phase === 'reveal' && (
        <div className="space-y-3.5">
          {view.myWord ? (
            <SecretRevealCard
              title="Từ khóa bí mật của bạn"
              secretText={view.myWord}
              subtitle="Ghi nhớ thật kỹ — đừng đọc thẳng từ này ra nhé!"
              onPeek={() => {
                playSound('reveal');
                vibrate(15);
              }}
            />
          ) : (
            <div className="rounded-3xl bg-slate-900/80 p-6 text-center ring-1 ring-white/10">
              <p className="text-sm font-bold text-slate-300">
                Bạn đang ở chế độ xem. Mọi người đang lén xem mật từ của mình...
              </p>
            </div>
          )}

          {amAlive && (
            <button
              type="button"
              disabled={view.myConfirmedWord}
              onClick={() => {
                playSound('tap');
                vibrate(15);
                sendAction({ type: 'confirm_word' });
              }}
              className={`flex h-13 w-full items-center justify-center gap-2 rounded-2xl text-base font-black transition active:scale-[0.98] ${
                view.myConfirmedWord
                  ? 'bg-emerald-500/20 text-emerald-300 ring-2 ring-emerald-400/50'
                  : 'bg-gradient-to-r from-rose-500 to-fuchsia-600 text-white shadow-lg'
              }`}
            >
              <Check className="h-5 w-5" />
              <span>
                {view.myConfirmedWord
                  ? `Đã xác nhận (${view.confirmedCount}/${view.aliveIds.length})`
                  : 'Tôi đã nhớ từ khóa!'}
              </span>
            </button>
          )}

          {isHost && (
            <button
              type="button"
              onClick={() => sendAction({ type: 'skip_phase' })}
              className="flex h-10 w-full items-center justify-center gap-1.5 rounded-xl bg-white/10 text-xs font-bold text-slate-200 active:scale-95"
            >
              <FastForward className="h-3.5 w-3.5" />
              <span>Bỏ qua chờ — Vào thảo luận ngay</span>
            </button>
          )}
        </div>
      )}

      {/* PHASE 2: DISCUSS */}
      {view.phase === 'discuss' && (
        <div className="space-y-3">
          {/* Quick Hold-to-Peek reminder */}
          {view.myWord && (
            <button
              type="button"
              onPointerDown={() => setPeekingInDiscuss(true)}
              onPointerUp={() => setPeekingInDiscuss(false)}
              onPointerLeave={() => setPeekingInDiscuss(false)}
              onPointerCancel={() => setPeekingInDiscuss(false)}
              className="flex h-11 w-full items-center justify-center gap-2 rounded-2xl bg-slate-900/90 px-4 text-sm font-bold text-rose-200 ring-1 ring-rose-400/30 select-none touch-none"
            >
              <Eye className="h-4 w-4 text-rose-400" />
              <span>
                {peekingInDiscuss
                  ? `Mật từ của bạn: ${view.myWord}`
                  : 'Nhấn giữ nếu quên mật từ của bạn'}
              </span>
            </button>
          )}

          {/* Speaking Order */}
          <div className="rounded-2xl bg-slate-900/75 p-3 ring-1 ring-white/10 space-y-2">
            <p className="text-xs font-bold uppercase tracking-wider text-slate-400">
              Thứ tự mô tả vòng {view.round}
            </p>
            <div className="flex items-center gap-2 overflow-x-auto pb-1">
              {view.playerOrder.map((id, idx) => {
                const p = playerMap.get(id);
                if (!p) return null;
                const alive = view.aliveIds.includes(id);
                const elimRole = view.eliminatedRoles[id];
                return (
                  <div
                    key={id}
                    className={`flex shrink-0 flex-col items-center gap-1 rounded-2xl px-2.5 py-2 ring-1 ${
                      alive
                        ? 'bg-slate-950/70 ring-white/10'
                        : 'bg-slate-950/30 opacity-45 ring-rose-500/20'
                    }`}
                  >
                    <span className="text-[10px] font-black text-slate-400">#{idx + 1}</span>
                    <AvatarBadge avatarId={p.avatarId} size="sm" connected={p.connected} />
                    <span className="max-w-16 truncate text-[11px] font-bold text-white">
                      {p.name}
                    </span>
                    {!alive && (
                      <span className="text-[10px] font-bold text-rose-300">
                        {elimRole === 'spy' ? '🕵️ Loại' : '🛡️ Loại'}
                      </span>
                    )}
                  </div>
                );
              })}
            </div>
          </div>

          {/* Written Clues (great for remote play!) */}
          <div className="rounded-2xl bg-slate-900/75 p-3 ring-1 ring-white/10 space-y-2.5">
            <p className="text-xs font-bold uppercase tracking-wider text-slate-400">
              Gợi ý đã ghi ({roundClues.length})
            </p>
            {roundClues.length === 0 ? (
              <p className="text-xs text-slate-400">
                Nói trực tiếp với nhau hoặc gửi 1 câu mô tả ngắn bên dưới!
              </p>
            ) : (
              <div className="max-h-36 space-y-1.5 overflow-y-auto overscroll-contain">
                {roundClues.map((c, idx) => {
                  const p = playerMap.get(c.playerId);
                  return (
                    <div
                      key={idx}
                      className="flex items-center gap-2 rounded-xl bg-slate-950/75 px-3 py-2 text-xs"
                    >
                      <AvatarBadge avatarId={p?.avatarId ?? 'fox'} size="xs" />
                      <span className="font-bold text-cyan-300">{p?.name ?? 'Ẩn danh'}:</span>
                      <span className="text-slate-100">{c.text}</span>
                    </div>
                  );
                })}
              </div>
            )}

            {amAlive && !mySubmittedClue && (
              <form onSubmit={handleSubmitClue} className="flex gap-2">
                <input
                  type="text"
                  value={clueText}
                  onChange={(e) => setClueText(e.target.value)}
                  maxLength={80}
                  placeholder="Gửi 1 câu mô tả ngắn (tùy chọn)..."
                  className="h-10 min-w-0 flex-1 rounded-xl bg-slate-950 px-3 text-sm text-white ring-1 ring-white/15 focus:outline-none focus:ring-2 focus:ring-rose-400"
                />
                <button
                  type="submit"
                  disabled={!clueText.trim()}
                  aria-label="Gửi gợi ý"
                  className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-rose-500 text-white disabled:opacity-40"
                >
                  <Send className="h-4 w-4" />
                </button>
              </form>
            )}
          </div>

          {amAlive && (
            <button
              type="button"
              disabled={amReadyVote}
              onClick={() => {
                playSound('tap');
                vibrate(15);
                sendAction({ type: 'ready_vote' });
              }}
              className={`flex h-12 w-full items-center justify-center gap-2 rounded-2xl text-sm font-black transition active:scale-[0.98] ${
                amReadyVote
                  ? 'bg-amber-500/20 text-amber-300 ring-1 ring-amber-400/50'
                  : 'bg-gradient-to-r from-rose-500 to-orange-500 text-white shadow-lg'
              }`}
            >
              <Vote className="h-4 w-4" />
              <span>
                {amReadyVote
                  ? `Đã chốt bỏ phiếu (${view.readyVoteIds.length}/${majorityNeeded})`
                  : `Vào bỏ phiếu ngay (${view.readyVoteIds.length}/${majorityNeeded})`}
              </span>
            </button>
          )}

          {isHost && (
            <button
              type="button"
              onClick={() => sendAction({ type: 'skip_phase' })}
              className="flex h-9 w-full items-center justify-center gap-1.5 rounded-xl bg-white/10 text-xs font-bold text-slate-300"
            >
              <FastForward className="h-3.5 w-3.5" />
              <span>Chủ phòng: Chuyển sang bỏ phiếu ngay</span>
            </button>
          )}
        </div>
      )}

      {/* PHASE 3: VOTE */}
      {view.phase === 'vote' && (
        <div className="space-y-3">
          <div className="rounded-2xl bg-rose-500/15 p-3.5 text-center ring-1 ring-rose-400/35">
            <p className="text-base font-black text-white">🗳️ Ai là Gián Điệp?</p>
            <p className="mt-0.5 text-xs text-rose-200">
              {amAlive
                ? view.myVote
                  ? `Bạn đã bỏ phiếu! Đang chờ người khác (${view.votedPlayerIds.length}/${view.aliveIds.length})`
                  : 'Chạm vào người bạn nghi ngờ nhất để bỏ phiếu loại!'
                : 'Bạn đang theo dõi kết quả bỏ phiếu...'}
            </p>
          </div>

          <PlayerVoteGrid
            disabled={!amAlive}
            selectedId={view.myVote}
            onSelect={(targetId) => {
              playSound('tap');
              vibrate(18);
              sendAction({ type: 'cast_vote', targetId });
            }}
            candidates={view.aliveIds.map((id) => {
              const p = playerMap.get(id);
              const isMe = id === myPlayerId;
              const voted = view.votedPlayerIds.includes(id);
              return {
                id,
                name: p?.name ?? 'Người chơi',
                avatarId: p?.avatarId ?? 'fox',
                connected: p?.connected,
                disabled: isMe,
                badge: isMe ? 'Chính bạn' : voted ? 'Đã bỏ phiếu ✓' : 'Đang suy nghĩ...',
              };
            })}
          />
        </div>
      )}

      {/* PHASE 4: ROUND RESULT */}
      {view.phase === 'round_result' && view.lastElimination && (
        <div className="rounded-3xl bg-slate-900/90 p-5 text-center ring-1 ring-white/15 space-y-4">
          {view.lastElimination.isTie || !view.lastElimination.eliminatedId ? (
            <>
              <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-2xl bg-amber-500/20 text-3xl">
                ⚖️
              </div>
              <h2 className="text-xl font-black text-white">Phiếu bầu hòa!</h2>
              <p className="text-sm text-slate-300">
                Không ai bị loại ở vòng này. Chuẩn bị thảo luận vòng tiếp theo!
              </p>
            </>
          ) : (
            (() => {
              const elimPlayer = playerMap.get(view.lastElimination.eliminatedId);
              const wasSpy = view.lastElimination.eliminatedRole === 'spy';
              return (
                <>
                  <div className="flex flex-col items-center gap-2">
                    <AvatarBadge avatarId={elimPlayer?.avatarId ?? 'fox'} size="xl" />
                    <h2 className="text-xl font-black text-white">
                      {elimPlayer?.name ?? 'Người chơi'} bị loại!
                    </h2>
                    <span
                      className={`inline-flex items-center gap-1.5 rounded-full px-3.5 py-1 text-sm font-black ${
                        wasSpy
                          ? 'bg-rose-500/25 text-rose-300 ring-1 ring-rose-400'
                          : 'bg-sky-500/20 text-sky-300 ring-1 ring-sky-400'
                      }`}
                    >
                      {wasSpy ? <ShieldAlert className="h-4 w-4" /> : <Skull className="h-4 w-4" />}
                      {wasSpy ? 'Chính xác! Đây là GIÁN ĐIỆP!' : 'Ôi không! Đây là DÂN THƯỜNG!'}
                    </span>
                  </div>
                </>
              );
            })()
          )}

          {isHost && (
            <button
              type="button"
              onClick={() => sendAction({ type: 'skip_phase' })}
              className="flex h-11 w-full items-center justify-center gap-1.5 rounded-2xl bg-white/10 text-xs font-bold text-white"
            >
              <FastForward className="h-4 w-4" />
              <span>Sang vòng tiếp theo ngay</span>
            </button>
          )}
        </div>
      )}

      {/* PHASE 5: SPY LAST CHANCE GUESS */}
      {view.phase === 'spy_guess' && (
        <div className="rounded-3xl bg-gradient-to-br from-rose-600/30 to-slate-900 p-5 ring-1 ring-rose-400/40 space-y-4">
          <div className="text-center space-y-1.5">
            <span className="text-3xl">🕵️</span>
            <h2 className="text-xl font-black text-white">Cơ Hội Lật Kèo!</h2>
            <p className="text-sm text-rose-100">
              {view.amLastCaughtSpy
                ? 'Bạn là Gián Điệp cuối cùng bị phát hiện! Đoán đúng từ khóa của Dân Thường để lật ngược tình thế!'
                : `${playerMap.get(view.lastCaughtSpyId ?? '')?.name ?? 'Gián Điệp'} đang cố đoán từ khóa của Dân Thường...`}
            </p>
          </div>

          {view.amLastCaughtSpy && (
            <form onSubmit={handleSpyGuess} className="space-y-2.5">
              <input
                type="text"
                value={guessText}
                onChange={(e) => setGuessText(e.target.value)}
                maxLength={50}
                placeholder="Nhập từ khóa của Dân Thường..."
                className="h-12 w-full rounded-2xl bg-slate-950 px-4 text-center text-base font-bold text-white ring-1 ring-rose-400/50 focus:outline-none focus:ring-2 focus:ring-rose-400"
              />
              <button
                type="submit"
                disabled={!guessText.trim()}
                className="flex h-12 w-full items-center justify-center gap-2 rounded-2xl bg-rose-500 text-base font-black text-white shadow-lg active:scale-95 disabled:opacity-45"
              >
                Chốt đáp án lật kèo!
              </button>
            </form>
          )}
        </div>
      )}
    </div>
  );
}

const spyUndercoverClient: ClientGameModule<SpyPlayerView, SpyAction> = {
  manifest: spyUndercoverManifest,
  GameBoard: SpyUndercoverBoard,
};

export default spyUndercoverClient;
