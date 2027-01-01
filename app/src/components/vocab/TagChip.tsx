import { Icon } from '../Icon';

/** Deterministic tag palette keyed by tag id (port of `VocabComponents.tag_chip_class/1`;
 *  verified against backend origin/categories @ 8418da99: 8-tone palette, `rem(id, 8)`). */
const TAG_TONES = [
  'bg-violet-500/12 text-violet-700 ring-1 ring-violet-500/20 dark:text-violet-300',
  'bg-sky-500/12 text-sky-700 ring-1 ring-sky-500/20 dark:text-sky-300',
  'bg-emerald-500/12 text-emerald-700 ring-1 ring-emerald-500/20 dark:text-emerald-300',
  'bg-amber-500/12 text-amber-700 ring-1 ring-amber-500/20 dark:text-amber-300',
  'bg-rose-500/12 text-rose-700 ring-1 ring-rose-500/20 dark:text-rose-300',
  'bg-teal-500/12 text-teal-700 ring-1 ring-teal-500/20 dark:text-teal-300',
  'bg-fuchsia-500/12 text-fuchsia-700 ring-1 ring-fuchsia-500/20 dark:text-fuchsia-300',
  'bg-indigo-500/12 text-indigo-700 ring-1 ring-indigo-500/20 dark:text-indigo-300',
];

export function tagChipClass(tag: { id?: number } | number | null | undefined): string {
  const id = typeof tag === 'number' ? tag : tag?.id;
  if (typeof id !== 'number' || !Number.isInteger(id) || id < 0) return TAG_TONES[0];
  return TAG_TONES[id % TAG_TONES.length];
}

export function TagChip({
  tag,
  id,
  className = '',
  showIcon = true,
  count,
}: {
  tag: { id: number; name: string };
  id?: string;
  className?: string;
  showIcon?: boolean;
  count?: number;
}) {
  return (
    <span
      id={id}
      className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[0.68rem] font-semibold ${tagChipClass(tag)} ${className}`.trim()}
    >
      {showIcon && <Icon name="hero-tag" className="size-3" />}
      <span className="truncate max-w-[10rem]">{tag.name}</span>
      {typeof count === 'number' && (
        <span className="rounded-full bg-base-300/50 px-1.5 py-0.5 text-[0.62rem] tabular-nums">
          {count}
        </span>
      )}
    </span>
  );
}
