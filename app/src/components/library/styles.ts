/**
 * Explicit Tailwind class strings for Library helpers. Kept as full literals so
 * Tailwind v4's scanner emits the utilities used on cards and category tiles.
 */

export function levelGradient(level: number | null | undefined): string {
  switch (level) {
    case 1:
      return 'from-sky-500/80 to-emerald-500/70';
    case 2:
      return 'from-emerald-500/80 to-teal-500/70';
    case 3:
      return 'from-amber-500/80 to-orange-500/70';
    case 4:
      return 'from-rose-500/80 to-pink-500/70';
    case 5:
      return 'from-violet-500/80 to-purple-500/70';
    case 6:
      return 'from-fuchsia-500/80 to-pink-500/70';
    case 7:
      return 'from-teal-500/80 to-cyan-500/70';
    case 8:
      return 'from-indigo-500/80 to-blue-500/70';
    case 9:
      return 'from-red-500/80 to-orange-500/70';
    default:
      return 'from-primary/80 to-accent/70';
  }
}

export function levelDotClass(level: number | null | undefined): string {
  switch (level) {
    case 1:
      return 'bg-sky-400';
    case 2:
      return 'bg-emerald-400';
    case 3:
      return 'bg-amber-400';
    case 4:
      return 'bg-rose-400';
    case 5:
      return 'bg-violet-400';
    case 6:
      return 'bg-fuchsia-400';
    case 7:
      return 'bg-teal-400';
    case 8:
      return 'bg-indigo-400';
    case 9:
      return 'bg-red-400';
    default:
      return 'bg-primary';
  }
}

export function matchCountLabel(count: number): string {
  return count === 1 ? '1 match' : `${count} matches`;
}

export const LIBRARY_ACTION_CLASS =
  'inline-flex min-h-11 items-center gap-1.5 rounded-full border border-base-300/70 bg-base-200/50 px-3.5 py-2 text-xs font-semibold text-base-content/75 transition-all duration-150 hover:-translate-y-0.5 hover:border-primary/40 hover:bg-base-200 hover:text-base-content active:scale-[0.97] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary';

export function filterPillClass(selected: boolean): string {
  return selected
    ? 'flex min-h-11 shrink-0 items-center gap-2 rounded-full bg-primary px-4 py-2 text-sm font-semibold text-primary-content shadow-sm transition-all duration-200'
    : 'flex min-h-11 shrink-0 items-center gap-2 rounded-full border border-base-300/70 bg-base-200/50 px-4 py-2 text-sm font-medium text-base-content/70 transition-all duration-200 hover:border-base-300 hover:bg-base-200 hover:text-base-content active:scale-95';
}

export function categoryTileClass(selected: boolean): string {
  return selected
    ? 'group flex min-w-[10.5rem] shrink-0 snap-start flex-col gap-3 rounded-2xl border border-primary/45 bg-primary/10 p-4 text-left shadow-sm transition-all duration-200 sm:min-w-0'
    : 'group flex min-w-[10.5rem] shrink-0 snap-start flex-col gap-3 rounded-2xl border border-base-300/70 bg-base-100/60 p-4 text-left transition-all duration-200 hover:-translate-y-0.5 hover:border-primary/35 hover:bg-base-200/60 hover:shadow-sm sm:min-w-0';
}

export function categoryPillClass(selected: boolean): string {
  return selected
    ? 'flex min-h-10 shrink-0 items-center rounded-full bg-primary px-3.5 py-2 text-xs font-semibold text-primary-content shadow-sm transition-all duration-200'
    : 'flex min-h-10 shrink-0 items-center rounded-full border border-base-300/70 bg-base-200/50 px-3.5 py-2 text-xs font-medium text-base-content/70 transition-all duration-200 hover:border-base-300 hover:bg-base-200 hover:text-base-content active:scale-95';
}
