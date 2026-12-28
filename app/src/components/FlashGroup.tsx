import { Icon } from './Icon';
import { useApp } from '../lib/store';

/**
 * App-wide flash messages. Rendered as a centered stack near the top of the
 * viewport (inside the safe area) so it reads the same on phones and desktop
 * instead of pinning to the far top-right corner of the window.
 */
export function FlashGroup() {
  const { flash, dismissFlash } = useApp();
  return (
    <div
      id="flash-group"
      aria-live="polite"
      className="pointer-events-none fixed inset-x-0 z-50 flex flex-col items-center gap-2 px-3 sm:px-4"
      style={{ top: 'calc(var(--bf-safe-top) + 0.75rem)' }}
    >
      {flash.map((f) => (
        <div
          key={f.id}
          id={`flash-${f.kind}`}
          role="alert"
          className="bf-flash-enter pointer-events-auto w-full max-w-xl"
          onClick={() => dismissFlash(f.id)}
        >
          <div
            className={`alert w-full text-wrap shadow-lg ${
              f.kind === 'info' ? 'alert-info' : 'alert-error'
            }`}
          >
            <Icon
              name={f.kind === 'info' ? 'hero-information-circle' : 'hero-exclamation-circle'}
              className="size-5 shrink-0"
            />
            <div className="min-w-0">
              <p>{f.message}</p>
            </div>
            <div className="flex-1" />
            <button
              type="button"
              className="group self-start cursor-pointer"
              aria-label="close"
              onClick={(e) => {
                e.stopPropagation();
                dismissFlash(f.id);
              }}
            >
              <Icon name="hero-x-mark" className="size-5 opacity-40 group-hover:opacity-70" />
            </button>
          </div>
        </div>
      ))}
    </div>
  );
}
