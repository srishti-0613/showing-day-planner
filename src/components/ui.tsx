import type { ReactNode } from 'react';
import { RATING_LABEL, type Rating } from '@/lib/recommend';

export const RATING_STYLES: Record<Rating, { chip: string; bar: string; dot: string }> = {
  great: { chip: 'bg-emerald-100 text-emerald-800 ring-emerald-600/20', bar: 'bg-emerald-500', dot: 'bg-emerald-500' },
  good: { chip: 'bg-lime-100 text-lime-800 ring-lime-600/20', bar: 'bg-lime-500', dot: 'bg-lime-500' },
  fair: { chip: 'bg-amber-100 text-amber-800 ring-amber-600/20', bar: 'bg-amber-500', dot: 'bg-amber-500' },
  poor: { chip: 'bg-red-100 text-red-800 ring-red-600/20', bar: 'bg-red-500', dot: 'bg-red-500' },
};

export function RatingChip({ rating, score }: { rating: Rating; score?: number }) {
  return (
    <span
      className={`inline-flex shrink-0 items-center gap-1 rounded-full px-2.5 py-0.5 text-xs font-semibold ring-1 ring-inset ${RATING_STYLES[rating].chip}`}
    >
      {RATING_LABEL[rating]}
      {score !== undefined && <span className="font-normal opacity-70">{score}</span>}
    </span>
  );
}

export function Card({ children, className = '' }: { children: ReactNode; className?: string }) {
  return <div className={`rounded-2xl bg-white shadow-sm ring-1 ring-stone-200 ${className}`}>{children}</div>;
}

export function Notice({
  tone,
  title,
  children,
  action,
}: {
  tone: 'error' | 'warning' | 'info';
  title: string;
  children?: ReactNode;
  action?: ReactNode;
}) {
  const styles = {
    error: 'bg-red-50 ring-red-200 text-red-900',
    warning: 'bg-amber-50 ring-amber-200 text-amber-900',
    info: 'bg-stone-50 ring-stone-200 text-stone-800',
  }[tone];
  const icon = { error: '⚠️', warning: '⏳', info: 'ℹ️' }[tone];
  return (
    <div role={tone === 'error' ? 'alert' : 'status'} className={`rounded-2xl p-4 ring-1 ${styles}`}>
      <div className="flex gap-3">
        <span aria-hidden className="text-lg leading-6">
          {icon}
        </span>
        <div className="min-w-0 flex-1">
          <p className="font-semibold">{title}</p>
          {children && <div className="mt-1 text-sm opacity-90">{children}</div>}
          {action && <div className="mt-3">{action}</div>}
        </div>
      </div>
    </div>
  );
}

export function Button({
  children,
  variant = 'primary',
  className = '',
  ...props
}: React.ButtonHTMLAttributes<HTMLButtonElement> & { variant?: 'primary' | 'secondary' | 'ghost' }) {
  const styles = {
    primary: 'bg-stone-900 text-white hover:bg-stone-800 disabled:bg-stone-400',
    secondary: 'bg-white text-stone-900 ring-1 ring-stone-300 hover:bg-stone-50',
    ghost: 'text-stone-600 hover:bg-stone-100',
  }[variant];
  return (
    <button
      type="button"
      className={`inline-flex min-h-11 items-center justify-center gap-2 rounded-xl px-4 text-sm font-semibold transition focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-gold-500 disabled:cursor-not-allowed ${styles} ${className}`}
      {...props}
    >
      {children}
    </button>
  );
}

export function Skeleton({ className = '' }: { className?: string }) {
  return <div className={`animate-pulse rounded-xl bg-stone-200 ${className}`} />;
}

/** "just now", "12 min ago", "3 hours ago" */
export function timeAgo(iso: string, now = Date.now()): string {
  const mins = Math.max(0, Math.round((now - Date.parse(iso)) / 60000));
  if (mins < 1) return 'just now';
  if (mins < 60) return `${mins} min ago`;
  const hours = Math.round(mins / 60);
  return `${hours} hour${hours === 1 ? '' : 's'} ago`;
}
