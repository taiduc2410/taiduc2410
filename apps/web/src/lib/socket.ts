import { io, type Socket } from 'socket.io-client';
import type { ClientToServerEvents, ServerToClientEvents } from '@partybox/shared';

export type PartySocket = Socket<ServerToClientEvents, ClientToServerEvents>;

const SERVER_URL_KEY = 'partybox_server_url_v1';

let socketInstance: PartySocket | null = null;

export function getConfiguredServerUrl(): string {
  if (typeof window !== 'undefined') {
    const params = new URLSearchParams(window.location.search);
    const fromQuery = params.get('server')?.trim();
    if (fromQuery && /^https?:\/\//i.test(fromQuery)) {
      try {
        localStorage.setItem(SERVER_URL_KEY, fromQuery.replace(/\/+$/, ''));
      } catch {
        // Ignore storage errors
      }
      return fromQuery.replace(/\/+$/, '');
    }
    try {
      const saved = localStorage.getItem(SERVER_URL_KEY)?.trim();
      if (saved && /^https?:\/\//i.test(saved)) {
        return saved.replace(/\/+$/, '');
      }
    } catch {
      // Ignore storage errors
    }
  }
  const envUrl = import.meta.env.VITE_SERVER_URL?.trim();
  return envUrl ? envUrl.replace(/\/+$/, '') : '';
}

export function setCustomServerUrl(url: string): void {
  const clean = url.trim().replace(/\/+$/, '');
  try {
    if (clean) localStorage.setItem(SERVER_URL_KEY, clean);
    else localStorage.removeItem(SERVER_URL_KEY);
  } catch {
    // Ignore
  }
}

export function getSocket(): PartySocket {
  if (!socketInstance) {
    const url = getConfiguredServerUrl() || undefined;
    socketInstance = io(url, {
      transports: ['websocket', 'polling'],
      autoConnect: true,
      reconnection: true,
      reconnectionAttempts: Infinity,
      reconnectionDelay: 600,
      reconnectionDelayMax: 4000,
    });
  }
  return socketInstance;
}
