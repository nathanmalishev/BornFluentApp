import { Icon } from './Icon';
import { useApp } from '../lib/store';

/** Port of `<.flash_group>` / `<.flash>` from core_components.ex + layouts.ex. */
export function FlashGroup() {
  const { flash, dismissFlash } = useApp();
  return (
    <div id="flash-group" aria-live="polite">
      {flash.map((f) => (
        <div
          key={f.id}
          id={`flash-${f.kind}`}
          role="alert"
          className="toast toast-top toast-end z-50"
          onClick={() => dismissFlash(f.id)}
        >
          <div
            className={`alert w-80 sm:w-96 max-w-80 sm:max-w-96 text-wrap ${
              f.kind === 'info' ? 'alert-info' : 'alert-error'
            }`}
          >
            <Icon
              name={f.kind === 'info' ? 'hero-information-circle' : 'hero-exclamation-circle'}
              className="size-5 shrink-0"
            />
            <div>
              <p>{f.message}</p>
            </div>
            <div className="flex-1" />
            <button type="button" className="group self-start cursor-pointer" aria-label="close">
              <Icon name="hero-x-mark" className="size-5 opacity-40 group-hover:opacity-70" />
            </button>
          </div>
        </div>
      ))}
    </div>
  );
}
