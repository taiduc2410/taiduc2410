import { z } from 'zod';
import { normalizeVietnamese } from '@partybox/shared';
import {
  shuffleArray,
  type GamePlayer,
  type ServerGameContext,
  type ServerGameModule,
} from '@partybox/game-sdk';
import { DRAW_WORDS, type DrawCategory } from '@partybox/content-vn';
import { drawGuessManifest } from './manifest.js';

export interface DrawStroke {
  id: string;
  color: string;
  size: number;
  /** Normalized coordinates [0..1] for aspect-ratio independent rendering across phones */
  points: Array<[number, number]>;
}

export interface DrawConfig extends Record<string, unknown> {
  category: DrawCategory;
  rounds: number;
  drawSeconds: number;
}

const drawConfigSchema = z.object({
  category: z.enum(['all', 'animals', 'food', 'objects', 'actions']).default('all'),
  rounds: z.number().int().min(1).max(3).default(2),
  drawSeconds: z.number().int().min(45).max(120).default(75),
});

const pointSchema = z.tuple([z.number().min(0).max(1), z.number().min(0).max(1)]);

export const drawActionSchema = z.discriminatedUnion('type', [
  z.object({ type: z.literal('choose_word'), index: z.number().int().min(0).max(2) }),
  z.object({
    type: z.literal('add_stroke'),
    stroke: z.object({
      id: z.string().min(1).max(40),
      color: z.string().min(3).max(20),
      size: z.number().min(1).max(40),
      points: z.array(pointSchema).min(1).max(800),
    }),
  }),
  z.object({ type: z.literal('undo_stroke') }),
  z.object({ type: z.literal('clear_canvas') }),
  z.object({ type: z.literal('guess'), text: z.string().trim().min(1).max(60) }),
]);

export const drawStreamInputSchema = z.discriminatedUnion('type', [
  z.object({
    type: z.literal('stroke_delta'),
    id: z.string().min(1).max(40),
    color: z.string().min(3).max(20),
    size: z.number().min(1).max(40),
    points: z.array(pointSchema).min(1).max(200),
  }),
  z.object({ type: z.literal('undo') }),
  z.object({ type: z.literal('clear') }),
]);

export type DrawAction = z.infer<typeof drawActionSchema>;
export type DrawStreamInput = z.infer<typeof drawStreamInputSchema>;
export type DrawStreamEvent = DrawStreamInput & { seq: number; turnKey: string };
export type DrawPhase = 'choose_word' | 'drawing' | 'turn_reveal' | 'finished';

export interface GuessEntry {
  id: string;
  playerId: string;
  text: string;
  isCorrect: boolean;
  isClose?: boolean;
  /** If privateTo is set, only that player sees this message (e.g. "Rất gần rồi!") */
  privateTo?: string;
}

export interface DrawState {
  config: DrawConfig;
  phase: DrawPhase;
  phaseEndsAt: number | null;
  turnQueue: string[];
  turnIndex: number;
  currentDrawerId: string;
  wordDeck: string[];
  wordChoices: string[];
  secretWord: string;
  revealedCharIndices: number[];
  strokes: DrawStroke[];
  strokeSeq: number;
  guesses: GuessEntry[];
  guessedPlayerIds: string[];
  turnPoints: Record<string, number>;
  scores: Record<string, number>;
  playerIds: string[];
  connectedIds: Set<string>;
}

export interface DrawPlayerView {
  phase: DrawPhase;
  turnNumber: number;
  totalTurns: number;
  turnKey: string;
  currentDrawerId: string;
  amDrawer: boolean;
  wordChoices: string[] | null;
  secretWord: string | null;
  maskedHint: string;
  strokes: DrawStroke[];
  strokeSeq: number;
  guesses: Array<Omit<GuessEntry, 'privateTo'>>;
  guessedPlayerIds: string[];
  amGuessed: boolean;
  scores: Record<string, number>;
  turnPoints: Record<string, number>;
}

const CHOOSE_WORD_MS = 12_000;
const TURN_REVEAL_MS = 5_000;
const MAX_STROKES = 400;
const MAX_POINTS_PER_STROKE = 1500;

function getTurnKey(state: DrawState): string {
  return `${state.turnIndex}-${state.currentDrawerId}`;
}

function levenshtein(a: string, b: string): number {
  const m = a.length;
  const n = b.length;
  const dp: number[] = Array.from({ length: n + 1 }, (_, j) => j);
  for (let i = 1; i <= m; i++) {
    let prev = dp[0]!;
    dp[0] = i;
    for (let j = 1; j <= n; j++) {
      const temp = dp[j]!;
      const cost = a[i - 1] === b[j - 1] ? 0 : 1;
      dp[j] = Math.min(dp[j]! + 1, dp[j - 1]! + 1, prev + cost);
      prev = temp;
    }
  }
  return dp[n]!;
}

function buildMaskedHint(word: string, revealedIndices: number[]): string {
  const revealed = new Set(revealedIndices);
  return Array.from(word)
    .map((ch, idx) => {
      if (ch === ' ') return '  ';
      return revealed.has(idx) ? ch : '_';
    })
    .join(' ');
}

function drawThreeChoices(state: DrawState, ctx: ServerGameContext): string[] {
  if (state.wordDeck.length < 3) {
    const pool =
      state.config.category === 'all'
        ? DRAW_WORDS
        : DRAW_WORDS.filter((w) => w.category === state.config.category);
    state.wordDeck = shuffleArray(
      (pool.length >= 3 ? pool : DRAW_WORDS).map((w) => w.word),
      ctx.random,
    );
  }
  return state.wordDeck.splice(0, 3);
}

function startTurn(state: DrawState, ctx: ServerGameContext): void {
  while (
    state.turnIndex < state.turnQueue.length &&
    !state.playerIds.includes(state.turnQueue[state.turnIndex]!)
  ) {
    state.turnIndex += 1;
  }

  if (state.turnIndex >= state.turnQueue.length || state.playerIds.length < 2) {
    state.phase = 'finished';
    state.phaseEndsAt = null;
    ctx.setPhaseTimeout(null);
    ctx.broadcastViews();
    ctx.finishGame();
    return;
  }

  state.currentDrawerId = state.turnQueue[state.turnIndex]!;
  state.wordChoices = drawThreeChoices(state, ctx);
  state.secretWord = '';
  state.revealedCharIndices = [];
  state.strokes = [];
  state.strokeSeq = 0;
  state.guesses = [];
  state.guessedPlayerIds = [];
  state.turnPoints = {};
  state.phase = 'choose_word';
  state.phaseEndsAt = ctx.now() + CHOOSE_WORD_MS;
  ctx.setPhaseTimeout(CHOOSE_WORD_MS);
  ctx.broadcastViews();
}

function beginDrawing(state: DrawState, word: string, ctx: ServerGameContext): void {
  state.secretWord = word;
  state.wordChoices = [];
  state.strokes = [];
  state.strokeSeq = 0;
  state.phase = 'drawing';
  const durationMs = state.config.drawSeconds * 1000;
  state.phaseEndsAt = ctx.now() + durationMs;
  ctx.setPhaseTimeout(durationMs);
  ctx.broadcastViews();
}

function finishTurn(state: DrawState, ctx: ServerGameContext): void {
  state.phase = 'turn_reveal';
  state.phaseEndsAt = ctx.now() + TURN_REVEAL_MS;
  ctx.setPhaseTimeout(TURN_REVEAL_MS);
  ctx.broadcastViews();
}

function maybeRevealHintLetters(state: DrawState, now: number): number[] {
  if (state.phase !== 'drawing' || !state.phaseEndsAt || !state.secretWord) {
    return state.revealedCharIndices;
  }
  const totalMs = state.config.drawSeconds * 1000;
  const remaining = Math.max(0, state.phaseEndsAt - now);
  const progress = 1 - remaining / totalMs;
  const letterPositions = Array.from(state.secretWord)
    .map((ch, idx) => (ch !== ' ' ? idx : -1))
    .filter((idx) => idx >= 0);

  let targetReveal = 0;
  if (progress > 0.72 && letterPositions.length >= 4) targetReveal = 2;
  else if (progress > 0.45 && letterPositions.length >= 3) targetReveal = 1;

  while (state.revealedCharIndices.length < targetReveal && letterPositions.length > 0) {
    const candidate =
      letterPositions[
        Math.floor((letterPositions.length * (state.revealedCharIndices.length + 1)) / 3)
      ];
    if (candidate !== undefined && !state.revealedCharIndices.includes(candidate)) {
      state.revealedCharIndices.push(candidate);
    } else {
      break;
    }
  }
  return state.revealedCharIndices;
}

function applyStrokeDelta(
  state: DrawState,
  delta: DrawStreamInput,
): boolean {
  if (delta.type === 'stroke_delta') {
    const lastStroke = state.strokes[state.strokes.length - 1];
    if (lastStroke && lastStroke.id === delta.id) {
      const remainingCap = MAX_POINTS_PER_STROKE - lastStroke.points.length;
      if (remainingCap <= 0) return false;
      const toAppend =
        delta.points.length <= remainingCap
          ? delta.points
          : delta.points.slice(0, remainingCap);
      lastStroke.points.push(...toAppend);
      state.strokeSeq += 1;
      return true;
    }
    const existing = state.strokes.find((s) => s.id === delta.id);
    if (existing) {
      const remainingCap = MAX_POINTS_PER_STROKE - existing.points.length;
      if (remainingCap <= 0) return false;
      existing.points.push(...delta.points.slice(0, remainingCap));
      state.strokeSeq += 1;
      return true;
    }
    if (state.strokes.length >= MAX_STROKES) return false;
    state.strokes.push({
      id: delta.id,
      color: delta.color,
      size: delta.size,
      points: [...delta.points],
    });
    state.strokeSeq += 1;
    return true;
  }

  if (delta.type === 'undo') {
    if (state.strokes.length === 0) return false;
    state.strokes.pop();
    state.strokeSeq += 1;
    return true;
  }

  if (delta.type === 'clear') {
    if (state.strokes.length === 0) return false;
    state.strokes = [];
    state.strokeSeq += 1;
    return true;
  }

  return false;
}

export const drawGuessServer: ServerGameModule<
  DrawState,
  DrawPlayerView,
  DrawAction,
  DrawConfig
> = {
  manifest: drawGuessManifest,

  validateConfig(raw) {
    const parsed = drawConfigSchema.safeParse(raw);
    return parsed.success ? parsed.data : (drawGuessManifest.defaultConfig as DrawConfig);
  },

  validateAction(raw) {
    const parsed = drawActionSchema.safeParse(raw);
    if (!parsed.success) return { ok: false, error: 'Dữ liệu vẽ/đoán không hợp lệ.' };
    return { ok: true, data: parsed.data };
  },

  init(players, config, ctx) {
    const ids = players.map((p) => p.id);
    const turnQueue: string[] = [];
    for (let r = 0; r < config.rounds; r++) {
      turnQueue.push(...shuffleArray(ids, ctx.random));
    }

    const pool =
      config.category === 'all'
        ? DRAW_WORDS
        : DRAW_WORDS.filter((w) => w.category === config.category);

    const scores: Record<string, number> = {};
    for (const id of ids) scores[id] = 0;

    const state: DrawState = {
      config,
      phase: 'choose_word',
      phaseEndsAt: ctx.now() + CHOOSE_WORD_MS,
      turnQueue,
      turnIndex: 0,
      currentDrawerId: turnQueue[0]!,
      wordDeck: shuffleArray(pool.map((w) => w.word), ctx.random),
      wordChoices: [],
      secretWord: '',
      revealedCharIndices: [],
      strokes: [],
      strokeSeq: 0,
      guesses: [],
      guessedPlayerIds: [],
      turnPoints: {},
      scores,
      playerIds: ids,
      connectedIds: new Set(players.filter((p) => p.connected).map((p) => p.id)),
    };

    state.wordChoices = drawThreeChoices(state, ctx);
    ctx.setPhaseTimeout(CHOOSE_WORD_MS);
    return state;
  },

  onStream(state, playerId, rawData, ctx) {
    if (state.phase !== 'drawing' || playerId !== state.currentDrawerId) return;
    const parsed = drawStreamInputSchema.safeParse(rawData);
    if (!parsed.success) return;

    const applied = applyStrokeDelta(state, parsed.data);
    if (!applied) return;

    const event: DrawStreamEvent = {
      ...parsed.data,
      seq: state.strokeSeq,
      turnKey: getTurnKey(state),
    };
    // Relay ONLY the tiny delta to other players — drawer already rendered locally at 0ms!
    ctx.broadcastStream(event, { excludePlayerId: playerId });
  },

  onAction(state, playerId, action, ctx) {
    if (state.phase === 'finished') {
      return { ok: false, error: 'Ván chơi đã kết thúc.' };
    }

    if (action.type === 'choose_word') {
      if (state.phase !== 'choose_word') return { ok: false, error: 'Không phải lúc chọn từ.' };
      if (playerId !== state.currentDrawerId) {
        return { ok: false, error: 'Chỉ người vẽ mới được chọn từ.' };
      }
      const word = state.wordChoices[action.index];
      if (!word) return { ok: false, error: 'Lựa chọn không hợp lệ.' };
      beginDrawing(state, word, ctx);
      return { ok: true };
    }

    if (
      action.type === 'add_stroke' ||
      action.type === 'undo_stroke' ||
      action.type === 'clear_canvas'
    ) {
      if (state.phase !== 'drawing') return { ok: false, error: 'Chưa đến lúc vẽ.' };
      if (playerId !== state.currentDrawerId) {
        return { ok: false, error: 'Chỉ người vẽ mới được thao tác bảng vẽ.' };
      }
      const delta: DrawStreamInput =
        action.type === 'add_stroke'
          ? {
              type: 'stroke_delta',
              id: action.stroke.id,
              color: action.stroke.color,
              size: action.stroke.size,
              points: action.stroke.points,
            }
          : action.type === 'undo_stroke'
            ? { type: 'undo' }
            : { type: 'clear' };

      if (action.type === 'add_stroke' && state.strokes.length >= MAX_STROKES) {
        return { ok: false, error: 'Đã đạt giới hạn nét vẽ cho lượt này.' };
      }
      const applied = applyStrokeDelta(state, delta);
      if (applied) {
        const event: DrawStreamEvent = {
          ...delta,
          seq: state.strokeSeq,
          turnKey: getTurnKey(state),
        };
        ctx.broadcastStream(event, { excludePlayerId: playerId });
      }
      return { ok: true };
    }

    if (action.type === 'guess') {
      if (state.phase !== 'drawing') return { ok: false, error: 'Hiện chưa thể đoán.' };
      if (playerId === state.currentDrawerId) {
        return { ok: false, error: 'Người đang vẽ không được đoán.' };
      }
      if (!state.playerIds.includes(playerId)) {
        return { ok: false, error: 'Bạn đang ở chế độ xem.' };
      }
      if (state.guessedPlayerIds.includes(playerId)) {
        return { ok: false, error: 'Bạn đã đoán đúng từ này rồi!' };
      }

      const normTarget = normalizeVietnamese(state.secretWord);
      const normGuess = normalizeVietnamese(action.text);

      if (normGuess === normTarget && normTarget.length > 0) {
        state.guessedPlayerIds.push(playerId);
        const totalMs = state.config.drawSeconds * 1000;
        const remaining = Math.max(0, (state.phaseEndsAt ?? ctx.now()) - ctx.now());
        const speedBonus = Math.round((remaining / totalMs) * 60);
        const firstBonus = state.guessedPlayerIds.length === 1 ? 20 : 0;
        const guesserPoints = 40 + speedBonus + firstBonus;
        const drawerBonus = 30;

        state.scores[playerId] = (state.scores[playerId] ?? 0) + guesserPoints;
        state.turnPoints[playerId] = guesserPoints;

        state.scores[state.currentDrawerId] =
          (state.scores[state.currentDrawerId] ?? 0) + drawerBonus;
        state.turnPoints[state.currentDrawerId] =
          (state.turnPoints[state.currentDrawerId] ?? 0) + drawerBonus;

        state.guesses.push({
          id: `${ctx.now()}-${state.guesses.length}`,
          playerId,
          text: `Đã đoán đúng! (+${guesserPoints}đ)`,
          isCorrect: true,
        });

        const eligibleGuessers = state.playerIds.filter(
          (id) => id !== state.currentDrawerId && state.connectedIds.has(id),
        );
        const allGuessed =
          eligibleGuessers.length > 0 &&
          eligibleGuessers.every((id) => state.guessedPlayerIds.includes(id));

        if (allGuessed) {
          finishTurn(state, ctx);
        } else {
          ctx.broadcastViews();
        }
        return { ok: true };
      }

      const dist = levenshtein(normGuess, normTarget);
      const isClose =
        normGuess.length >= 2 &&
        (dist <= 2 ||
          (normTarget.length >= 4 &&
            (normTarget.includes(normGuess) || normGuess.includes(normTarget))));

      state.guesses.push({
        id: `${ctx.now()}-${state.guesses.length}`,
        playerId,
        text: action.text,
        isCorrect: false,
      });

      if (isClose) {
        state.guesses.push({
          id: `${ctx.now()}-${state.guesses.length}-hint`,
          playerId,
          text: `"${action.text}" gần đúng lắm rồi!`,
          isCorrect: false,
          isClose: true,
          privateTo: playerId,
        });
      }

      if (state.guesses.length > 40) {
        state.guesses = state.guesses.slice(-40);
      }

      ctx.broadcastViews();
      return { ok: true };
    }

    return { ok: false, error: 'Thao tác không hỗ trợ.' };
  },

  onPhaseTimeout(state, ctx) {
    if (state.phase === 'choose_word') {
      const fallbackWord = state.wordChoices[0] ?? 'Con mèo';
      beginDrawing(state, fallbackWord, ctx);
      return;
    }
    if (state.phase === 'drawing') {
      finishTurn(state, ctx);
      return;
    }
    if (state.phase === 'turn_reveal') {
      state.turnIndex += 1;
      startTurn(state, ctx);
    }
  },

  onPlayerConnectionChange(state, playerId, connected, ctx) {
    if (connected) state.connectedIds.add(playerId);
    else state.connectedIds.delete(playerId);
    ctx.broadcastViews();
  },

  onPlayerRemoved(state, playerId, ctx) {
    state.playerIds = state.playerIds.filter((id) => id !== playerId);
    state.connectedIds.delete(playerId);
    if (state.playerIds.length < 2) {
      state.phase = 'finished';
      state.phaseEndsAt = null;
      ctx.setPhaseTimeout(null);
      ctx.broadcastViews();
      ctx.finishGame();
      return;
    }
    if (
      state.currentDrawerId === playerId &&
      (state.phase === 'choose_word' || state.phase === 'drawing')
    ) {
      finishTurn(state, ctx);
    } else {
      ctx.broadcastViews();
    }
  },

  getPhase(state) {
    return state.phase;
  },

  getPhaseEndsAt(state) {
    return state.phaseEndsAt;
  },

  getViewForPlayer(state, playerId) {
    const amDrawer = playerId !== null && playerId === state.currentDrawerId;
    const revealedIndices = maybeRevealHintLetters(state, Date.now());
    const showRealWord =
      amDrawer || state.phase === 'turn_reveal' || state.phase === 'finished';

    const visibleGuesses = state.guesses
      .filter((g) => !g.privateTo || g.privateTo === playerId)
      .map(({ privateTo: _omit, ...rest }) => rest);

    return {
      phase: state.phase,
      turnNumber: Math.min(state.turnIndex + 1, state.turnQueue.length),
      totalTurns: state.turnQueue.length,
      turnKey: getTurnKey(state),
      currentDrawerId: state.currentDrawerId,
      amDrawer,
      wordChoices: amDrawer && state.phase === 'choose_word' ? state.wordChoices : null,
      secretWord: showRealWord ? state.secretWord : null,
      maskedHint: state.secretWord ? buildMaskedHint(state.secretWord, revealedIndices) : '',
      strokes: state.strokes,
      strokeSeq: state.strokeSeq,
      guesses: visibleGuesses,
      guessedPlayerIds: state.guessedPlayerIds,
      amGuessed: playerId !== null && state.guessedPlayerIds.includes(playerId),
      scores: { ...state.scores },
      turnPoints: { ...state.turnPoints },
    };
  },

  isGameOver(state) {
    return state.phase === 'finished';
  },

  getResults(state, players: GamePlayer[]) {
    const sorted = [...players].sort(
      (a, b) => (state.scores[b.id] ?? 0) - (state.scores[a.id] ?? 0),
    );
    const topScore = sorted[0] ? (state.scores[sorted[0].id] ?? 0) : 0;
    const winnerIds = sorted
      .filter((p) => (state.scores[p.id] ?? 0) === topScore && topScore > 0)
      .map((p) => p.id);

    return {
      gameId: drawGuessManifest.id,
      title: '🎨 Tổng Kết Vẽ & Đoán!',
      subtitle:
        winnerIds.length > 0
          ? 'Họa sĩ & Thánh đoán tài ba nhất buổi chơi đã lộ diện!'
          : 'Ván vẽ siêu vui đã khép lại!',
      winnerIds,
      standings: sorted.map((p, idx) => ({
        playerId: p.id,
        roundPoints: state.scores[p.id] ?? 0,
        badge: idx === 0 && topScore > 0 ? '🏆 Họa Sĩ Vàng' : undefined,
      })),
    };
  },
};
