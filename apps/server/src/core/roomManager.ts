import { randomUUID } from 'node:crypto';
import {
  MAX_CHAT_HISTORY,
  MAX_ROOM_PLAYERS,
  QUICK_REACTIONS,
  RECONNECT_GRACE_MS,
  ROOM_CODE_LENGTH,
  playerProfileSchema,
  type AckResult,
  type ChatMessage,
  type GameResultSummary,
  type GameStreamPayload,
  type GameViewPayload,
  type PlayerProfile,
  type ReactionEvent,
  type RoomJoinResponse,
  type RoomPlayer,
  type RoomSnapshot,
  type RoomStatus,
} from '@partybox/shared';
import type { GamePlayer, ServerGameContext, ServerGameModule } from '@partybox/game-sdk';
import { DEFAULT_GAME_ID, getServerGame } from '../registry.js';

const CODE_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';

interface InternalPlayer extends RoomPlayer {
  sessionToken: string;
  socketId: string | null;
  disconnectTimer: ReturnType<typeof setTimeout> | null;
  hostMigrateTimer: ReturnType<typeof setTimeout> | null;
}

interface ActiveGameRuntime {
  gameId: string;
  module: ServerGameModule<any, any, any, any>;
  state: unknown;
  players: GamePlayer[];
  revision: number;
  phaseTimer: ReturnType<typeof setTimeout> | null;
  finished: boolean;
}

interface InternalRoom {
  code: string;
  status: RoomStatus;
  selectedGameId: string;
  gameConfig: Record<string, unknown>;
  players: InternalPlayer[];
  messages: ChatMessage[];
  lastResults: GameResultSummary | null;
  game: ActiveGameRuntime | null;
  createdAt: number;
}

export interface RoomBroadcaster {
  emitRoomState: (roomCode: string, snapshot: RoomSnapshot) => void;
  emitGameViewToSocket: (socketId: string, payload: GameViewPayload) => void;
  emitGameStream: (
    roomCode: string,
    payload: GameStreamPayload,
    excludeSocketId?: string,
  ) => void;
  emitGameResults: (roomCode: string, results: GameResultSummary) => void;
  emitChatMessage: (roomCode: string, message: ChatMessage) => void;
  emitReaction: (roomCode: string, reaction: ReactionEvent) => void;
  emitKicked: (socketId: string, reason: string) => void;
  joinSocketRoom: (socketId: string, roomCode: string) => void;
  leaveSocketRoom: (socketId: string, roomCode: string) => void;
}

export interface RoomManagerOptions {
  reconnectGraceMs?: number;
  hostMigrateMs?: number;
  random?: () => number;
}

export class RoomManager {
  private readonly rooms = new Map<string, InternalRoom>();
  private readonly socketIndex = new Map<string, { roomCode: string; playerId: string }>();
  private readonly reconnectGraceMs: number;
  private readonly hostMigrateMs: number;
  private readonly random: () => number;

  constructor(
    private readonly broadcaster: RoomBroadcaster,
    options: RoomManagerOptions = {},
  ) {
    this.reconnectGraceMs = options.reconnectGraceMs ?? RECONNECT_GRACE_MS;
    this.hostMigrateMs = options.hostMigrateMs ?? 15_000;
    this.random = options.random ?? Math.random;
  }

  public getRoomCount(): number {
    return this.rooms.size;
  }

  public destroyAll(): void {
    for (const room of this.rooms.values()) {
      this.clearRoomTimers(room);
    }
    this.rooms.clear();
    this.socketIndex.clear();
  }

  private clearRoomTimers(room: InternalRoom): void {
    if (room.game?.phaseTimer) {
      clearTimeout(room.game.phaseTimer);
      room.game.phaseTimer = null;
    }
    for (const p of room.players) {
      if (p.disconnectTimer) clearTimeout(p.disconnectTimer);
      if (p.hostMigrateTimer) clearTimeout(p.hostMigrateTimer);
      p.disconnectTimer = null;
      p.hostMigrateTimer = null;
    }
  }

  private generateRoomCode(): string {
    for (let attempt = 0; attempt < 100; attempt++) {
      let code = '';
      for (let i = 0; i < ROOM_CODE_LENGTH; i++) {
        code += CODE_ALPHABET[Math.floor(this.random() * CODE_ALPHABET.length)];
      }
      if (!this.rooms.has(code)) return code;
    }
    return randomUUID().slice(0, ROOM_CODE_LENGTH).toUpperCase();
  }

  private toPublicPlayer(p: InternalPlayer): RoomPlayer {
    return {
      id: p.id,
      name: p.name,
      avatarId: p.avatarId,
      isHost: p.isHost,
      isReady: p.isReady,
      connected: p.connected,
      isSpectator: p.isSpectator,
      partyScore: p.partyScore,
      joinedAt: p.joinedAt,
    };
  }

  private toSnapshot(room: InternalRoom): RoomSnapshot {
    return {
      code: room.code,
      status: room.status,
      selectedGameId: room.selectedGameId,
      gameConfig: { ...room.gameConfig },
      players: room.players.map((p) => this.toPublicPlayer(p)),
      messages: [...room.messages],
      lastResults: room.lastResults,
      serverTime: Date.now(),
    };
  }

  private broadcastRoom(room: InternalRoom): void {
    this.broadcaster.emitRoomState(room.code, this.toSnapshot(room));
  }

  private pushSystemMessage(room: InternalRoom, text: string): void {
    const msg: ChatMessage = {
      id: randomUUID(),
      playerId: 'system',
      playerName: 'Hệ thống',
      avatarId: 'robot',
      text,
      createdAt: Date.now(),
      system: true,
    };
    room.messages.push(msg);
    if (room.messages.length > MAX_CHAT_HISTORY) {
      room.messages = room.messages.slice(-MAX_CHAT_HISTORY);
    }
    this.broadcaster.emitChatMessage(room.code, msg);
  }

  private buildGameViewPayload(room: InternalRoom, playerId: string | null): GameViewPayload | null {
    if (!room.game) return null;
    const isActivePlayer =
      playerId !== null && room.game.players.some((p) => p.id === playerId);
    return {
      gameId: room.game.gameId,
      revision: room.game.revision,
      phase: room.game.module.getPhase(room.game.state),
      phaseEndsAt: room.game.module.getPhaseEndsAt(room.game.state),
      view: room.game.module.getViewForPlayer(room.game.state, isActivePlayer ? playerId : null),
      serverTime: Date.now(),
    };
  }

  private broadcastGameViews(room: InternalRoom): void {
    if (!room.game) return;
    room.game.revision += 1;
    for (const p of room.players) {
      if (!p.connected || !p.socketId) continue;
      const payload = this.buildGameViewPayload(room, p.isSpectator ? null : p.id);
      if (payload) {
        this.broadcaster.emitGameViewToSocket(p.socketId, payload);
      }
    }
  }

  private createGameContext(room: InternalRoom): ServerGameContext {
    return {
      roomCode: room.code,
      now: () => Date.now(),
      random: this.random,
      setPhaseTimeout: (ms) => {
        if (!room.game) return;
        if (room.game.phaseTimer) {
          clearTimeout(room.game.phaseTimer);
          room.game.phaseTimer = null;
        }
        if (ms !== null && ms >= 0) {
          room.game.phaseTimer = setTimeout(() => {
            if (!room.game || room.game.finished) return;
            room.game.phaseTimer = null;
            room.game.module.onPhaseTimeout(room.game.state, this.createGameContext(room));
          }, ms);
        }
      },
      broadcastViews: () => {
        this.broadcastGameViews(room);
      },
      broadcastStream: (payload, options) => {
        if (!room.game) return;
        const excludeSocketId = options?.excludePlayerId
          ? (room.players.find((p) => p.id === options.excludePlayerId)?.socketId ?? undefined)
          : undefined;
        this.broadcaster.emitGameStream(
          room.code,
          {
            gameId: room.game.gameId,
            senderId: options?.excludePlayerId ?? 'server',
            payload,
          },
          excludeSocketId,
        );
      },
      sendSystemMessage: (text) => {
        this.pushSystemMessage(room, text);
      },
      finishGame: () => {
        this.finalizeGame(room);
      },
    };
  }

  private finalizeGame(room: InternalRoom): void {
    if (!room.game || room.game.finished) return;
    room.game.finished = true;
    if (room.game.phaseTimer) {
      clearTimeout(room.game.phaseTimer);
      room.game.phaseTimer = null;
    }

    const rawResult = room.game.module.getResults(room.game.state, room.game.players);
    const scoreById = new Map<string, { roundPoints: number; badge?: string }>();
    for (const entry of rawResult.standings) {
      scoreById.set(entry.playerId, {
        roundPoints: entry.roundPoints,
        badge: entry.badge,
      });
    }

    for (const p of room.players) {
      const gained = scoreById.get(p.id)?.roundPoints ?? 0;
      p.partyScore += gained;
      p.isSpectator = false;
      p.isReady = p.isHost;
    }

    const standingsSorted = rawResult.standings
      .map((s) => {
        const player = room.players.find((p) => p.id === s.playerId);
        const gamePlayer = room.game!.players.find((p) => p.id === s.playerId);
        return {
          playerId: s.playerId,
          name: player?.name ?? gamePlayer?.name ?? 'Người chơi',
          avatarId: player?.avatarId ?? gamePlayer?.avatarId ?? 'fox',
          roundPoints: s.roundPoints,
          totalPartyScore: player?.partyScore ?? s.roundPoints,
          badge: s.badge,
        };
      })
      .sort((a, b) => b.roundPoints - a.roundPoints || b.totalPartyScore - a.totalPartyScore)
      .map((item, idx) => ({
        ...item,
        rank: idx + 1,
      }));

    const summary: GameResultSummary = {
      gameId: rawResult.gameId,
      title: rawResult.title,
      subtitle: rawResult.subtitle,
      winnerIds: rawResult.winnerIds,
      standings: standingsSorted,
      highlights: rawResult.highlights,
    };

    room.lastResults = summary;
    room.status = 'results';
    this.broadcastGameViews(room);
    this.broadcaster.emitGameResults(room.code, summary);
    this.broadcastRoom(room);
  }

  private migrateHostIfNeeded(room: InternalRoom): void {
    const currentHost = room.players.find((p) => p.isHost);
    if (currentHost && currentHost.connected) return;

    const nextCandidate = room.players.find((p) => p.connected && !p.isHost);
    if (!nextCandidate) return;

    if (currentHost) currentHost.isHost = false;
    nextCandidate.isHost = true;
    nextCandidate.isReady = true;
    this.pushSystemMessage(room, `${nextCandidate.name} đã trở thành chủ phòng mới.`);
    this.broadcastRoom(room);
  }

  private removePlayerPermanently(room: InternalRoom, playerId: string): void {
    const idx = room.players.findIndex((p) => p.id === playerId);
    if (idx === -1) return;

    const [removed] = room.players.splice(idx, 1);
    if (!removed) return;

    if (removed.disconnectTimer) clearTimeout(removed.disconnectTimer);
    if (removed.hostMigrateTimer) clearTimeout(removed.hostMigrateTimer);
    if (removed.socketId) {
      this.socketIndex.delete(removed.socketId);
      this.broadcaster.leaveSocketRoom(removed.socketId, room.code);
    }

    if (room.players.length === 0) {
      this.clearRoomTimers(room);
      this.rooms.delete(room.code);
      return;
    }

    if (removed.isHost) {
      const nextHost = room.players.find((p) => p.connected) ?? room.players[0]!;
      nextHost.isHost = true;
      nextHost.isReady = true;
      this.pushSystemMessage(room, `${removed.name} đã rời phòng. ${nextHost.name} là chủ phòng mới.`);
    } else {
      this.pushSystemMessage(room, `${removed.name} đã rời phòng.`);
    }

    if (room.game && !room.game.finished && !removed.isSpectator) {
      room.game.module.onPlayerRemoved?.(
        room.game.state,
        removed.id,
        this.createGameContext(room),
      );
    }

    this.broadcastRoom(room);
  }

  private getContextBySocket(socketId: string): { room: InternalRoom; player: InternalPlayer } | null {
    const ref = this.socketIndex.get(socketId);
    if (!ref) return null;
    const room = this.rooms.get(ref.roomCode);
    if (!room) return null;
    const player = room.players.find((p) => p.id === ref.playerId);
    if (!player) return null;
    return { room, player };
  }

  public createRoom(
    socketId: string,
    rawProfile: PlayerProfile,
    preferredGameId?: string,
  ): RoomJoinResponse {
    const parsedProfile = playerProfileSchema.safeParse(rawProfile);
    if (!parsedProfile.success) {
      return { ok: false, error: parsedProfile.error.issues[0]?.message ?? 'Thông tin người chơi không hợp lệ.' };
    }

    // Leave previous room if this socket was already in one
    if (this.socketIndex.has(socketId)) {
      this.leaveRoom(socketId);
    }

    const gameModule = getServerGame(preferredGameId ?? DEFAULT_GAME_ID) ?? getServerGame(DEFAULT_GAME_ID)!;
    const code = this.generateRoomCode();
    const player: InternalPlayer = {
      id: randomUUID(),
      sessionToken: randomUUID(),
      socketId,
      name: parsedProfile.data.name,
      avatarId: parsedProfile.data.avatarId,
      isHost: true,
      isReady: true,
      connected: true,
      isSpectator: false,
      partyScore: 0,
      joinedAt: Date.now(),
      disconnectTimer: null,
      hostMigrateTimer: null,
    };

    const room: InternalRoom = {
      code,
      status: 'lobby',
      selectedGameId: gameModule.manifest.id,
      gameConfig: { ...gameModule.manifest.defaultConfig },
      players: [player],
      messages: [],
      lastResults: null,
      game: null,
      createdAt: Date.now(),
    };

    this.rooms.set(code, room);
    this.socketIndex.set(socketId, { roomCode: code, playerId: player.id });
    this.broadcaster.joinSocketRoom(socketId, code);
    this.pushSystemMessage(room, `${player.name} đã tạo phòng ${code}. Mời bạn bè vào chơi nào!`);

    const snapshot = this.toSnapshot(room);
    this.broadcaster.emitRoomState(code, snapshot);

    return {
      ok: true,
      roomCode: code,
      playerId: player.id,
      sessionToken: player.sessionToken,
      snapshot,
      gameView: null,
    };
  }

  public joinRoom(
    socketId: string,
    rawRoomCode: string,
    rawProfile: PlayerProfile,
    sessionToken?: string,
  ): RoomJoinResponse {
    const code = rawRoomCode.trim().toUpperCase();
    const room = this.rooms.get(code);
    if (!room) {
      return { ok: false, error: `Không tìm thấy phòng "${code}". Hãy kiểm tra lại mã phòng!` };
    }

    const parsedProfile = playerProfileSchema.safeParse(rawProfile);
    if (!parsedProfile.success) {
      return { ok: false, error: parsedProfile.error.issues[0]?.message ?? 'Thông tin người chơi không hợp lệ.' };
    }

    // Check reconnect via sessionToken first
    if (sessionToken) {
      const existing = room.players.find((p) => p.sessionToken === sessionToken);
      if (existing) {
        if (existing.socketId && existing.socketId !== socketId) {
          this.socketIndex.delete(existing.socketId);
        }
        if (existing.disconnectTimer) {
          clearTimeout(existing.disconnectTimer);
          existing.disconnectTimer = null;
        }
        if (existing.hostMigrateTimer) {
          clearTimeout(existing.hostMigrateTimer);
          existing.hostMigrateTimer = null;
        }
        existing.socketId = socketId;
        existing.connected = true;
        existing.name = parsedProfile.data.name;
        existing.avatarId = parsedProfile.data.avatarId;

        this.socketIndex.set(socketId, { roomCode: code, playerId: existing.id });
        this.broadcaster.joinSocketRoom(socketId, code);

        if (room.game && !room.game.finished && !existing.isSpectator) {
          room.game.module.onPlayerConnectionChange?.(
            room.game.state,
            existing.id,
            true,
            this.createGameContext(room),
          );
        }

        const snapshot = this.toSnapshot(room);
        const gameView = this.buildGameViewPayload(room, existing.isSpectator ? null : existing.id);
        this.broadcastRoom(room);
        if (gameView) {
          this.broadcaster.emitGameViewToSocket(socketId, gameView);
        }

        return {
          ok: true,
          roomCode: code,
          playerId: existing.id,
          sessionToken: existing.sessionToken,
          snapshot,
          gameView,
        };
      }
    }

    if (room.players.length >= MAX_ROOM_PLAYERS) {
      return { ok: false, error: `Phòng đã đầy (tối đa ${MAX_ROOM_PLAYERS} người).` };
    }

    if (this.socketIndex.has(socketId)) {
      this.leaveRoom(socketId);
    }

    const joiningMidGame = room.status === 'playing';
    const player: InternalPlayer = {
      id: randomUUID(),
      sessionToken: randomUUID(),
      socketId,
      name: parsedProfile.data.name,
      avatarId: parsedProfile.data.avatarId,
      isHost: false,
      isReady: false,
      connected: true,
      isSpectator: joiningMidGame,
      partyScore: 0,
      joinedAt: Date.now(),
      disconnectTimer: null,
      hostMigrateTimer: null,
    };

    room.players.push(player);
    this.socketIndex.set(socketId, { roomCode: code, playerId: player.id });
    this.broadcaster.joinSocketRoom(socketId, code);
    this.pushSystemMessage(
      room,
      joiningMidGame
        ? `${player.name} đã vào phòng (đang xem ván hiện tại).`
        : `${player.name} đã tham gia phòng!`,
    );

    const snapshot = this.toSnapshot(room);
    const gameView = this.buildGameViewPayload(room, joiningMidGame ? null : player.id);
    this.broadcastRoom(room);
    if (gameView) {
      this.broadcaster.emitGameViewToSocket(socketId, gameView);
    }

    return {
      ok: true,
      roomCode: code,
      playerId: player.id,
      sessionToken: player.sessionToken,
      snapshot,
      gameView,
    };
  }

  public handleDisconnect(socketId: string): void {
    const ctx = this.getContextBySocket(socketId);
    if (!ctx) return;
    const { room, player } = ctx;

    this.socketIndex.delete(socketId);
    player.socketId = null;
    player.connected = false;

    if (room.game && !room.game.finished && !player.isSpectator) {
      room.game.module.onPlayerConnectionChange?.(
        room.game.state,
        player.id,
        false,
        this.createGameContext(room),
      );
    }

    // If host disconnects, transfer host after a short grace window so room isn't blocked
    if (player.isHost) {
      player.hostMigrateTimer = setTimeout(() => {
        player.hostMigrateTimer = null;
        this.migrateHostIfNeeded(room);
      }, this.hostMigrateMs);
    }

    player.disconnectTimer = setTimeout(() => {
      player.disconnectTimer = null;
      this.removePlayerPermanently(room, player.id);
    }, this.reconnectGraceMs);

    this.broadcastRoom(room);
  }

  public leaveRoom(socketId: string): AckResult {
    const ctx = this.getContextBySocket(socketId);
    if (!ctx) return { ok: true };
    this.removePlayerPermanently(ctx.room, ctx.player.id);
    return { ok: true };
  }

  public updateProfile(socketId: string, rawProfile: PlayerProfile): AckResult {
    const ctx = this.getContextBySocket(socketId);
    if (!ctx) return { ok: false, error: 'Bạn chưa ở trong phòng nào.' };
    const parsed = playerProfileSchema.safeParse(rawProfile);
    if (!parsed.success) {
      return { ok: false, error: parsed.error.issues[0]?.message ?? 'Hồ sơ không hợp lệ.' };
    }
    ctx.player.name = parsed.data.name;
    ctx.player.avatarId = parsed.data.avatarId;
    this.broadcastRoom(ctx.room);
    return { ok: true };
  }

  public selectGame(socketId: string, gameId: string): AckResult {
    const ctx = this.getContextBySocket(socketId);
    if (!ctx) return { ok: false, error: 'Bạn chưa ở trong phòng.' };
    if (!ctx.player.isHost) return { ok: false, error: 'Chỉ chủ phòng mới có thể đổi game.' };
    if (ctx.room.status === 'playing') return { ok: false, error: 'Không thể đổi game khi đang chơi.' };

    const module = getServerGame(gameId);
    if (!module) return { ok: false, error: 'Game không tồn tại.' };

    ctx.room.selectedGameId = module.manifest.id;
    ctx.room.gameConfig = { ...module.manifest.defaultConfig };
    this.pushSystemMessage(ctx.room, `Chủ phòng đã chọn game: ${module.manifest.iconEmoji} ${module.manifest.name}`);
    this.broadcastRoom(ctx.room);
    return { ok: true };
  }

  public updateConfig(socketId: string, patch: Record<string, unknown>): AckResult {
    const ctx = this.getContextBySocket(socketId);
    if (!ctx) return { ok: false, error: 'Bạn chưa ở trong phòng.' };
    if (!ctx.player.isHost) return { ok: false, error: 'Chỉ chủ phòng mới có thể chỉnh cài đặt.' };
    if (ctx.room.status === 'playing') return { ok: false, error: 'Không thể chỉnh khi đang chơi.' };

    const module = getServerGame(ctx.room.selectedGameId);
    if (!module) return { ok: false, error: 'Game không tồn tại.' };

    ctx.room.gameConfig = module.validateConfig({
      ...ctx.room.gameConfig,
      ...patch,
    });
    this.broadcastRoom(ctx.room);
    return { ok: true };
  }

  public toggleReady(socketId: string): AckResult {
    const ctx = this.getContextBySocket(socketId);
    if (!ctx) return { ok: false, error: 'Bạn chưa ở trong phòng.' };
    if (ctx.room.status !== 'lobby') return { ok: false, error: 'Chỉ sẵn sàng ở sảnh chờ.' };
    ctx.player.isReady = !ctx.player.isReady;
    this.broadcastRoom(ctx.room);
    return { ok: true };
  }

  public kickPlayer(socketId: string, targetPlayerId: string): AckResult {
    const ctx = this.getContextBySocket(socketId);
    if (!ctx) return { ok: false, error: 'Bạn chưa ở trong phòng.' };
    if (!ctx.player.isHost) return { ok: false, error: 'Chỉ chủ phòng mới có quyền mời người khác ra.' };
    if (targetPlayerId === ctx.player.id) return { ok: false, error: 'Không thể tự kick chính mình.' };

    const target = ctx.room.players.find((p) => p.id === targetPlayerId);
    if (!target) return { ok: false, error: 'Không tìm thấy người chơi.' };

    if (target.socketId) {
      this.broadcaster.emitKicked(target.socketId, 'Bạn đã được chủ phòng mời rời khỏi phòng.');
    }
    this.removePlayerPermanently(ctx.room, targetPlayerId);
    return { ok: true };
  }

  public startGame(socketId: string): AckResult {
    const ctx = this.getContextBySocket(socketId);
    if (!ctx) return { ok: false, error: 'Bạn chưa ở trong phòng.' };
    if (!ctx.player.isHost) return { ok: false, error: 'Chỉ chủ phòng mới có thể bắt đầu ván.' };

    const { room } = ctx;
    const module = getServerGame(room.selectedGameId);
    if (!module) return { ok: false, error: 'Game chưa được hỗ trợ.' };

    const onlinePlayers = room.players.filter((p) => p.connected);
    if (onlinePlayers.length < module.manifest.minPlayers) {
      return {
        ok: false,
        error: `${module.manifest.name} cần tối thiểu ${module.manifest.minPlayers} người chơi đang trực tuyến.`,
      };
    }
    if (onlinePlayers.length > module.manifest.maxPlayers) {
      return {
        ok: false,
        error: `${module.manifest.name} hỗ trợ tối đa ${module.manifest.maxPlayers} người chơi.`,
      };
    }

    if (room.game?.phaseTimer) {
      clearTimeout(room.game.phaseTimer);
    }

    for (const p of room.players) {
      p.isSpectator = !p.connected;
    }

    const gamePlayers: GamePlayer[] = onlinePlayers.map((p) => ({
      id: p.id,
      name: p.name,
      avatarId: p.avatarId,
      connected: p.connected,
    }));

    const validatedConfig = module.validateConfig(room.gameConfig);
    room.gameConfig = validatedConfig;
    room.lastResults = null;
    room.status = 'playing';

    const runtime: ActiveGameRuntime = {
      gameId: module.manifest.id,
      module,
      state: null,
      players: gamePlayers,
      revision: 0,
      phaseTimer: null,
      finished: false,
    };
    room.game = runtime;

    runtime.state = module.init(gamePlayers, validatedConfig, this.createGameContext(room));
    this.pushSystemMessage(room, `Bắt đầu ${module.manifest.iconEmoji} ${module.manifest.name}!`);
    this.broadcastRoom(room);
    this.broadcastGameViews(room);
    return { ok: true };
  }

  public returnToLobby(socketId: string): AckResult {
    const ctx = this.getContextBySocket(socketId);
    if (!ctx) return { ok: false, error: 'Bạn chưa ở trong phòng.' };
    if (!ctx.player.isHost) return { ok: false, error: 'Chỉ chủ phòng mới có thể quay về sảnh.' };

    const { room } = ctx;
    if (room.game?.phaseTimer) {
      clearTimeout(room.game.phaseTimer);
    }
    room.game = null;
    room.status = 'lobby';
    for (const p of room.players) {
      p.isSpectator = false;
      p.isReady = p.isHost;
    }
    this.pushSystemMessage(room, 'Đã quay lại sảnh chờ. Hãy chọn game tiếp theo!');
    this.broadcastRoom(room);
    return { ok: true };
  }

  public handleGameAction(socketId: string, rawAction: unknown): AckResult {
    const ctx = this.getContextBySocket(socketId);
    if (!ctx) return { ok: false, error: 'Bạn chưa ở trong phòng.' };
    const { room, player } = ctx;

    if (room.status !== 'playing' || !room.game || room.game.finished) {
      return { ok: false, error: 'Hiện không có ván chơi đang diễn ra.' };
    }
    if (player.isSpectator) {
      return { ok: false, error: 'Bạn đang ở chế độ xem, hãy chờ ván sau nhé!' };
    }

    const validated = room.game.module.validateAction(rawAction);
    if (!validated.ok) {
      return { ok: false, error: validated.error };
    }

    // Host-only guard for generic phase skip actions
    const actionObj = validated.data as { type?: string };
    if (
      (actionObj.type === 'skip_phase' || actionObj.type === 'next_question') &&
      !player.isHost
    ) {
      return { ok: false, error: 'Chỉ chủ phòng mới có thể chuyển giai đoạn nhanh.' };
    }

    return room.game.module.onAction(
      room.game.state,
      player.id,
      validated.data,
      this.createGameContext(room),
    );
  }

  public handleGameStream(socketId: string, data: unknown): void {
    const ctx = this.getContextBySocket(socketId);
    if (!ctx) return;
    const { room, player } = ctx;
    if (room.status !== 'playing' || !room.game || room.game.finished || player.isSpectator) {
      return;
    }
    room.game.module.onStream?.(room.game.state, player.id, data, this.createGameContext(room));
  }

  public handleChat(socketId: string, rawText: string): AckResult {
    const ctx = this.getContextBySocket(socketId);
    if (!ctx) return { ok: false, error: 'Bạn chưa ở trong phòng.' };
    const text = rawText.trim().slice(0, 200);
    if (!text) return { ok: false, error: 'Tin nhắn trống.' };

    const msg: ChatMessage = {
      id: randomUUID(),
      playerId: ctx.player.id,
      playerName: ctx.player.name,
      avatarId: ctx.player.avatarId,
      text,
      createdAt: Date.now(),
    };
    ctx.room.messages.push(msg);
    if (ctx.room.messages.length > MAX_CHAT_HISTORY) {
      ctx.room.messages = ctx.room.messages.slice(-MAX_CHAT_HISTORY);
    }
    this.broadcaster.emitChatMessage(ctx.room.code, msg);
    return { ok: true };
  }

  public handleReaction(socketId: string, emoji: string): void {
    const ctx = this.getContextBySocket(socketId);
    if (!ctx) return;
    if (!QUICK_REACTIONS.includes(emoji as (typeof QUICK_REACTIONS)[number])) return;

    const reaction: ReactionEvent = {
      id: randomUUID(),
      playerId: ctx.player.id,
      playerName: ctx.player.name,
      emoji,
      createdAt: Date.now(),
    };
    this.broadcaster.emitReaction(ctx.room.code, reaction);
  }
}
