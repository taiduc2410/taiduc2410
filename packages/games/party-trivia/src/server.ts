import { z } from 'zod';
import {
  shuffleArray,
  type GamePlayer,
  type ServerGameContext,
  type ServerGameModule,
} from '@partybox/game-sdk';
import {
  TRIVIA_QUESTIONS,
  type TriviaCategory,
  type TriviaQuestion,
} from '@partybox/content-vn';
import { partyTriviaManifest } from './manifest.js';

export interface TriviaConfig extends Record<string, unknown> {
  category: TriviaCategory;
  questionCount: number;
  questionSeconds: number;
}

const triviaConfigSchema = z.object({
  category: z.enum(['all', 'vietnam', 'science', 'pop', 'riddle']).default('all'),
  questionCount: z.number().int().min(3).max(15).default(8),
  questionSeconds: z.number().int().min(8).max(30).default(15),
});

export const triviaActionSchema = z.discriminatedUnion('type', [
  z.object({ type: z.literal('answer'), optionIndex: z.number().int().min(0).max(3) }),
  z.object({ type: z.literal('next_question') }),
]);

export type TriviaAction = z.infer<typeof triviaActionSchema>;
export type TriviaPhase = 'question' | 'reveal' | 'finished';

export interface TriviaAnswerRecord {
  optionIndex: number;
  answeredAt: number;
  pointsEarned: number;
  isCorrect: boolean;
}

export interface TriviaState {
  config: TriviaConfig;
  phase: TriviaPhase;
  phaseEndsAt: number | null;
  questions: TriviaQuestion[];
  currentIndex: number;
  questionStartedAt: number;
  answers: Record<string, TriviaAnswerRecord>;
  scores: Record<string, number>;
  streaks: Record<string, number>;
  bestStreaks: Record<string, number>;
  playerIds: string[];
  connectedIds: Set<string>;
}

export interface TriviaPlayerView {
  phase: TriviaPhase;
  questionNumber: number;
  totalQuestions: number;
  questionText: string;
  category: string;
  options: [string, string, string, string];
  myAnswerIndex: number | null;
  myPointsEarned: number;
  myStreak: number;
  answeredCount: number;
  totalPlayers: number;
  /** Strictly null while phase === 'question' (anti-cheat) */
  correctIndex: number | null;
  explanation: string | null;
  optionCounts: [number, number, number, number] | null;
  scores: Record<string, number>;
  streaks: Record<string, number>;
}

const REVEAL_MS = 5_500;

function revealCurrentQuestion(state: TriviaState, ctx: ServerGameContext): void {
  const q = state.questions[state.currentIndex]!;
  const durationMs = state.config.questionSeconds * 1000;

  for (const id of state.playerIds) {
    const rec = state.answers[id];
    if (rec && rec.optionIndex === q.correctIndex) {
      rec.isCorrect = true;
      const elapsed = Math.max(0, rec.answeredAt - state.questionStartedAt);
      const speedRatio = Math.max(0, 1 - elapsed / durationMs);
      const nextStreak = (state.streaks[id] ?? 0) + 1;
      state.streaks[id] = nextStreak;
      state.bestStreaks[id] = Math.max(state.bestStreaks[id] ?? 0, nextStreak);
      const streakBonus = Math.min(nextStreak - 1, 5) * 15;
      const points = 50 + Math.round(speedRatio * 50) + streakBonus;
      rec.pointsEarned = points;
      state.scores[id] = (state.scores[id] ?? 0) + points;
    } else {
      if (rec) {
        rec.isCorrect = false;
        rec.pointsEarned = 0;
      }
      state.streaks[id] = 0;
    }
  }

  state.phase = 'reveal';
  state.phaseEndsAt = ctx.now() + REVEAL_MS;
  ctx.setPhaseTimeout(REVEAL_MS);
  ctx.broadcastViews();
}

function advanceQuestion(state: TriviaState, ctx: ServerGameContext): void {
  state.currentIndex += 1;
  if (state.currentIndex >= state.questions.length) {
    state.phase = 'finished';
    state.phaseEndsAt = null;
    ctx.setPhaseTimeout(null);
    ctx.broadcastViews();
    ctx.finishGame();
    return;
  }

  state.answers = {};
  state.phase = 'question';
  state.questionStartedAt = ctx.now();
  const durationMs = state.config.questionSeconds * 1000;
  state.phaseEndsAt = state.questionStartedAt + durationMs;
  ctx.setPhaseTimeout(durationMs);
  ctx.broadcastViews();
}

export const partyTriviaServer: ServerGameModule<
  TriviaState,
  TriviaPlayerView,
  TriviaAction,
  TriviaConfig
> = {
  manifest: partyTriviaManifest,

  validateConfig(raw) {
    const parsed = triviaConfigSchema.safeParse(raw);
    return parsed.success ? parsed.data : (partyTriviaManifest.defaultConfig as TriviaConfig);
  },

  validateAction(raw) {
    const parsed = triviaActionSchema.safeParse(raw);
    if (!parsed.success) return { ok: false, error: 'Lựa chọn không hợp lệ.' };
    return { ok: true, data: parsed.data };
  },

  init(players, config, ctx) {
    const pool =
      config.category === 'all'
        ? TRIVIA_QUESTIONS
        : TRIVIA_QUESTIONS.filter((q) => q.category === config.category);
    const chosen = shuffleArray(pool.length > 0 ? pool : TRIVIA_QUESTIONS, ctx.random).slice(
      0,
      Math.min(config.questionCount, pool.length > 0 ? pool.length : TRIVIA_QUESTIONS.length),
    );

    const ids = players.map((p) => p.id);
    const scores: Record<string, number> = {};
    const streaks: Record<string, number> = {};
    const bestStreaks: Record<string, number> = {};
    for (const id of ids) {
      scores[id] = 0;
      streaks[id] = 0;
      bestStreaks[id] = 0;
    }

    const now = ctx.now();
    const durationMs = config.questionSeconds * 1000;
    ctx.setPhaseTimeout(durationMs);

    return {
      config,
      phase: 'question',
      phaseEndsAt: now + durationMs,
      questions: chosen,
      currentIndex: 0,
      questionStartedAt: now,
      answers: {},
      scores,
      streaks,
      bestStreaks,
      playerIds: ids,
      connectedIds: new Set(players.filter((p) => p.connected).map((p) => p.id)),
    };
  },

  onAction(state, playerId, action, ctx) {
    if (state.phase === 'finished') {
      return { ok: false, error: 'Ván chơi đã kết thúc.' };
    }

    if (action.type === 'answer') {
      if (state.phase !== 'question') return { ok: false, error: 'Đã hết thời gian chọn đáp án.' };
      if (!state.playerIds.includes(playerId)) return { ok: false, error: 'Bạn đang ở chế độ xem.' };
      if (state.answers[playerId]) return { ok: false, error: 'Bạn đã chọn đáp án rồi.' };

      state.answers[playerId] = {
        optionIndex: action.optionIndex,
        answeredAt: ctx.now(),
        pointsEarned: 0,
        isCorrect: false,
      };

      const activeConnected = state.playerIds.filter((id) => state.connectedIds.has(id));
      const allAnswered =
        activeConnected.length > 0 && activeConnected.every((id) => Boolean(state.answers[id]));

      if (allAnswered) {
        revealCurrentQuestion(state, ctx);
      } else {
        ctx.broadcastViews();
      }
      return { ok: true };
    }

    if (action.type === 'next_question') {
      if (state.phase !== 'reveal') return { ok: false, error: 'Chưa thể chuyển câu.' };
      advanceQuestion(state, ctx);
      return { ok: true };
    }

    return { ok: false, error: 'Thao tác không hỗ trợ.' };
  },

  onPhaseTimeout(state, ctx) {
    if (state.phase === 'question') {
      revealCurrentQuestion(state, ctx);
    } else if (state.phase === 'reveal') {
      advanceQuestion(state, ctx);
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
    if (state.playerIds.length === 0) {
      state.phase = 'finished';
      state.phaseEndsAt = null;
      ctx.setPhaseTimeout(null);
      ctx.finishGame();
      return;
    }
    ctx.broadcastViews();
  },

  getPhase(state) {
    return state.phase;
  },

  getPhaseEndsAt(state) {
    return state.phaseEndsAt;
  },

  getViewForPlayer(state, playerId) {
    const q = state.questions[Math.min(state.currentIndex, state.questions.length - 1)]!;
    const isReveal = state.phase === 'reveal' || state.phase === 'finished';
    const myRec = playerId ? state.answers[playerId] : undefined;

    let optionCounts: [number, number, number, number] | null = null;
    if (isReveal) {
      optionCounts = [0, 0, 0, 0];
      for (const rec of Object.values(state.answers)) {
        const idx = rec.optionIndex as 0 | 1 | 2 | 3;
        optionCounts[idx] += 1;
      }
    }

    return {
      phase: state.phase,
      questionNumber: Math.min(state.currentIndex + 1, state.questions.length),
      totalQuestions: state.questions.length,
      questionText: q.question,
      category: q.category,
      options: q.options,
      myAnswerIndex: myRec ? myRec.optionIndex : null,
      myPointsEarned: isReveal && myRec ? myRec.pointsEarned : 0,
      myStreak: playerId ? (state.streaks[playerId] ?? 0) : 0,
      answeredCount: Object.keys(state.answers).length,
      totalPlayers: state.playerIds.length,
      correctIndex: isReveal ? q.correctIndex : null,
      explanation: isReveal ? q.explanation : null,
      optionCounts,
      scores: { ...state.scores },
      streaks: { ...state.streaks },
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

    const bestStreakPlayer = [...players].sort(
      (a, b) => (state.bestStreaks[b.id] ?? 0) - (state.bestStreaks[a.id] ?? 0),
    )[0];

    return {
      gameId: partyTriviaManifest.id,
      title: '⚡ Kết Quả Đố Vui Tốc Độ!',
      subtitle: 'Tốc độ và kiến thức ai là đỉnh nhất hôm nay?',
      winnerIds,
      standings: sorted.map((p, idx) => ({
        playerId: p.id,
        roundPoints: state.scores[p.id] ?? 0,
        badge:
          idx === 0 && topScore > 0
            ? '👑 Quán Quân'
            : (state.bestStreaks[p.id] ?? 0) >= 3
              ? `🔥 Chuỗi ${state.bestStreaks[p.id]}`
              : undefined,
      })),
      highlights: bestStreakPlayer
        ? [
            {
              label: 'Chuỗi đúng dài nhất',
              value: `${bestStreakPlayer.name} (${state.bestStreaks[bestStreakPlayer.id] ?? 0} câu)`,
            },
          ]
        : undefined,
    };
  },
};
