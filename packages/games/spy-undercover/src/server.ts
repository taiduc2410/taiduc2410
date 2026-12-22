import { z } from 'zod';
import { normalizeVietnamese } from '@partybox/shared';
import {
  pickRandom,
  shuffleArray,
  type GamePlayer,
  type ServerGameContext,
  type ServerGameModule,
} from '@partybox/game-sdk';
import { SPY_WORD_PAIRS, type SpyCategory, type SpyWordPair } from '@partybox/content-vn';
import { spyUndercoverManifest } from './manifest.js';

export interface SpyConfig extends Record<string, unknown> {
  category: SpyCategory;
  spyCount: number;
  discussSeconds: number;
  voteSeconds: number;
  spyLastChance: boolean;
}

const spyConfigSchema = z.object({
  category: z.enum(['all', 'food', 'places', 'daily', 'entertainment', 'animals']).default('all'),
  spyCount: z.number().int().min(1).max(3).default(1),
  discussSeconds: z.number().int().min(30).max(180).default(90),
  voteSeconds: z.number().int().min(15).max(60).default(30),
  spyLastChance: z.boolean().default(true),
});

export const spyActionSchema = z.discriminatedUnion('type', [
  z.object({ type: z.literal('confirm_word') }),
  z.object({ type: z.literal('submit_clue'), text: z.string().trim().min(1).max(80) }),
  z.object({ type: z.literal('ready_vote') }),
  z.object({ type: z.literal('cast_vote'), targetId: z.string().min(1) }),
  z.object({ type: z.literal('spy_guess'), word: z.string().trim().min(1).max(50) }),
  z.object({ type: z.literal('skip_phase') }),
]);

export type SpyAction = z.infer<typeof spyActionSchema>;

export type SpyPhase = 'reveal' | 'discuss' | 'vote' | 'round_result' | 'spy_guess' | 'finished';

export interface SpyClue {
  round: number;
  playerId: string;
  text: string;
}

export interface SpyEliminationInfo {
  round: number;
  eliminatedId: string | null;
  eliminatedRole: 'civilian' | 'spy' | null;
  voteCounts: Record<string, number>;
  isTie: boolean;
}

export interface SpyState {
  config: SpyConfig;
  phase: SpyPhase;
  phaseEndsAt: number | null;
  round: number;
  pair: SpyWordPair;
  playerOrder: string[];
  roles: Record<string, 'civilian' | 'spy'>;
  aliveIds: string[];
  confirmedWordIds: string[];
  readyVoteIds: string[];
  clues: SpyClue[];
  votes: Record<string, string>;
  correctSpyVotes: Record<string, number>;
  lastElimination: SpyEliminationInfo | null;
  lastCaughtSpyId: string | null;
  spyGuessText: string | null;
  spyGuessSuccess: boolean | null;
  winnerFaction: 'civilian' | 'spy' | null;
}

export interface SpyPlayerView {
  phase: SpyPhase;
  round: number;
  playerOrder: string[];
  aliveIds: string[];
  eliminatedRoles: Record<string, 'civilian' | 'spy'>;
  /** Secret word belonging ONLY to the requesting player (null for spectators) */
  myWord: string | null;
  myConfirmedWord: boolean;
  confirmedCount: number;
  readyVoteIds: string[];
  clues: SpyClue[];
  myVote: string | null;
  votedPlayerIds: string[];
  lastElimination: SpyEliminationInfo | null;
  lastCaughtSpyId: string | null;
  amLastCaughtSpy: boolean;
  spyGuessText: string | null;
  spyGuessSuccess: boolean | null;
  winnerFaction: 'civilian' | 'spy' | null;
  /** Only populated once phase === 'finished' */
  revealAll: {
    civilianWord: string;
    spyWord: string;
    roles: Record<string, 'civilian' | 'spy'>;
  } | null;
}

const REVEAL_MS = 25_000;
const ROUND_RESULT_MS = 5_500;
const SPY_GUESS_MS = 18_000;

function pickWordPair(category: SpyCategory, random: () => number): SpyWordPair {
  const pool =
    category === 'all'
      ? SPY_WORD_PAIRS
      : SPY_WORD_PAIRS.filter((p) => p.category === category);
  const chosen = pickRandom(pool.length > 0 ? pool : SPY_WORD_PAIRS, random);
  // 50% chance to swap civilian/spy word so players can't memorize which side is spy
  if (random() < 0.5) {
    return { ...chosen, civilian: chosen.spy, spy: chosen.civilian };
  }
  return chosen;
}

function setPhase(
  state: SpyState,
  phase: SpyPhase,
  durationMs: number | null,
  ctx: ServerGameContext,
): void {
  state.phase = phase;
  state.phaseEndsAt = durationMs !== null ? ctx.now() + durationMs : null;
  ctx.setPhaseTimeout(durationMs);
  ctx.broadcastViews();
}

function enterDiscuss(state: SpyState, ctx: ServerGameContext): void {
  state.readyVoteIds = [];
  state.votes = {};
  setPhase(state, 'discuss', state.config.discussSeconds * 1000, ctx);
}

function enterVote(state: SpyState, ctx: ServerGameContext): void {
  state.votes = {};
  setPhase(state, 'vote', state.config.voteSeconds * 1000, ctx);
}

function resolveVotes(state: SpyState, ctx: ServerGameContext): void {
  const counts: Record<string, number> = {};
  for (const [voterId, targetId] of Object.entries(state.votes)) {
    if (!state.aliveIds.includes(voterId) || !state.aliveIds.includes(targetId)) continue;
    counts[targetId] = (counts[targetId] ?? 0) + 1;
    if (state.roles[voterId] === 'civilian' && state.roles[targetId] === 'spy') {
      state.correctSpyVotes[voterId] = (state.correctSpyVotes[voterId] ?? 0) + 1;
    }
  }

  let maxVotes = 0;
  let topTargets: string[] = [];
  for (const [targetId, count] of Object.entries(counts)) {
    if (count > maxVotes) {
      maxVotes = count;
      topTargets = [targetId];
    } else if (count === maxVotes) {
      topTargets.push(targetId);
    }
  }

  if (maxVotes === 0 || topTargets.length !== 1) {
    state.lastElimination = {
      round: state.round,
      eliminatedId: null,
      eliminatedRole: null,
      voteCounts: counts,
      isTie: true,
    };
    ctx.sendSystemMessage('Phiếu bầu hòa! Không ai bị loại ở vòng này.');
    setPhase(state, 'round_result', ROUND_RESULT_MS, ctx);
    return;
  }

  const eliminatedId = topTargets[0]!;
  const eliminatedRole = state.roles[eliminatedId] ?? 'civilian';
  state.aliveIds = state.aliveIds.filter((id) => id !== eliminatedId);
  state.lastElimination = {
    round: state.round,
    eliminatedId,
    eliminatedRole,
    voteCounts: counts,
    isTie: false,
  };

  const aliveSpies = state.aliveIds.filter((id) => state.roles[id] === 'spy');
  const aliveCivilians = state.aliveIds.filter((id) => state.roles[id] === 'civilian');

  if (aliveSpies.length === 0) {
    if (state.config.spyLastChance && eliminatedRole === 'spy') {
      state.lastCaughtSpyId = eliminatedId;
      ctx.sendSystemMessage('Gián Điệp cuối cùng đã bị lộ! Cơ hội cuối đoán từ của Dân Thường!');
      setPhase(state, 'spy_guess', SPY_GUESS_MS, ctx);
      return;
    }
    state.winnerFaction = 'civilian';
    setPhase(state, 'finished', null, ctx);
    ctx.finishGame();
    return;
  }

  if (aliveSpies.length >= aliveCivilians.length) {
    state.winnerFaction = 'spy';
    setPhase(state, 'finished', null, ctx);
    ctx.finishGame();
    return;
  }

  setPhase(state, 'round_result', ROUND_RESULT_MS, ctx);
}

export const spyUndercoverServer: ServerGameModule<
  SpyState,
  SpyPlayerView,
  SpyAction,
  SpyConfig
> = {
  manifest: spyUndercoverManifest,

  validateConfig(raw) {
    const parsed = spyConfigSchema.safeParse(raw);
    return parsed.success ? parsed.data : (spyUndercoverManifest.defaultConfig as SpyConfig);
  },

  validateAction(raw) {
    const parsed = spyActionSchema.safeParse(raw);
    if (!parsed.success) {
      return { ok: false, error: 'Thao tác không hợp lệ.' };
    }
    return { ok: true, data: parsed.data };
  },

  init(players, config, ctx) {
    const ids = players.map((p) => p.id);
    const maxSafeSpies = Math.max(1, Math.floor((players.length - 1) / 2));
    const actualSpyCount = Math.min(config.spyCount, maxSafeSpies);
    const shuffledForRole = shuffleArray(ids, ctx.random);
    const spySet = new Set(shuffledForRole.slice(0, actualSpyCount));
    const roles: Record<string, 'civilian' | 'spy'> = {};
    for (const id of ids) {
      roles[id] = spySet.has(id) ? 'spy' : 'civilian';
    }

    const pair = pickWordPair(config.category, ctx.random);
    const state: SpyState = {
      config: { ...config, spyCount: actualSpyCount },
      phase: 'reveal',
      phaseEndsAt: ctx.now() + REVEAL_MS,
      round: 1,
      pair,
      playerOrder: shuffleArray(ids, ctx.random),
      roles,
      aliveIds: [...ids],
      confirmedWordIds: [],
      readyVoteIds: [],
      clues: [],
      votes: {},
      correctSpyVotes: {},
      lastElimination: null,
      lastCaughtSpyId: null,
      spyGuessText: null,
      spyGuessSuccess: null,
      winnerFaction: null,
    };

    ctx.setPhaseTimeout(REVEAL_MS);
    return state;
  },

  onAction(state, playerId, action, ctx) {
    if (state.phase === 'finished') {
      return { ok: false, error: 'Ván chơi đã kết thúc.' };
    }

    if (action.type === 'confirm_word') {
      if (state.phase !== 'reveal') return { ok: true };
      if (!state.aliveIds.includes(playerId)) return { ok: false, error: 'Bạn đang ở chế độ xem.' };
      if (!state.confirmedWordIds.includes(playerId)) {
        state.confirmedWordIds.push(playerId);
      }
      if (state.confirmedWordIds.length >= state.aliveIds.length) {
        enterDiscuss(state, ctx);
      } else {
        ctx.broadcastViews();
      }
      return { ok: true };
    }

    if (action.type === 'submit_clue') {
      if (state.phase !== 'discuss') return { ok: false, error: 'Chưa tới lượt mô tả.' };
      if (!state.aliveIds.includes(playerId)) return { ok: false, error: 'Bạn không thể gửi gợi ý.' };
      const alreadySubmitted = state.clues.some(
        (c) => c.round === state.round && c.playerId === playerId,
      );
      if (alreadySubmitted) {
        return { ok: false, error: 'Bạn đã gửi gợi ý cho vòng này rồi.' };
      }
      state.clues.push({ round: state.round, playerId, text: action.text });
      ctx.broadcastViews();
      return { ok: true };
    }

    if (action.type === 'ready_vote') {
      if (state.phase !== 'discuss') return { ok: true };
      if (!state.aliveIds.includes(playerId)) return { ok: false, error: 'Bạn đã bị loại.' };
      if (!state.readyVoteIds.includes(playerId)) {
        state.readyVoteIds.push(playerId);
      }
      const majority = Math.ceil(state.aliveIds.length / 2);
      if (state.readyVoteIds.length >= majority) {
        enterVote(state, ctx);
      } else {
        ctx.broadcastViews();
      }
      return { ok: true };
    }

    if (action.type === 'cast_vote') {
      if (state.phase !== 'vote') return { ok: false, error: 'Hiện không ở giai đoạn bỏ phiếu.' };
      if (!state.aliveIds.includes(playerId)) return { ok: false, error: 'Người đã bị loại không thể bỏ phiếu.' };
      if (!state.aliveIds.includes(action.targetId)) {
        return { ok: false, error: 'Mục tiêu không hợp lệ.' };
      }
      if (action.targetId === playerId) {
        return { ok: false, error: 'Bạn không thể tự bỏ phiếu cho mình.' };
      }
      state.votes[playerId] = action.targetId;
      if (Object.keys(state.votes).length >= state.aliveIds.length) {
        resolveVotes(state, ctx);
      } else {
        ctx.broadcastViews();
      }
      return { ok: true };
    }

    if (action.type === 'spy_guess') {
      if (state.phase !== 'spy_guess') return { ok: false, error: 'Không phải giai đoạn đoán từ.' };
      if (playerId !== state.lastCaughtSpyId) {
        return { ok: false, error: 'Chỉ Gián Điệp bị lộ mới được đoán từ.' };
      }
      state.spyGuessText = action.word;
      const expected = normalizeVietnamese(state.pair.civilian);
      const actual = normalizeVietnamese(action.word);
      const isSuccess = actual === expected && expected.length > 0;
      state.spyGuessSuccess = isSuccess;
      state.winnerFaction = isSuccess ? 'spy' : 'civilian';
      setPhase(state, 'finished', null, ctx);
      ctx.finishGame();
      return { ok: true };
    }

    if (action.type === 'skip_phase') {
      if (state.phase === 'reveal') {
        enterDiscuss(state, ctx);
        return { ok: true };
      }
      if (state.phase === 'discuss') {
        enterVote(state, ctx);
        return { ok: true };
      }
      if (state.phase === 'round_result') {
        state.round += 1;
        enterDiscuss(state, ctx);
        return { ok: true };
      }
      return { ok: false, error: 'Không thể bỏ qua giai đoạn này.' };
    }

    return { ok: false, error: 'Thao tác không hỗ trợ.' };
  },

  onPhaseTimeout(state, ctx) {
    switch (state.phase) {
      case 'reveal':
        enterDiscuss(state, ctx);
        break;
      case 'discuss':
        enterVote(state, ctx);
        break;
      case 'vote':
        resolveVotes(state, ctx);
        break;
      case 'round_result':
        state.round += 1;
        enterDiscuss(state, ctx);
        break;
      case 'spy_guess':
        state.spyGuessSuccess = false;
        state.winnerFaction = 'civilian';
        setPhase(state, 'finished', null, ctx);
        ctx.finishGame();
        break;
      case 'finished':
        break;
    }
  },

  onPlayerRemoved(state, playerId, ctx) {
    if (state.phase === 'finished') return;
    state.aliveIds = state.aliveIds.filter((id) => id !== playerId);
    delete state.votes[playerId];
    const aliveSpies = state.aliveIds.filter((id) => state.roles[id] === 'spy');
    const aliveCivilians = state.aliveIds.filter((id) => state.roles[id] === 'civilian');
    if (aliveSpies.length === 0) {
      state.winnerFaction = 'civilian';
      setPhase(state, 'finished', null, ctx);
      ctx.finishGame();
    } else if (aliveSpies.length >= aliveCivilians.length) {
      state.winnerFaction = 'spy';
      setPhase(state, 'finished', null, ctx);
      ctx.finishGame();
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
    const isActivePlayer = playerId !== null && playerId in state.roles;
    const role = isActivePlayer ? state.roles[playerId] : undefined;
    const myWord =
      role === 'civilian'
        ? state.pair.civilian
        : role === 'spy'
          ? state.pair.spy
          : null;

    const eliminatedRoles: Record<string, 'civilian' | 'spy'> = {};
    for (const [id, r] of Object.entries(state.roles)) {
      if (!state.aliveIds.includes(id)) {
        eliminatedRoles[id] = r;
      }
    }

    return {
      phase: state.phase,
      round: state.round,
      playerOrder: state.playerOrder,
      aliveIds: state.aliveIds,
      eliminatedRoles,
      myWord,
      myConfirmedWord: playerId !== null && state.confirmedWordIds.includes(playerId),
      confirmedCount: state.confirmedWordIds.length,
      readyVoteIds: state.readyVoteIds,
      clues: state.clues,
      myVote: playerId !== null ? (state.votes[playerId] ?? null) : null,
      votedPlayerIds: Object.keys(state.votes),
      lastElimination: state.lastElimination,
      lastCaughtSpyId: state.lastCaughtSpyId,
      amLastCaughtSpy: playerId !== null && playerId === state.lastCaughtSpyId,
      spyGuessText: state.spyGuessText,
      spyGuessSuccess: state.spyGuessSuccess,
      winnerFaction: state.winnerFaction,
      revealAll:
        state.phase === 'finished'
          ? {
              civilianWord: state.pair.civilian,
              spyWord: state.pair.spy,
              roles: { ...state.roles },
            }
          : null,
    };
  },

  isGameOver(state) {
    return state.phase === 'finished';
  },

  getResults(state, players: GamePlayer[]) {
    const winnerFaction = state.winnerFaction ?? 'civilian';
    const winnerIds = players
      .filter((p) => state.roles[p.id] === winnerFaction)
      .map((p) => p.id);

    const standings = players.map((p) => {
      const role = state.roles[p.id] ?? 'civilian';
      const isWinner = role === winnerFaction;
      const isAlive = state.aliveIds.includes(p.id);
      let points = isWinner ? (isAlive ? 120 : 85) : 30;
      if (role === 'civilian') {
        points += (state.correctSpyVotes[p.id] ?? 0) * 20;
      }
      if (role === 'spy' && state.spyGuessSuccess && p.id === state.lastCaughtSpyId) {
        points += 50;
      }
      return {
        playerId: p.id,
        roundPoints: points,
        badge: role === 'spy' ? '🕵️ Gián Điệp' : '🛡️ Dân Thường',
      };
    });

    return {
      gameId: spyUndercoverManifest.id,
      title: winnerFaction === 'spy' ? '🕵️ Phe Gián Điệp Chiến Thắng!' : '🛡️ Phe Dân Thường Chiến Thắng!',
      subtitle:
        state.spyGuessSuccess === true
          ? `Gián Điệp đã lật kèo ngoạn mục khi đoán trúng "${state.pair.civilian}"!`
          : `Từ Dân Thường: "${state.pair.civilian}" • Từ Gián Điệp: "${state.pair.spy}"`,
      winnerIds,
      standings,
      highlights: [
        { label: 'Từ Dân Thường', value: state.pair.civilian },
        { label: 'Từ Gián Điệp', value: state.pair.spy },
      ],
    };
  },
};
