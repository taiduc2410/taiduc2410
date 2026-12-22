import type { ComponentType } from 'react';
import type {
  GameManifest,
  GameResultSummary,
  GameStreamPayload,
  RoomPlayer,
} from '@partybox/shared';

export type GameSoundEffect =
  | 'tap'
  | 'join'
  | 'start'
  | 'tick'
  | 'correct'
  | 'wrong'
  | 'reveal'
  | 'win'
  | 'react';

export interface GamePlayer {
  id: string;
  name: string;
  avatarId: string;
  connected: boolean;
}

export interface ServerGameContext {
  roomCode: string;
  now: () => number;
  random: () => number;
  /** Schedule or clear the server-authoritative phase timer */
  setPhaseTimeout: (ms: number | null) => void;
  /** Push personalized getViewForPlayer() projections to all players in the room */
  broadcastViews: () => void;
  /** Emit a lightweight high-frequency stream packet (e.g. live drawing delta) without full view resend */
  broadcastStream: (payload: unknown, options?: { excludePlayerId?: string }) => void;
  /** Post a system message into the room chat */
  sendSystemMessage: (text: string) => void;
  /** Trigger game completion & party scoreboard update */
  finishGame: () => void;
}

export interface ServerGameStanding {
  playerId: string;
  roundPoints: number;
  badge?: string;
}

export type ServerGameResult = Omit<GameResultSummary, 'standings'> & {
  standings: ServerGameStanding[];
};

export interface ServerGameModule<
  TState = unknown,
  TView = unknown,
  TAction = unknown,
  TConfig extends Record<string, unknown> = Record<string, unknown>,
> {
  manifest: GameManifest;
  validateConfig: (raw: Record<string, unknown>) => TConfig;
  validateAction: (
    raw: unknown,
  ) => { ok: true; data: TAction } | { ok: false; error: string };
  init: (players: GamePlayer[], config: TConfig, ctx: ServerGameContext) => TState;
  onAction: (
    state: TState,
    playerId: string,
    action: TAction,
    ctx: ServerGameContext,
  ) => { ok: true } | { ok: false; error: string };
  /** Optional fire-and-forget low-latency stream handler (e.g. live drawing deltas) */
  onStream?: (
    state: TState,
    playerId: string,
    data: unknown,
    ctx: ServerGameContext,
  ) => void;
  onPhaseTimeout: (state: TState, ctx: ServerGameContext) => void;
  onPlayerConnectionChange?: (
    state: TState,
    playerId: string,
    connected: boolean,
    ctx: ServerGameContext,
  ) => void;
  onPlayerRemoved?: (
    state: TState,
    playerId: string,
    ctx: ServerGameContext,
  ) => void;
  getPhase: (state: TState) => string;
  getPhaseEndsAt: (state: TState) => number | null;
  /**
   * State Projection (anti-cheat): returns only what `playerId` is allowed to see.
   * When `playerId` is null or not an active player, returns a safe spectator view.
   */
  getViewForPlayer: (state: TState, playerId: string | null) => TView;
  isGameOver: (state: TState) => boolean;
  getResults: (state: TState, players: GamePlayer[]) => ServerGameResult;
}

export interface ClientGameProps<TView = unknown, TAction = unknown> {
  view: TView;
  myPlayerId: string;
  isHost: boolean;
  isSpectator: boolean;
  players: RoomPlayer[];
  phaseEndsAt: number | null;
  serverTimeOffset: number;
  sendAction: (action: TAction) => Promise<{ ok: boolean; error?: string }>;
  /** Fire-and-forget low-latency stream sender (no ACK roundtrip wait) */
  sendStream: (data: unknown) => void;
  /** Subscribe to incoming server stream packets directly without triggering parent React re-renders */
  subscribeStream: (listener: (event: GameStreamPayload) => void) => () => void;
  playSound: (sound: GameSoundEffect) => void;
  vibrate: (pattern?: number | number[]) => void;
}

export interface ClientGameModule<TView = unknown, TAction = unknown> {
  manifest: GameManifest;
  GameBoard: ComponentType<ClientGameProps<TView, TAction>>;
}

/** Utility for deterministic/testable Fisher-Yates shuffle */
export function shuffleArray<T>(items: readonly T[], random: () => number = Math.random): T[] {
  const copy = [...items];
  for (let i = copy.length - 1; i > 0; i--) {
    const j = Math.floor(random() * (i + 1));
    const tmp = copy[i]!;
    copy[i] = copy[j]!;
    copy[j] = tmp;
  }
  return copy;
}

export function pickRandom<T>(items: readonly T[], random: () => number = Math.random): T {
  const index = Math.floor(random() * items.length);
  return items[index]!;
}
