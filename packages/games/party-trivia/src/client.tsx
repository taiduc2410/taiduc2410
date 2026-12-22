import React, { useEffect, useRef } from 'react';
import type { ClientGameModule, ClientGameProps } from '@partybox/game-sdk';
import { AvatarBadge, CountdownBar } from '@partybox/game-ui';
import { CheckCircle2, FastForward, Flame, XCircle } from 'lucide-react';
import { partyTriviaManifest } from './manifest.js';
import type { TriviaAction, TriviaPlayerView } from './server.js';

const OPTION_STYLES = [
  { letter: 'A', bg: 'from-rose-500 to-pink-600', ring: 'ring-rose-400' },
  { letter: 'B', bg: 'from-sky-500 to-blue-600', ring: 'ring-sky-400' },
  { letter: 'C', bg: 'from-amber-500 to-orange-500', ring: 'ring-amber-400' },
  { letter: 'D', bg: 'from-emerald-500 to-teal-600', ring: 'ring-emerald-400' },
] as const;

const CATEGORY_LABELS: Record<string, string> = {
  vietnam: '🇻🇳 Việt Nam',
  science: '🔬 Khoa học',
  pop: '🎬 Giải trí',
  riddle: '🧠 Đố mẹo',
};

function PartyTriviaBoard({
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
}: ClientGameProps<TriviaPlayerView, TriviaAction>) {
  const lastPhaseRef = useRef(view.phase);

  useEffect(() => {
    if (lastPhaseRef.current === 'question' && view.phase === 'reveal') {
      if (view.myAnswerIndex !== null && view.myAnswerIndex === view.correctIndex) {
        playSound('correct');
        vibrate([20, 30, 40]);
      } else if (view.myAnswerIndex !== null) {
        playSound('wrong');
        vibrate(50);
      } else {
        playSound('reveal');
      }
    }
    lastPhaseRef.current = view.phase;
  }, [view.phase, view.myAnswerIndex, view.correctIndex, playSound, vibrate]);

  const sortedLeaders = [...players]
    .filter((p) => p.id in view.scores)
    .sort((a, b) => (view.scores[b.id] ?? 0) - (view.scores[a.id] ?? 0))
    .slice(0, 5);

  const isReveal = view.phase === 'reveal';
  const totalVotes = view.optionCounts
    ? view.optionCounts.reduce((acc, n) => acc + n, 0)
    : 0;

  return (
    <div className="flex flex-col gap-3.5">
      {/* Top Bar */}
      <div className="rounded-2xl bg-slate-900/90 p-3 ring-1 ring-white/10 space-y-2">
        <div className="flex items-center justify-between text-xs font-bold">
          <div className="flex items-center gap-1.5">
            <span className="rounded-full bg-amber-500/20 px-2.5 py-0.5 text-amber-300">
              Câu {view.questionNumber}/{view.totalQuestions}
            </span>
            <span className="rounded-full bg-white/10 px-2 py-0.5 text-slate-300">
              {CATEGORY_LABELS[view.category] ?? '⚡ Tổng hợp'}
            </span>
          </div>

          {view.myStreak >= 2 ? (
            <span className="inline-flex items-center gap-1 rounded-full bg-orange-500/25 px-2.5 py-0.5 text-orange-300">
              <Flame className="h-3.5 w-3.5" /> Chuỗi {view.myStreak}
            </span>
          ) : (
            <span className="text-slate-400">
              Đã trả lời: <strong className="text-white">{view.answeredCount}</strong>/{view.totalPlayers}
            </span>
          )}
        </div>

        <CountdownBar
          phaseEndsAt={phaseEndsAt}
          serverTimeOffset={serverTimeOffset}
          onUrgentTick={() => playSound('tick')}
          label={isReveal ? 'Chuyển sang câu tiếp theo' : 'Chọn đáp án nhanh nhất!'}
        />
      </div>

      {/* Question Card */}
      <section className="rounded-3xl bg-gradient-to-br from-slate-800/95 to-slate-950 p-5 text-center ring-1 ring-white/15 shadow-xl">
        <h2 className="text-lg font-black leading-snug text-white">{view.questionText}</h2>
      </section>

      {/* 4 Big Mobile Answer Buttons */}
      <div className="grid grid-cols-1 gap-2.5">
        {view.options.map((opt, idx) => {
          const style = OPTION_STYLES[idx]!;
          const isMyPick = view.myAnswerIndex === idx;
          const isCorrect = isReveal && view.correctIndex === idx;
          const isWrongPick = isReveal && isMyPick && view.correctIndex !== idx;
          const count = view.optionCounts ? (view.optionCounts[idx] ?? 0) : 0;
          const pct = totalVotes > 0 ? Math.round((count / totalVotes) * 100) : 0;

          let containerClass = `bg-gradient-to-r ${style.bg} text-white shadow-lg`;
          if (view.phase === 'question' && view.myAnswerIndex !== null) {
            containerClass = isMyPick
              ? `bg-gradient-to-r ${style.bg} text-white ring-3 ring-white scale-[1.01]`
              : 'bg-slate-900/70 text-slate-400 ring-1 ring-white/10 opacity-55';
          } else if (isReveal) {
            if (isCorrect) {
              containerClass =
                'bg-emerald-500/25 text-white ring-2 ring-emerald-400 shadow-lg shadow-emerald-500/20';
            } else if (isWrongPick) {
              containerClass = 'bg-rose-500/25 text-rose-100 ring-2 ring-rose-400';
            } else {
              containerClass = 'bg-slate-900/60 text-slate-400 ring-1 ring-white/5 opacity-60';
            }
          }

          return (
            <button
              key={idx}
              type="button"
              disabled={isReveal || view.myAnswerIndex !== null || isSpectator}
              onClick={() => {
                playSound('tap');
                vibrate(15);
                sendAction({ type: 'answer', optionIndex: idx });
              }}
              className={`relative flex min-h-15 items-center gap-3 overflow-hidden rounded-2xl px-4 py-3 text-left transition active:scale-[0.98] ${containerClass}`}
            >
              {/* Reveal distribution bar */}
              {isReveal && pct > 0 && (
                <div
                  className={`pointer-events-none absolute inset-y-0 left-0 ${
                    isCorrect ? 'bg-emerald-400/20' : 'bg-white/10'
                  }`}
                  style={{ width: `${pct}%` }}
                />
              )}

              <span className="relative flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-black/25 text-sm font-black">
                {style.letter}
              </span>
              <span className="relative min-w-0 flex-1 text-sm font-extrabold leading-tight">
                {opt}
              </span>

              {isReveal && (
                <div className="relative flex items-center gap-1.5 shrink-0">
                  <span className="text-xs font-black tabular-nums">{count}</span>
                  {isCorrect && <CheckCircle2 className="h-5 w-5 text-emerald-300" />}
                  {isWrongPick && <XCircle className="h-5 w-5 text-rose-300" />}
                </div>
              )}
            </button>
          );
        })}
      </div>

      {/* Reveal Feedback & Live Mini-Leaderboard */}
      {isReveal && (
        <div className="space-y-3">
          {view.myPointsEarned > 0 ? (
            <div className="rounded-2xl bg-emerald-500/20 p-3 text-center ring-1 ring-emerald-400/45">
              <p className="text-base font-black text-emerald-300">
                🎉 Chính xác! +{view.myPointsEarned} điểm
              </p>
            </div>
          ) : !isSpectator ? (
            <div className="rounded-2xl bg-rose-500/15 p-3 text-center ring-1 ring-rose-400/35">
              <p className="text-sm font-extrabold text-rose-200">
                {view.myAnswerIndex === null ? '⏰ Hết giờ rồi!' : '😅 Tiếc quá, sai mất rồi!'}
              </p>
            </div>
          ) : null}

          {view.explanation && (
            <div className="rounded-2xl bg-slate-900/85 p-3.5 text-xs leading-relaxed text-slate-200 ring-1 ring-white/10">
              <strong className="text-cyan-300">💡 Giải thích: </strong>
              {view.explanation}
            </div>
          )}

          {sortedLeaders.length > 0 && (
            <div className="rounded-2xl bg-slate-900/75 p-3 ring-1 ring-white/10 space-y-1.5">
              <p className="text-[11px] font-bold uppercase tracking-wider text-slate-400">
                Top dẫn đầu hiện tại
              </p>
              {sortedLeaders.map((p, idx) => (
                <div
                  key={p.id}
                  className={`flex items-center justify-between rounded-xl px-2.5 py-1.5 text-xs ${
                    p.id === myPlayerId ? 'bg-violet-500/20' : 'bg-slate-950/60'
                  }`}
                >
                  <div className="flex items-center gap-2">
                    <span className="w-4 font-black text-slate-400">#{idx + 1}</span>
                    <AvatarBadge avatarId={p.avatarId} size="xs" />
                    <span className="font-bold text-white">{p.name}</span>
                  </div>
                  <span className="font-black tabular-nums text-amber-300">
                    {view.scores[p.id] ?? 0}đ
                  </span>
                </div>
              ))}
            </div>
          )}

          {isHost && (
            <button
              type="button"
              onClick={() => sendAction({ type: 'next_question' })}
              className="flex h-11 w-full items-center justify-center gap-1.5 rounded-2xl bg-white/10 text-xs font-extrabold text-white active:scale-95"
            >
              <FastForward className="h-4 w-4" />
              <span>Chủ phòng: Qua câu tiếp theo ngay</span>
            </button>
          )}
        </div>
      )}
    </div>
  );
}

const partyTriviaClient: ClientGameModule<TriviaPlayerView, TriviaAction> = {
  manifest: partyTriviaManifest,
  GameBoard: PartyTriviaBoard,
};

export default partyTriviaClient;
