import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { ClientGameModule, ClientGameProps } from '@partybox/game-sdk';
import {
  AvatarBadge,
  CountdownBar,
  TouchDrawingCanvas,
  type TouchDrawingCanvasHandle,
} from '@partybox/game-ui';
import { CheckCircle2, Palette, Send, Sparkles } from 'lucide-react';
import { drawGuessManifest } from './manifest.js';
import type { DrawAction, DrawPlayerView, DrawStreamEvent } from './server.js';

function DrawGuessBoard({
  view,
  myPlayerId,
  isSpectator,
  players,
  phaseEndsAt,
  serverTimeOffset,
  sendAction,
  sendStream,
  subscribeStream,
  playSound,
  vibrate,
}: ClientGameProps<DrawPlayerView, DrawAction>) {
  const [guessInput, setGuessInput] = useState('');
  const feedEndRef = useRef<HTMLDivElement | null>(null);
  const canvasHandleRef = useRef<TouchDrawingCanvasHandle | null>(null);
  const prevGuessedRef = useRef<boolean>(false);
  const currentTurnKeyRef = useRef<string>(view.turnKey);

  currentTurnKeyRef.current = view.turnKey;

  const playerMap = useMemo(() => new Map(players.map((p) => [p.id, p])), [players]);
  const drawer = playerMap.get(view.currentDrawerId);

  // Subscribe directly to 30fps live drawing stream — bypasses React re-renders completely!
  useEffect(() => {
    return subscribeStream((event) => {
      if (event.gameId !== drawGuessManifest.id) return;
      const data = event.payload as DrawStreamEvent | undefined;
      if (!data || data.turnKey !== currentTurnKeyRef.current) return;
      canvasHandleRef.current?.applyRemoteDelta(data);
    });
  }, [subscribeStream]);

  useEffect(() => {
    feedEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [view.guesses.length]);

  useEffect(() => {
    if (view.amGuessed && !prevGuessedRef.current) {
      playSound('correct');
      vibrate([20, 30, 40]);
    }
    prevGuessedRef.current = view.amGuessed;
  }, [view.amGuessed, playSound, vibrate]);

  const handleStrokeDelta = useCallback(
    (delta: { id: string; color: string; size: number; points: Array<[number, number]> }) => {
      sendStream({ type: 'stroke_delta', ...delta });
    },
    [sendStream],
  );

  const handleUndo = useCallback(() => {
    playSound('tap');
    sendStream({ type: 'undo' });
  }, [playSound, sendStream]);

  const handleClear = useCallback(() => {
    playSound('tap');
    sendStream({ type: 'clear' });
  }, [playSound, sendStream]);

  const handleGuessSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const clean = guessInput.trim();
    if (!clean) return;
    setGuessInput('');
    await sendAction({ type: 'guess', text: clean });
  };

  return (
    <div className="flex flex-col gap-3">
      {/* Turn Status + Word/Hint Banner */}
      <div className="rounded-2xl bg-slate-900/90 p-3 ring-1 ring-white/10 space-y-2">
        <div className="flex items-center justify-between gap-2 text-xs">
          <div className="flex items-center gap-1.5 min-w-0">
            <AvatarBadge avatarId={drawer?.avatarId ?? 'fox'} size="xs" />
            <span className="truncate font-bold text-slate-200">
              {view.amDrawer ? 'Lượt bạn vẽ!' : `${drawer?.name ?? 'Họa sĩ'} đang vẽ`}
            </span>
          </div>
          <span className="shrink-0 rounded-full bg-cyan-500/20 px-2.5 py-0.5 font-extrabold text-cyan-300">
            Lượt {view.turnNumber}/{view.totalTurns}
          </span>
        </div>

        <CountdownBar
          phaseEndsAt={phaseEndsAt}
          serverTimeOffset={serverTimeOffset}
          onUrgentTick={() => playSound('tick')}
          label={
            view.phase === 'choose_word'
              ? 'Đang chọn từ khóa'
              : view.phase === 'drawing'
                ? 'Vẽ & đoán nhanh!'
                : 'Công bố đáp án'
          }
        />

        {view.phase === 'drawing' && (
          <div className="rounded-xl bg-slate-950/90 px-3 py-2 text-center ring-1 ring-white/10">
            {view.amDrawer && view.secretWord ? (
              <p className="text-base font-black text-cyan-300">
                Từ của bạn: <span className="text-white">{view.secretWord}</span>
              </p>
            ) : (
              <p className="font-mono text-lg font-black tracking-[0.18em] text-amber-300">
                {view.maskedHint || '...'}
              </p>
            )}
          </div>
        )}
      </div>

      {/* PHASE 1: CHOOSE WORD */}
      {view.phase === 'choose_word' && (
        <div className="rounded-3xl bg-slate-900/85 p-5 text-center ring-1 ring-white/15 space-y-4">
          {view.amDrawer && view.wordChoices ? (
            <>
              <div className="space-y-1">
                <Palette className="mx-auto h-8 w-8 text-cyan-400" />
                <h2 className="text-lg font-black text-white">Chọn 1 từ để vẽ!</h2>
                <p className="text-xs text-slate-400">Chạm nhanh trước khi hết giờ</p>
              </div>
              <div className="space-y-2.5">
                {view.wordChoices.map((word, idx) => (
                  <button
                    key={word}
                    type="button"
                    onClick={() => {
                      playSound('tap');
                      vibrate(15);
                      sendAction({ type: 'choose_word', index: idx });
                    }}
                    className="flex h-13 w-full items-center justify-center rounded-2xl bg-gradient-to-r from-cyan-500/25 to-violet-500/25 text-lg font-black text-white ring-1 ring-cyan-400/45 transition active:scale-95 hover:from-cyan-500/40"
                  >
                    {word}
                  </button>
                ))}
              </div>
            </>
          ) : (
            <div className="py-8 space-y-2">
              <div className="mx-auto flex justify-center">
                <AvatarBadge avatarId={drawer?.avatarId ?? 'fox'} size="xl" />
              </div>
              <p className="text-base font-extrabold text-white">
                {drawer?.name ?? 'Họa sĩ'} đang chọn từ khóa...
              </p>
              <p className="text-xs text-slate-400">Chuẩn bị sẵn tay để đoán thật nhanh nhé!</p>
            </div>
          )}
        </div>
      )}

      {/* PHASE 2: DRAWING */}
      {view.phase === 'drawing' && (
        <>
          <TouchDrawingCanvas
            ref={canvasHandleRef}
            strokes={view.strokes}
            strokeSeq={view.strokeSeq}
            turnKey={view.turnKey}
            editable={view.amDrawer}
            onStrokeDelta={handleStrokeDelta}
            onUndo={handleUndo}
            onClear={handleClear}
          />

          {/* Guess Feed */}
          <div className="rounded-2xl bg-slate-900/80 p-3 ring-1 ring-white/10 space-y-2">
            <div className="flex items-center justify-between text-[11px] font-bold text-slate-400">
              <span>Đoán trực tiếp</span>
              <span>
                Đã đoán đúng: <strong className="text-emerald-400">{view.guessedPlayerIds.length}</strong>
              </span>
            </div>

            <div className="flex max-h-28 min-h-14 flex-col gap-1 overflow-y-auto overscroll-contain text-xs">
              {view.guesses.length === 0 ? (
                <p className="text-slate-500">Chưa có ai đoán. Gõ đáp án ngay bên dưới!</p>
              ) : (
                view.guesses.map((g) => {
                  const p = playerMap.get(g.playerId);
                  return (
                    <div
                      key={g.id}
                      className={`rounded-xl px-2.5 py-1.5 ${
                        g.isCorrect
                          ? 'bg-emerald-500/20 font-bold text-emerald-300'
                          : g.isClose
                            ? 'bg-amber-500/20 font-bold text-amber-300'
                            : 'bg-slate-950/60 text-slate-200'
                      }`}
                    >
                      {g.isClose ? (
                        <span>🔥 {g.text}</span>
                      ) : g.isCorrect ? (
                        <span>🎉 {p?.name ?? 'Ai đó'}: {g.text}</span>
                      ) : (
                        <span>
                          <strong className="text-cyan-300">{p?.name ?? 'Ai đó'}:</strong> {g.text}
                        </span>
                      )}
                    </div>
                  );
                })
              )}
              <div ref={feedEndRef} />
            </div>

            {/* Guesser Input */}
            {!view.amDrawer && !isSpectator && (
              view.amGuessed ? (
                <div className="flex items-center justify-center gap-2 rounded-xl bg-emerald-500/20 py-2.5 text-sm font-black text-emerald-300 ring-1 ring-emerald-400/40">
                  <CheckCircle2 className="h-4 w-4" />
                  <span>Bạn đã đoán đúng! Đợi mọi người đoán nốt nhé</span>
                </div>
              ) : (
                <form onSubmit={handleGuessSubmit} className="flex gap-2">
                  <input
                    type="text"
                    value={guessInput}
                    onChange={(e) => setGuessInput(e.target.value)}
                    maxLength={60}
                    placeholder="Nhập đáp án (không cần gõ dấu)..."
                    className="h-11 min-w-0 flex-1 rounded-xl bg-slate-950 px-3.5 text-sm font-semibold text-white ring-1 ring-white/15 focus:outline-none focus:ring-2 focus:ring-cyan-400"
                  />
                  <button
                    type="submit"
                    disabled={!guessInput.trim()}
                    aria-label="Gửi đáp án"
                    className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-cyan-400 text-slate-950 disabled:opacity-40"
                  >
                    <Send className="h-4 w-4" />
                  </button>
                </form>
              )
            )}
          </div>
        </>
      )}

      {/* PHASE 3: TURN REVEAL */}
      {view.phase === 'turn_reveal' && (
        <div className="rounded-3xl bg-slate-900/90 p-5 text-center ring-1 ring-cyan-400/35 space-y-4">
          <Sparkles className="mx-auto h-7 w-7 text-amber-400" />
          <div className="space-y-1">
            <p className="text-xs font-bold uppercase tracking-wider text-slate-400">
              Đáp án chính xác là
            </p>
            <h2 className="text-3xl font-black text-cyan-300">{view.secretWord}</h2>
          </div>

          <div className="space-y-1.5 text-left">
            {Object.entries(view.turnPoints)
              .sort((a, b) => b[1] - a[1])
              .map(([pid, pts]) => {
                const p = playerMap.get(pid);
                const isMe = pid === myPlayerId;
                return (
                  <div
                    key={pid}
                    className={`flex items-center justify-between rounded-xl px-3 py-2 text-sm ${
                      isMe ? 'bg-violet-500/20 ring-1 ring-violet-400/40' : 'bg-slate-950/70'
                    }`}
                  >
                    <div className="flex items-center gap-2">
                      <AvatarBadge avatarId={p?.avatarId ?? 'fox'} size="xs" />
                      <span className="font-bold text-white">{p?.name ?? 'Người chơi'}</span>
                    </div>
                    <span className="font-black text-emerald-400">+{pts}đ</span>
                  </div>
                );
              })}
            {Object.keys(view.turnPoints).length === 0 && (
              <p className="text-center text-xs text-slate-400">
                Chưa có ai đoán đúng lượt này! Chuẩn bị lượt tiếp theo...
              </p>
            )}
          </div>
        </div>
      )}
    </div>
  );
}

const drawGuessClient: ClientGameModule<DrawPlayerView, DrawAction> = {
  manifest: drawGuessManifest,
  GameBoard: DrawGuessBoard,
};

export default drawGuessClient;
