import { create } from 'zustand';
import {
  AVATARS,
  type ChatMessage,
  type GameResultSummary,
  type GameStreamPayload,
  type GameViewPayload,
  type PlayerProfile,
  type ReactionEvent,
  type RoomSnapshot,
} from '@partybox/shared';
import type { GameSoundEffect } from '@partybox/game-sdk';
import { getSocket } from '../lib/socket';
import { playGameSound, triggerVibrate } from '../lib/sound';

const PROFILE_KEY = 'partybox_profile_v1';
const SESSION_KEY = 'partybox_session_v1';
const MUTED_KEY = 'partybox_muted_v1';

// Module-level stream listeners bypass Zustand/React re-renders for 60fps real-time updates
const streamListeners = new Set<(event: GameStreamPayload) => void>();

export function subscribeGameStream(
  listener: (event: GameStreamPayload) => void,
): () => void {
  streamListeners.add(listener);
  return () => {
    streamListeners.delete(listener);
  };
}

export function sendGameStream(data: unknown): void {
  getSocket().emit('game:stream', { data });
}

interface SavedSession {
  roomCode: string;
  playerId: string;
  sessionToken: string;
}

export interface FloatingReaction extends ReactionEvent {
  leftPercent: number;
}

function loadProfile(): PlayerProfile {
  try {
    const raw = localStorage.getItem(PROFILE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as Partial<PlayerProfile>;
      if (parsed.name && parsed.avatarId) {
        return { name: parsed.name, avatarId: parsed.avatarId };
      }
    }
  } catch {
    // Ignore storage issues
  }
  const randomAvatar = AVATARS[Math.floor(Math.random() * AVATARS.length)] ?? AVATARS[0]!;
  return { name: '', avatarId: randomAvatar.id };
}

function loadSession(): SavedSession | null {
  try {
    const raw = localStorage.getItem(SESSION_KEY);
    if (raw) return JSON.parse(raw) as SavedSession;
  } catch {
    // Ignore
  }
  return null;
}

function saveSession(session: SavedSession | null): void {
  try {
    if (session) localStorage.setItem(SESSION_KEY, JSON.stringify(session));
    else localStorage.removeItem(SESSION_KEY);
  } catch {
    // Ignore
  }
}

function loadMuted(): boolean {
  try {
    return localStorage.getItem(MUTED_KEY) === '1';
  } catch {
    return false;
  }
}

interface PartyStore {
  socketConnected: boolean;
  reconnecting: boolean;
  serverTimeOffset: number;
  profile: PlayerProfile;
  session: SavedSession | null;
  room: RoomSnapshot | null;
  gameView: GameViewPayload | null;
  floatingReactions: FloatingReaction[];
  unreadChatCount: number;
  chatOpen: boolean;
  soundMuted: boolean;
  errorBanner: string | null;
  busy: boolean;
  initialized: boolean;

  initSocket: () => void;
  setProfile: (profile: PlayerProfile) => void;
  toggleMute: () => void;
  setChatOpen: (open: boolean) => void;
  clearError: () => void;
  playSound: (effect: GameSoundEffect) => void;
  vibrate: (pattern?: number | number[]) => void;

  createRoom: (preferredGameId?: string) => Promise<boolean>;
  joinRoom: (roomCode: string) => Promise<boolean>;
  leaveRoom: () => Promise<void>;
  selectGame: (gameId: string) => Promise<void>;
  updateConfig: (patch: Record<string, unknown>) => Promise<void>;
  toggleReady: () => Promise<void>;
  kickPlayer: (targetPlayerId: string) => Promise<void>;
  startGame: () => Promise<boolean>;
  playAgain: () => Promise<boolean>;
  returnToLobby: () => Promise<void>;
  sendChat: (text: string) => Promise<void>;
  sendReaction: (emoji: string) => void;
  sendGameAction: (action: unknown) => Promise<{ ok: boolean; error?: string }>;
}

export const usePartyStore = create<PartyStore>((set, get) => ({
  socketConnected: false,
  reconnecting: false,
  serverTimeOffset: 0,
  profile: loadProfile(),
  session: loadSession(),
  room: null,
  gameView: null,
  floatingReactions: [],
  unreadChatCount: 0,
  chatOpen: false,
  soundMuted: loadMuted(),
  errorBanner: null,
  busy: false,
  initialized: false,

  initSocket() {
    if (get().initialized) return;
    set({ initialized: true });
    const socket = getSocket();

    const syncClock = () => {
      const sentAt = Date.now();
      socket.emit('time:ping', ({ serverTime }) => {
        const rtt = Date.now() - sentAt;
        const estimatedServerNow = serverTime + Math.round(rtt / 2);
        set({ serverTimeOffset: estimatedServerNow - Date.now() });
      });
    };

    const tryResumeSession = () => {
      const { session, profile } = get();
      if (!session || !profile.name.trim()) return;
      set({ reconnecting: true });
      socket.emit(
        'room:join',
        {
          roomCode: session.roomCode,
          profile,
          sessionToken: session.sessionToken,
        },
        (res) => {
          if (res.ok) {
            set({
              room: res.snapshot,
              gameView: res.gameView ?? null,
              session: {
                roomCode: res.roomCode,
                playerId: res.playerId,
                sessionToken: res.sessionToken,
              },
              reconnecting: false,
              errorBanner: null,
            });
          } else {
            saveSession(null);
            set({ session: null, room: null, gameView: null, reconnecting: false });
          }
        },
      );
    };

    socket.on('connect', () => {
      set({ socketConnected: true });
      syncClock();
      tryResumeSession();
    });

    socket.on('disconnect', () => {
      set({ socketConnected: false, reconnecting: Boolean(get().room) });
    });

    socket.on('room:state', (snapshot: RoomSnapshot) => {
      const prevStatus = get().room?.status;
      set({
        room: snapshot,
        gameView: snapshot.status === 'lobby' ? null : get().gameView,
      });
      if (prevStatus === 'lobby' && snapshot.status === 'playing') {
        get().playSound('start');
        get().vibrate([20, 40, 30]);
      }
      if (prevStatus === 'playing' && snapshot.status === 'results') {
        get().playSound('win');
        get().vibrate([30, 50, 60]);
      }
    });

    socket.on('game:view', (payload: GameViewPayload) => {
      set({ gameView: payload });
    });

    socket.on('game:stream', (payload: GameStreamPayload) => {
      for (const listener of streamListeners) {
        listener(payload);
      }
    });

    socket.on('game:results', (results: GameResultSummary) => {
      const currentRoom = get().room;
      if (currentRoom) {
        set({
          room: {
            ...currentRoom,
            status: 'results',
            lastResults: results,
          },
        });
      }
    });

    socket.on('social:chat', (message: ChatMessage) => {
      const { room, chatOpen, session } = get();
      if (!room) return;
      const exists = room.messages.some((m) => m.id === message.id);
      if (exists) return;
      const nextMessages = [...room.messages, message].slice(-60);
      set({
        room: { ...room, messages: nextMessages },
        unreadChatCount:
          !chatOpen && !message.system && message.playerId !== session?.playerId
            ? get().unreadChatCount + 1
            : get().unreadChatCount,
      });
    });

    socket.on('social:react', (reaction: ReactionEvent) => {
      const leftPercent = 12 + Math.floor(Math.random() * 76);
      const item: FloatingReaction = { ...reaction, leftPercent };
      set((s) => ({ floatingReactions: [...s.floatingReactions.slice(-14), item] }));
      get().playSound('react');
      window.setTimeout(() => {
        set((s) => ({
          floatingReactions: s.floatingReactions.filter((r) => r.id !== item.id),
        }));
      }, 2300);
    });

    socket.on('room:kicked', ({ reason }) => {
      saveSession(null);
      set({
        room: null,
        gameView: null,
        session: null,
        errorBanner: reason,
      });
    });

    socket.on('room:error', ({ message }) => {
      set({ errorBanner: message });
    });

    if (socket.connected) {
      set({ socketConnected: true });
      syncClock();
      tryResumeSession();
    }
  },

  setProfile(profile) {
    try {
      localStorage.setItem(PROFILE_KEY, JSON.stringify(profile));
    } catch {
      // Ignore
    }
    set({ profile });
    if (get().room) {
      getSocket().emit('room:updateProfile', { profile });
    }
  },

  toggleMute() {
    const next = !get().soundMuted;
    try {
      localStorage.setItem(MUTED_KEY, next ? '1' : '0');
    } catch {
      // Ignore
    }
    set({ soundMuted: next });
  },

  setChatOpen(open) {
    set({ chatOpen: open, unreadChatCount: open ? 0 : get().unreadChatCount });
  },

  clearError() {
    set({ errorBanner: null });
  },

  playSound(effect) {
    playGameSound(effect, get().soundMuted);
  },

  vibrate(pattern = 15) {
    triggerVibrate(pattern, get().soundMuted);
  },

  async createRoom(preferredGameId) {
    const { profile } = get();
    if (!profile.name.trim()) {
      set({ errorBanner: 'Hãy nhập tên hiển thị của bạn trước nhé!' });
      return false;
    }
    set({ busy: true, errorBanner: null });
    get().playSound('tap');

    return new Promise((resolve) => {
      getSocket().emit('room:create', { profile, gameId: preferredGameId }, (res) => {
        if (res.ok) {
          const nextSession: SavedSession = {
            roomCode: res.roomCode,
            playerId: res.playerId,
            sessionToken: res.sessionToken,
          };
          saveSession(nextSession);
          set({
            session: nextSession,
            room: res.snapshot,
            gameView: res.gameView ?? null,
            busy: false,
            errorBanner: null,
          });
          get().playSound('join');
          const basePath = window.location.pathname || '/';
          window.history.replaceState(null, '', `${basePath}?room=${res.roomCode}`);
          resolve(true);
        } else {
          set({ busy: false, errorBanner: res.error });
          resolve(false);
        }
      });
    });
  },

  async joinRoom(roomCode) {
    const { profile, session } = get();
    const cleanCode = roomCode.trim().toUpperCase();
    if (!profile.name.trim()) {
      set({ errorBanner: 'Hãy nhập tên hiển thị của bạn trước nhé!' });
      return false;
    }
    if (cleanCode.length < 4) {
      set({ errorBanner: 'Mã phòng gồm 4 ký tự.' });
      return false;
    }
    set({ busy: true, errorBanner: null });
    get().playSound('tap');

    return new Promise((resolve) => {
      getSocket().emit(
        'room:join',
        {
          roomCode: cleanCode,
          profile,
          sessionToken: session?.roomCode === cleanCode ? session.sessionToken : undefined,
        },
        (res) => {
          if (res.ok) {
            const nextSession: SavedSession = {
              roomCode: res.roomCode,
              playerId: res.playerId,
              sessionToken: res.sessionToken,
            };
            saveSession(nextSession);
            set({
              session: nextSession,
              room: res.snapshot,
              gameView: res.gameView ?? null,
              busy: false,
              errorBanner: null,
            });
            get().playSound('join');
            const basePath = window.location.pathname || '/';
          window.history.replaceState(null, '', `${basePath}?room=${res.roomCode}`);
            resolve(true);
          } else {
            set({ busy: false, errorBanner: res.error });
            resolve(false);
          }
        },
      );
    });
  },

  async leaveRoom() {
    get().playSound('tap');
    await new Promise<void>((resolve) => {
      getSocket().emit('room:leave', () => resolve());
    });
    saveSession(null);
    window.history.replaceState(null, '', window.location.pathname || '/');
    set({
      room: null,
      gameView: null,
      session: null,
      unreadChatCount: 0,
      chatOpen: false,
      errorBanner: null,
    });
  },

  async selectGame(gameId) {
    get().playSound('tap');
    getSocket().emit('room:selectGame', { gameId }, (res) => {
      if (res && !res.ok) set({ errorBanner: res.error });
    });
  },

  async updateConfig(patch) {
    get().playSound('tap');
    getSocket().emit('room:updateConfig', { patch }, (res) => {
      if (res && !res.ok) set({ errorBanner: res.error });
    });
  },

  async toggleReady() {
    get().playSound('tap');
    get().vibrate(12);
    getSocket().emit('room:toggleReady', (res) => {
      if (res && !res.ok) set({ errorBanner: res.error });
    });
  },

  async kickPlayer(targetPlayerId) {
    getSocket().emit('room:kick', { targetPlayerId }, (res) => {
      if (res && !res.ok) set({ errorBanner: res.error });
    });
  },

  async startGame() {
    set({ errorBanner: null });
    return new Promise((resolve) => {
      getSocket().emit('room:startGame', (res) => {
        if (res?.ok) {
          resolve(true);
        } else {
          set({ errorBanner: res?.error ?? 'Không thể bắt đầu ván chơi.' });
          resolve(false);
        }
      });
    });
  },

  async playAgain() {
    set({ errorBanner: null });
    return new Promise((resolve) => {
      getSocket().emit('room:playAgain', (res) => {
        if (res?.ok) resolve(true);
        else {
          set({ errorBanner: res?.error ?? 'Không thể chơi lại.' });
          resolve(false);
        }
      });
    });
  },

  async returnToLobby() {
    get().playSound('tap');
    getSocket().emit('room:returnToLobby', (res) => {
      if (res && !res.ok) set({ errorBanner: res.error });
    });
  },

  async sendChat(text) {
    const clean = text.trim();
    if (!clean) return;
    getSocket().emit('social:chat', { text: clean }, (res) => {
      if (res && !res.ok) set({ errorBanner: res.error });
    });
  },

  sendReaction(emoji) {
    get().vibrate(10);
    getSocket().emit('social:react', { emoji });
  },

  async sendGameAction(action) {
    return new Promise((resolve) => {
      getSocket().emit('game:action', { action }, (res) => {
        if (!res) {
          resolve({ ok: true });
          return;
        }
        if (!res.ok) {
          set({ errorBanner: res.error });
          resolve({ ok: false, error: res.error });
        } else {
          resolve({ ok: true });
        }
      });
    });
  },
}));
