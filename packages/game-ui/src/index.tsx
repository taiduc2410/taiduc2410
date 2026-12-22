import React, { useEffect, useId, useRef, useState } from 'react';
import { getAvatarById } from '@partybox/shared';
import { Crown, Eye, EyeOff, RotateCcw, Trash2, X } from 'lucide-react';

/* -------------------------------------------------------------------------- */
/* 1. AvatarBadge                                                             */
/* -------------------------------------------------------------------------- */
export interface AvatarBadgeProps {
  avatarId: string;
  size?: 'xs' | 'sm' | 'md' | 'lg' | 'xl';
  isHost?: boolean;
  connected?: boolean;
  className?: string;
}

const SIZE_MAP = {
  xs: 'h-7 w-7 text-sm',
  sm: 'h-9 w-9 text-lg',
  md: 'h-11 w-11 text-xl',
  lg: 'h-14 w-14 text-2xl',
  xl: 'h-18 w-18 text-4xl',
};

export function AvatarBadge({
  avatarId,
  size = 'md',
  isHost = false,
  connected,
  className = '',
}: AvatarBadgeProps) {
  const avatar = getAvatarById(avatarId);
  return (
    <div className={`relative inline-flex shrink-0 items-center justify-center ${className}`}>
      <div
        className={`flex items-center justify-center rounded-2xl bg-gradient-to-br ${avatar.bg} shadow-md ring-2 ring-white/15 select-none ${SIZE_MAP[size]}`}
        aria-hidden="true"
      >
        <span>{avatar.emoji}</span>
      </div>
      {isHost && (
        <span
          title="Chủ phòng"
          className="absolute -top-1.5 -right-1.5 flex h-5 w-5 items-center justify-center rounded-full bg-amber-400 text-slate-950 shadow ring-2 ring-slate-950"
        >
          <Crown className="h-3 w-3 stroke-[2.5]" />
        </span>
      )}
      {connected !== undefined && (
        <span
          title={connected ? 'Đang trực tuyến' : 'Đang mất kết nối'}
          className={`absolute -right-0.5 -bottom-0.5 h-3 w-3 rounded-full ring-2 ring-slate-950 ${
            connected ? 'bg-emerald-400' : 'bg-rose-500 animate-pulse'
          }`}
        />
      )}
    </div>
  );
}

/* -------------------------------------------------------------------------- */
/* 2. CountdownBar (Server-authoritative synced countdown)                    */
/* -------------------------------------------------------------------------- */
export interface CountdownBarProps {
  phaseEndsAt: number | null;
  serverTimeOffset: number;
  totalSeconds?: number;
  label?: string;
  onUrgentTick?: () => void;
}

export function CountdownBar({
  phaseEndsAt,
  serverTimeOffset,
  totalSeconds,
  label,
  onUrgentTick,
}: CountdownBarProps) {
  const [remainingMs, setRemainingMs] = useState<number>(0);
  const initialSpanRef = useRef<number>(totalSeconds ? totalSeconds * 1000 : 30_000);
  const lastSecRef = useRef<number>(-1);

  useEffect(() => {
    if (!phaseEndsAt) {
      setRemainingMs(0);
      return;
    }
    const nowServer = Date.now() + serverTimeOffset;
    const span = Math.max(1000, phaseEndsAt - nowServer);
    initialSpanRef.current = totalSeconds ? Math.max(totalSeconds * 1000, span) : span;
    lastSecRef.current = -1;

    const tick = () => {
      const left = Math.max(0, phaseEndsAt - (Date.now() + serverTimeOffset));
      setRemainingMs(left);
      const sec = Math.ceil(left / 1000);
      if (sec <= 5 && sec > 0 && sec !== lastSecRef.current) {
        lastSecRef.current = sec;
        onUrgentTick?.();
      }
    };

    tick();
    const timer = window.setInterval(tick, 120);
    return () => window.clearInterval(timer);
  }, [phaseEndsAt, serverTimeOffset, totalSeconds, onUrgentTick]);

  if (!phaseEndsAt) return null;

  const seconds = Math.ceil(remainingMs / 1000);
  const pct = Math.max(0, Math.min(100, (remainingMs / initialSpanRef.current) * 100));
  const isUrgent = seconds <= 5;
  const isWarning = seconds <= 12 && !isUrgent;

  return (
    <div className="w-full space-y-1.5">
      <div className="flex items-center justify-between text-xs font-semibold">
        <span className="text-slate-300 truncate">{label ?? 'Thời gian còn lại'}</span>
        <span
          className={`tabular-nums px-2 py-0.5 rounded-full ${
            isUrgent
              ? 'bg-rose-500/25 text-rose-300 animate-pulse'
              : isWarning
                ? 'bg-amber-500/20 text-amber-300'
                : 'bg-white/10 text-slate-200'
          }`}
        >
          {seconds}s
        </span>
      </div>
      <div className="h-2 w-full overflow-hidden rounded-full bg-white/10">
        <div
          className={`h-full rounded-full transition-[width] duration-150 ease-linear ${
            isUrgent
              ? 'bg-gradient-to-r from-rose-500 to-orange-500'
              : isWarning
                ? 'bg-gradient-to-r from-amber-400 to-orange-400'
                : 'bg-gradient-to-r from-violet-500 to-cyan-400'
          }`}
          style={{ width: `${pct}%` }}
        />
      </div>
    </div>
  );
}

/* -------------------------------------------------------------------------- */
/* 3. SecretRevealCard (Hold-to-peek privacy card for mobile party games)     */
/* -------------------------------------------------------------------------- */
export interface SecretRevealCardProps {
  title: string;
  secretText: string;
  subtitle?: string;
  accentGradient?: string;
  onPeek?: () => void;
}

export function SecretRevealCard({
  title,
  secretText,
  subtitle,
  accentGradient = 'from-rose-500 via-fuchsia-600 to-indigo-600',
  onPeek,
}: SecretRevealCardProps) {
  const [revealed, setRevealed] = useState(false);

  const startPeek = () => {
    if (!revealed) {
      setRevealed(true);
      onPeek?.();
    }
  };
  const stopPeek = () => setRevealed(false);

  return (
    <button
      type="button"
      onPointerDown={startPeek}
      onPointerUp={stopPeek}
      onPointerLeave={stopPeek}
      onPointerCancel={stopPeek}
      onKeyDown={(e) => {
        if (e.key === ' ' || e.key === 'Enter') {
          e.preventDefault();
          startPeek();
        }
      }}
      onKeyUp={stopPeek}
      className={`group relative w-full min-h-44 overflow-hidden rounded-3xl p-6 text-center shadow-xl transition-transform duration-150 select-none touch-none active:scale-[0.98] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-cyan-400 ${
        revealed
          ? `bg-gradient-to-br ${accentGradient} text-white ring-2 ring-white/40`
          : 'bg-slate-900/90 text-slate-200 ring-1 ring-white/15'
      }`}
    >
      <div className="flex flex-col items-center justify-center gap-3">
        <div className="inline-flex items-center gap-1.5 rounded-full bg-black/25 px-3 py-1 text-xs font-semibold uppercase tracking-wider">
          {revealed ? <Eye className="h-3.5 w-3.5" /> : <EyeOff className="h-3.5 w-3.5" />}
          <span>{revealed ? title : 'Thẻ bí mật — Chống nhìn lén'}</span>
        </div>

        {revealed ? (
          <>
            <p className="text-3xl font-black tracking-tight drop-shadow-sm">{secretText}</p>
            {subtitle && <p className="text-sm text-white/90">{subtitle}</p>}
          </>
        ) : (
          <>
            <p className="text-xl font-bold text-white">Nhấn giữ để xem từ khóa</p>
            <p className="text-xs text-slate-400">Thả tay ra thẻ sẽ lập tức che lại</p>
          </>
        )}
      </div>
    </button>
  );
}

/* -------------------------------------------------------------------------- */
/* 4. PlayerVoteGrid                                                          */
/* -------------------------------------------------------------------------- */
export interface VoteCandidate {
  id: string;
  name: string;
  avatarId: string;
  connected?: boolean;
  badge?: string;
  disabled?: boolean;
  voteCount?: number;
}

export interface PlayerVoteGridProps {
  candidates: VoteCandidate[];
  selectedId: string | null;
  onSelect: (id: string) => void;
  disabled?: boolean;
}

export function PlayerVoteGrid({
  candidates,
  selectedId,
  onSelect,
  disabled = false,
}: PlayerVoteGridProps) {
  return (
    <div className="grid grid-cols-2 gap-2.5">
      {candidates.map((c) => {
        const isSelected = selectedId === c.id;
        const isDisabled = disabled || c.disabled;
        return (
          <button
            key={c.id}
            type="button"
            disabled={isDisabled}
            onClick={() => onSelect(c.id)}
            className={`relative flex min-h-16 items-center gap-2.5 rounded-2xl p-3 text-left transition-all active:scale-[0.98] ${
              isSelected
                ? 'bg-rose-500/25 ring-2 ring-rose-400 shadow-lg shadow-rose-500/20'
                : 'bg-slate-900/80 ring-1 ring-white/10 hover:bg-slate-800/90'
            } ${isDisabled ? 'opacity-45 cursor-not-allowed' : 'cursor-pointer'}`}
          >
            <AvatarBadge avatarId={c.avatarId} size="sm" connected={c.connected} />
            <div className="min-w-0 flex-1">
              <p className="truncate text-sm font-bold text-white">{c.name}</p>
              {c.badge && <p className="truncate text-[11px] text-slate-300">{c.badge}</p>}
            </div>
            {c.voteCount !== undefined && c.voteCount > 0 && (
              <span className="flex h-6 min-w-6 items-center justify-center rounded-full bg-rose-500 px-1.5 text-xs font-extrabold text-white">
                {c.voteCount}
              </span>
            )}
          </button>
        );
      })}
    </div>
  );
}

/* -------------------------------------------------------------------------- */
/* 5. TouchDrawingCanvas (Mobile-optimized HTML5 Canvas with Pointer Events)  */
/* -------------------------------------------------------------------------- */
export interface CanvasStroke {
  id: string;
  color: string;
  size: number;
  points: Array<[number, number]>;
}

export interface TouchDrawingCanvasProps {
  strokes: CanvasStroke[];
  editable: boolean;
  onCommitStroke?: (stroke: CanvasStroke) => void;
  onUndo?: () => void;
  onClear?: () => void;
}

const PALETTE = [
  '#111827', // Black
  '#ef4444', // Red
  '#f97316', // Orange
  '#eab308', // Yellow
  '#22c55e', // Green
  '#06b6d4', // Cyan
  '#3b82f6', // Blue
  '#a855f7', // Purple
  '#ec4899', // Pink
  '#ffffff', // Eraser
];

const BRUSH_SIZES = [
  { label: 'Nhỏ', value: 4 },
  { label: 'Vừa', value: 8 },
  { label: 'Lớn', value: 16 },
];

export function TouchDrawingCanvas({
  strokes,
  editable,
  onCommitStroke,
  onUndo,
  onClear,
}: TouchDrawingCanvasProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const [color, setColor] = useState('#111827');
  const [size, setSize] = useState(8);
  const activeStrokeRef = useRef<CanvasStroke | null>(null);
  const [, forceTick] = useState(0);

  const renderAll = () => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const width = canvas.width;
    const height = canvas.height;
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, width, height);

    const allStrokes = activeStrokeRef.current
      ? [...strokes, activeStrokeRef.current]
      : strokes;

    const scale = width / 360;
    for (const stroke of allStrokes) {
      if (stroke.points.length === 0) continue;
      ctx.save();
      ctx.strokeStyle = stroke.color;
      ctx.fillStyle = stroke.color;
      ctx.lineWidth = stroke.size * scale;
      ctx.lineCap = 'round';
      ctx.lineJoin = 'round';

      if (stroke.points.length === 1) {
        const [x, y] = stroke.points[0]!;
        ctx.beginPath();
        ctx.arc(x * width, y * height, (stroke.size * scale) / 2, 0, Math.PI * 2);
        ctx.fill();
      } else {
        ctx.beginPath();
        const [x0, y0] = stroke.points[0]!;
        ctx.moveTo(x0 * width, y0 * height);
        for (let i = 1; i < stroke.points.length; i++) {
          const [px, py] = stroke.points[i]!;
          ctx.lineTo(px * width, py * height);
        }
        ctx.stroke();
      }
      ctx.restore();
    }
  };

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const resize = () => {
      const rect = canvas.getBoundingClientRect();
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      canvas.width = Math.max(300, Math.round(rect.width * dpr));
      canvas.height = Math.max(220, Math.round(rect.height * dpr));
      renderAll();
    };
    resize();
    const observer = new ResizeObserver(resize);
    observer.observe(canvas);
    return () => observer.disconnect();
  }, []);

  useEffect(() => {
    renderAll();
  });

  const getNormalizedPoint = (e: React.PointerEvent<HTMLCanvasElement>): [number, number] => {
    const canvas = canvasRef.current!;
    const rect = canvas.getBoundingClientRect();
    const x = Math.max(0, Math.min(1, (e.clientX - rect.left) / rect.width));
    const y = Math.max(0, Math.min(1, (e.clientY - rect.top) / rect.height));
    return [Number(x.toFixed(4)), Number(y.toFixed(4))];
  };

  const handlePointerDown = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (!editable) return;
    e.currentTarget.setPointerCapture(e.pointerId);
    const pt = getNormalizedPoint(e);
    activeStrokeRef.current = {
      id: `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
      color,
      size,
      points: [pt],
    };
    renderAll();
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (!editable || !activeStrokeRef.current) return;
    const pt = getNormalizedPoint(e);
    const pts = activeStrokeRef.current.points;
    const last = pts[pts.length - 1];
    // Thin out dense touch points for lightweight realtime payloads
    if (!last || Math.hypot(pt[0] - last[0], pt[1] - last[1]) > 0.006) {
      pts.push(pt);
      renderAll();
      // Auto-chunk long continuous strokes so guessers see progress live
      if (pts.length >= 60) {
        const finished = activeStrokeRef.current;
        onCommitStroke?.(finished);
        activeStrokeRef.current = {
          id: `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
          color,
          size,
          points: [pt],
        };
      }
    }
  };

  const handlePointerUp = () => {
    if (!editable || !activeStrokeRef.current) return;
    const finished = activeStrokeRef.current;
    activeStrokeRef.current = null;
    onCommitStroke?.(finished);
    forceTick((n) => n + 1);
  };

  return (
    <div className="flex flex-col gap-2">
      <div className="relative aspect-[4/3] w-full overflow-hidden rounded-2xl bg-white shadow-lg ring-2 ring-white/15">
        <canvas
          ref={canvasRef}
          onPointerDown={handlePointerDown}
          onPointerMove={handlePointerMove}
          onPointerUp={handlePointerUp}
          onPointerCancel={handlePointerUp}
          className={`h-full w-full block ${editable ? 'touch-none cursor-crosshair' : 'pointer-events-none'}`}
        />
      </div>

      {editable && (
        <div className="flex flex-col gap-2 rounded-2xl bg-slate-900/90 p-2.5 ring-1 ring-white/10">
          <div className="flex items-center justify-between gap-1.5 overflow-x-auto pb-0.5">
            {PALETTE.map((swatch) => {
              const active = color === swatch;
              return (
                <button
                  key={swatch}
                  type="button"
                  aria-label={swatch === '#ffffff' ? 'Tẩy trắng' : `Màu ${swatch}`}
                  onClick={() => setColor(swatch)}
                  className={`h-7 w-7 shrink-0 rounded-full border-2 transition-transform ${
                    active ? 'scale-115 border-cyan-400 ring-2 ring-cyan-400/50' : 'border-white/25'
                  }`}
                  style={{ backgroundColor: swatch }}
                />
              );
            })}
          </div>
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-1.5">
              {BRUSH_SIZES.map((b) => (
                <button
                  key={b.value}
                  type="button"
                  onClick={() => setSize(b.value)}
                  className={`flex h-9 items-center gap-1.5 rounded-xl px-2.5 text-xs font-semibold transition ${
                    size === b.value
                      ? 'bg-cyan-500 text-slate-950'
                      : 'bg-white/10 text-slate-200 hover:bg-white/15'
                  }`}
                >
                  <span
                    className="rounded-full bg-current"
                    style={{ width: Math.min(12, b.value), height: Math.min(12, b.value) }}
                  />
                  {b.label}
                </button>
              ))}
            </div>
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={onUndo}
                className="flex h-9 items-center gap-1 rounded-xl bg-white/10 px-2.5 text-xs font-semibold text-slate-200 active:scale-95"
                title="Hoàn tác nét vẽ"
              >
                <RotateCcw className="h-4 w-4" />
                <span>Lùi</span>
              </button>
              <button
                type="button"
                onClick={onClear}
                className="flex h-9 items-center gap-1 rounded-xl bg-rose-500/20 px-2.5 text-xs font-semibold text-rose-300 active:scale-95"
                title="Xóa toàn bộ"
              >
                <Trash2 className="h-4 w-4" />
                <span>Xóa</span>
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

/* -------------------------------------------------------------------------- */
/* 6. NativeModal (Built on native <dialog> per Modern Web Guidance)          */
/* -------------------------------------------------------------------------- */
export interface NativeModalProps {
  open: boolean;
  onClose: () => void;
  title: string;
  children: React.ReactNode;
}

export function NativeModal({ open, onClose, title, children }: NativeModalProps) {
  const dialogRef = useRef<HTMLDialogElement | null>(null);
  const titleId = useId();
  const pressedOutsideRef = useRef(false);

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;

    if (open && !dialog.open) {
      dialog.showModal();
    } else if (!open && dialog.open) {
      dialog.close();
    }
  }, [open]);

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;

    const handleClose = () => {
      dialog.returnValue = '';
      onClose();
    };
    dialog.addEventListener('close', handleClose);

    // Safari fallback for closedby="any" (Modern Web Guidance)
    const supportsClosedBy = 'closedBy' in HTMLDialogElement.prototype;
    const isOutside = (e: PointerEvent) => {
      const r = dialog.getBoundingClientRect();
      return e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom;
    };
    const onPointerDown = (e: PointerEvent) => {
      pressedOutsideRef.current = isOutside(e);
    };
    const onPointerUp = (e: PointerEvent) => {
      if (pressedOutsideRef.current && isOutside(e)) {
        dialog.close();
      }
      pressedOutsideRef.current = false;
    };

    if (!supportsClosedBy) {
      dialog.addEventListener('pointerdown', onPointerDown);
      dialog.addEventListener('pointerup', onPointerUp);
    }

    return () => {
      dialog.removeEventListener('close', handleClose);
      if (!supportsClosedBy) {
        dialog.removeEventListener('pointerdown', onPointerDown);
        dialog.removeEventListener('pointerup', onPointerUp);
      }
    };
  }, [onClose]);

  return (
    <dialog
      ref={dialogRef}
      aria-labelledby={titleId}
      {...({ closedby: 'any' } as Record<string, string>)}
      className="party-dialog m-auto w-[min(92vw,440px)] max-h-[85dvh] rounded-3xl border border-white/15 bg-slate-900 p-0 text-slate-100 shadow-2xl"
    >
      <div className="flex flex-col max-h-[85dvh]">
        <div className="flex items-center justify-between border-b border-white/10 px-5 py-4">
          <h1 id={titleId} className="text-lg font-extrabold text-white">
            {title}
          </h1>
          <button
            type="button"
            onClick={() => dialogRef.current?.close()}
            aria-label="Đóng hộp thoại"
            className="flex h-9 w-9 items-center justify-center rounded-xl bg-white/10 text-slate-300 hover:bg-white/20 hover:text-white"
          >
            <X className="h-5 w-5" />
          </button>
        </div>
        <div className="overflow-y-auto overscroll-contain p-5">{children}</div>
      </div>
    </dialog>
  );
}
