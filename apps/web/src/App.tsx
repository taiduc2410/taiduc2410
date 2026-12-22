import React, { Suspense, useEffect, useMemo } from 'react';
import { ArrowLeft, Eye, Volume2, VolumeX, WifiOff, X } from 'lucide-react';
import { getClientGame } from './games/registry';
import { sendGameStream, subscribeGameStream, usePartyStore } from './store/usePartyStore';
import { HomeScreen } from './components/HomeScreen';
import { LobbyScreen } from './components/LobbyScreen';
import { ResultsScreen } from './components/ResultsScreen';
import { ChatModal, FloatingReactionsLayer, SocialActionBar } from './components/SocialOverlay';

function extractInitialRoomCode(): string {
  if (typeof window === 'undefined') return '';
  const params = new URLSearchParams(window.location.search);
  const fromQuery = params.get('room');
  if (fromQuery) return fromQuery.trim().toUpperCase().slice(0, 4);
  const match = window.location.pathname.match(/^\/join\/([a-zA-Z0-9]{4})$/i);
  return match ? match[1]!.toUpperCase() : '';
}

export function App() {
  const {
    initSocket,
    room,
    session,
    gameView,
    serverTimeOffset,
    reconnecting,
    errorBanner,
    clearError,
    soundMuted,
    toggleMute,
    returnToLobby,
    sendGameAction,
    playSound,
    vibrate,
  } = usePartyStore();

  const initialRoomCode = useMemo(() => extractInitialRoomCode(), []);

  useEffect(() => {
    initSocket();
  }, [initSocket]);

  // Keep screen awake during active game sessions when supported
  useEffect(() => {
    if (room?.status !== 'playing') return;
    let wakeLock: { release: () => Promise<void> } | null = null;
    const nav = navigator as Navigator & {
      wakeLock?: { request: (type: 'screen') => Promise<{ release: () => Promise<void> }> };
    };
    nav.wakeLock
      ?.request('screen')
      .then((lock) => {
        wakeLock = lock;
      })
      .catch(() => {});

    return () => {
      wakeLock?.release().catch(() => {});
    };
  }, [room?.status]);

  const me = room?.players.find((p) => p.id === session?.playerId);
  const activeGame = room ? getClientGame(room.selectedGameId) : undefined;

  return (
    <div className="min-h-[100dvh] bg-[radial-gradient(ellipse_at_top,_rgba(139,92,246,0.18),_transparent_55%),#0b0d17] text-slate-100">
      {/* Reconnect Banner */}
      {reconnecting && (
        <div className="fixed inset-x-0 top-0 z-50 flex items-center justify-center gap-2 bg-amber-500 px-4 py-2 text-xs font-black text-slate-950">
          <WifiOff className="h-4 w-4 animate-pulse" />
          <span>Đang kết nối lại vào phòng...</span>
        </div>
      )}

      {/* Error Toast Banner */}
      {errorBanner && (
        <div className="fixed inset-x-4 top-3 z-50 mx-auto flex max-w-md items-center justify-between gap-2 rounded-2xl bg-rose-500/95 px-4 py-3 text-sm font-bold text-white shadow-2xl">
          <span>{errorBanner}</span>
          <button
            type="button"
            onClick={clearError}
            aria-label="Đóng thông báo lỗi"
            className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-black/20"
          >
            <X className="h-4 w-4" />
          </button>
        </div>
      )}

      {/* Screen Router */}
      {!room ? (
        <HomeScreen initialRoomCode={initialRoomCode} />
      ) : room.status === 'lobby' ? (
        <LobbyScreen />
      ) : room.status === 'results' ? (
        <ResultsScreen />
      ) : (
        <div className="mx-auto flex min-h-[100dvh] w-full max-w-md flex-col gap-3 px-4 safe-top safe-bottom pb-6">
          {/* Compact In-Game Header */}
          <header className="flex items-center justify-between gap-2 pt-1">
            <div className="flex items-center gap-2 min-w-0">
              <span className="text-xl">{activeGame?.manifest.iconEmoji ?? '🎮'}</span>
              <div className="min-w-0">
                <p className="truncate text-sm font-black text-white">
                  {activeGame?.manifest.name ?? 'Đang chơi'}
                </p>
                <p className="text-[11px] font-semibold text-slate-400">Phòng {room.code}</p>
              </div>
            </div>

            <div className="flex items-center gap-1.5">
              {me?.isSpectator && (
                <span className="inline-flex items-center gap-1 rounded-full bg-cyan-500/20 px-2.5 py-1 text-[11px] font-bold text-cyan-300">
                  <Eye className="h-3.5 w-3.5" /> Đang xem
                </span>
              )}
              <button
                type="button"
                onClick={toggleMute}
                aria-label={soundMuted ? 'Bật âm thanh' : 'Tắt âm thanh'}
                className="flex h-9 w-9 items-center justify-center rounded-xl bg-slate-900/90 text-slate-300 ring-1 ring-white/10"
              >
                {soundMuted ? <VolumeX className="h-4 w-4" /> : <Volume2 className="h-4 w-4" />}
              </button>
              {me?.isHost && (
                <button
                  type="button"
                  onClick={returnToLobby}
                  title="Kết thúc sớm và về sảnh"
                  className="flex h-9 items-center gap-1 rounded-xl bg-white/10 px-2.5 text-xs font-bold text-slate-200 active:scale-95"
                >
                  <ArrowLeft className="h-3.5 w-3.5" />
                  <span>Sảnh</span>
                </button>
              )}
            </div>
          </header>

          {/* Lazy-loaded Game Board Cartridge */}
          <main className="flex-1">
            {activeGame && gameView && session ? (
              <Suspense
                fallback={
                  <div className="flex h-64 items-center justify-center rounded-3xl bg-slate-900/70 text-sm font-bold text-slate-400">
                    Đang tải game...
                  </div>
                }
              >
                <activeGame.Board
                  view={gameView.view}
                  myPlayerId={session.playerId}
                  isHost={Boolean(me?.isHost)}
                  isSpectator={Boolean(me?.isSpectator)}
                  players={room.players}
                  phaseEndsAt={gameView.phaseEndsAt}
                  serverTimeOffset={serverTimeOffset}
                  sendAction={sendGameAction}
                  sendStream={sendGameStream}
                  subscribeStream={subscribeGameStream}
                  playSound={playSound}
                  vibrate={vibrate}
                />
              </Suspense>
            ) : (
              <div className="flex h-64 items-center justify-center rounded-3xl bg-slate-900/70 text-sm font-bold text-slate-400">
                Đang đồng bộ trạng thái ván chơi...
              </div>
            )}
          </main>

          {/* Always-accessible social reaction & chat strip */}
          <SocialActionBar />
        </div>
      )}

      {/* Global Overlays */}
      {room && (
        <>
          <FloatingReactionsLayer />
          <ChatModal />
        </>
      )}
    </div>
  );
}
export default App;
