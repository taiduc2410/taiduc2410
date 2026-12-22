import { z } from 'zod';

export const ROOM_CODE_LENGTH = 4;
export const MAX_ROOM_PLAYERS = 16;
export const RECONNECT_GRACE_MS = 90_000;
export const MAX_CHAT_HISTORY = 60;

export interface AvatarOption {
  id: string;
  emoji: string;
  label: string;
  bg: string;
}

export const AVATARS: AvatarOption[] = [
  { id: 'fox', emoji: '🦊', label: 'Cáo', bg: 'from-orange-500 to-amber-500' },
  { id: 'cat', emoji: '🐱', label: 'Mèo', bg: 'from-pink-500 to-rose-500' },
  { id: 'panda', emoji: '🐼', label: 'Gấu Trúc', bg: 'from-slate-500 to-zinc-600' },
  { id: 'frog', emoji: '🐸', label: 'Ếch', bg: 'from-emerald-500 to-green-600' },
  { id: 'tiger', emoji: '🐯', label: 'Hổ', bg: 'from-amber-500 to-yellow-500' },
  { id: 'unicorn', emoji: '🦄', label: 'Kỳ Lân', bg: 'from-fuchsia-500 to-purple-600' },
  { id: 'octopus', emoji: '🐙', label: 'Bạch Tuộc', bg: 'from-violet-500 to-indigo-600' },
  { id: 'robot', emoji: '🤖', label: 'Robot', bg: 'from-cyan-500 to-blue-600' },
  { id: 'alien', emoji: '👾', label: 'Người Ngoài Hành Tinh', bg: 'from-purple-500 to-pink-600' },
  { id: 'dino', emoji: '🦖', label: 'Khủng Long', bg: 'from-lime-500 to-emerald-600' },
  { id: 'duck', emoji: '🦆', label: 'Vịt', bg: 'from-sky-500 to-cyan-500' },
  { id: 'wolf', emoji: '🐺', label: 'Sói', bg: 'from-indigo-500 to-slate-700' },
];

export const QUICK_REACTIONS = ['🔥', '😂', '👏', '😱', '🤔', '🎉', '💀', '❤️'] as const;

export function getAvatarById(id: string): AvatarOption {
  return AVATARS.find((a) => a.id === id) ?? AVATARS[0]!;
}

/**
 * Normalize Vietnamese text for accent-insensitive comparison (e.g. "Đà Lạt" -> "da lat").
 */
export function normalizeVietnamese(input: string): string {
  return input
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[đĐ]/g, 'd')
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

export const playerProfileSchema = z.object({
  name: z
    .string()
    .trim()
    .min(1, 'Vui lòng nhập tên hiển thị')
    .max(20, 'Tên tối đa 20 ký tự'),
  avatarId: z.string().min(1).max(24),
});

export type PlayerProfile = z.infer<typeof playerProfileSchema>;

export interface RoomPlayer {
  id: string;
  name: string;
  avatarId: string;
  isHost: boolean;
  isReady: boolean;
  connected: boolean;
  isSpectator: boolean;
  partyScore: number;
  joinedAt: number;
}

export type RoomStatus = 'lobby' | 'playing' | 'results';

export interface ChatMessage {
  id: string;
  playerId: string;
  playerName: string;
  avatarId: string;
  text: string;
  createdAt: number;
  system?: boolean;
}

export interface ReactionEvent {
  id: string;
  playerId: string;
  playerName: string;
  emoji: string;
  createdAt: number;
}

export interface PartyScoreEntry {
  playerId: string;
  name: string;
  avatarId: string;
  roundPoints: number;
  totalPartyScore: number;
  rank: number;
  badge?: string;
}

export interface GameResultSummary {
  gameId: string;
  title: string;
  subtitle?: string;
  winnerIds: string[];
  standings: PartyScoreEntry[];
  highlights?: Array<{ label: string; value: string }>;
}

export type ConfigFieldSpec =
  | {
      key: string;
      label: string;
      type: 'select';
      options: Array<{ value: string; label: string }>;
      defaultValue: string;
    }
  | {
      key: string;
      label: string;
      type: 'number';
      min: number;
      max: number;
      step?: number;
      unit?: string;
      defaultValue: number;
    }
  | {
      key: string;
      label: string;
      type: 'boolean';
      defaultValue: boolean;
    };

export interface GameManifest {
  id: string;
  name: string;
  shortDescription: string;
  accentColor: string;
  iconEmoji: string;
  category: 'social' | 'creative' | 'trivia' | 'word' | 'board';
  minPlayers: number;
  maxPlayers: number;
  estimatedMinutes: string;
  tags: string[];
  howToPlay: string[];
  configFields: ConfigFieldSpec[];
  defaultConfig: Record<string, unknown>;
}

export interface RoomSnapshot {
  code: string;
  status: RoomStatus;
  selectedGameId: string;
  gameConfig: Record<string, unknown>;
  players: RoomPlayer[];
  messages: ChatMessage[];
  lastResults: GameResultSummary | null;
  serverTime: number;
}

export interface GameViewPayload {
  gameId: string;
  revision: number;
  phase: string;
  phaseEndsAt: number | null;
  view: unknown;
  serverTime: number;
}

export interface GameStreamPayload {
  gameId: string;
  senderId: string;
  payload: unknown;
}

export type AckResult<T = undefined> =
  | (T extends object ? { ok: true } & T : { ok: true })
  | { ok: false; error: string };

export type RoomJoinResponse = AckResult<{
  roomCode: string;
  playerId: string;
  sessionToken: string;
  snapshot: RoomSnapshot;
  gameView?: GameViewPayload | null;
}>;

export interface ClientToServerEvents {
  'room:create': (
    payload: { profile: PlayerProfile; gameId?: string },
    ack: (res: RoomJoinResponse) => void,
  ) => void;
  'room:join': (
    payload: { roomCode: string; profile: PlayerProfile; sessionToken?: string },
    ack: (res: RoomJoinResponse) => void,
  ) => void;
  'room:leave': (ack?: (res: AckResult) => void) => void;
  'room:updateProfile': (
    payload: { profile: PlayerProfile },
    ack?: (res: AckResult) => void,
  ) => void;
  'room:selectGame': (
    payload: { gameId: string },
    ack?: (res: AckResult) => void,
  ) => void;
  'room:updateConfig': (
    payload: { patch: Record<string, unknown> },
    ack?: (res: AckResult) => void,
  ) => void;
  'room:toggleReady': (ack?: (res: AckResult) => void) => void;
  'room:kick': (
    payload: { targetPlayerId: string },
    ack?: (res: AckResult) => void,
  ) => void;
  'room:startGame': (ack?: (res: AckResult) => void) => void;
  'room:playAgain': (ack?: (res: AckResult) => void) => void;
  'room:returnToLobby': (ack?: (res: AckResult) => void) => void;
  'social:chat': (
    payload: { text: string },
    ack?: (res: AckResult) => void,
  ) => void;
  'social:react': (payload: { emoji: string }) => void;
  'game:action': (
    payload: { action: unknown },
    ack?: (res: AckResult) => void,
  ) => void;
  'game:stream': (payload: { data: unknown }) => void;
  'time:ping': (ack: (res: { serverTime: number }) => void) => void;
}

export interface ServerToClientEvents {
  'room:state': (snapshot: RoomSnapshot) => void;
  'game:view': (payload: GameViewPayload) => void;
  'game:stream': (payload: GameStreamPayload) => void;
  'game:results': (results: GameResultSummary) => void;
  'social:chat': (message: ChatMessage) => void;
  'social:react': (reaction: ReactionEvent) => void;
  'room:kicked': (payload: { reason: string }) => void;
  'room:error': (payload: { message: string }) => void;
}
