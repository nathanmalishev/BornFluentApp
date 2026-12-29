import { useState, type FormEvent } from 'react';
import { Icon } from '../Icon';
import { useApp } from '../../lib/store';
import { languagePath } from '../../lib/languages';

/** Port of the `custom-terms-gate` section from custom_story_live.ex. */
export function CustomTermsGate({ onAccepted }: { onAccepted: () => void }) {
  const { pushFlash, language } = useApp();
  const [checked, setChecked] = useState(false);

  function onSubmit(e: FormEvent) {
    e.preventDefault();
    if (!checked) {
      pushFlash('error', 'You must agree to the Terms of Service to continue.');
      return;
    }
    onAccepted();
    pushFlash('info', 'Terms of Service accepted.');
  }

  return (
    <section
      id="custom-terms-gate"
      className="rounded-3xl border border-primary/25 bg-gradient-to-br from-primary/10 via-base-200/60 to-base-200/40 p-4 shadow-sm sm:p-5"
    >
      <div className="flex items-start gap-3">
        <span className="flex size-10 shrink-0 items-center justify-center rounded-xl bg-primary/15 text-primary">
          <Icon name="hero-document-text" className="size-5" />
        </span>
        <div className="min-w-0 space-y-1">
          <h2 className="text-base font-semibold tracking-tight">
            Before you generate a custom story
          </h2>
          <p className="text-sm leading-relaxed text-base-content/70">
            Custom stories are generated with third-party AI services and shared to the community
            gallery. Please review and accept the custom-story Terms of Service first.
          </p>
        </div>
      </div>

      <ul className="mt-4 space-y-1.5 pl-5 text-xs leading-relaxed text-base-content/65 list-disc">
        <li>Do not include personal, private, or sensitive information in a word list.</li>
        <li>Stories are AI-generated and automatically checked, not human-reviewed.</li>
        <li>
          Submitted requests and resulting stories are stored and shown in the community gallery.
        </li>
      </ul>

      <form
        id="custom-terms-form"
        onSubmit={onSubmit}
        noValidate
        className="mt-4 space-y-3 border-t border-base-300/60 pt-4"
      >
        <label className="flex cursor-pointer items-start gap-2.5 text-sm leading-relaxed text-base-content/80">
          <input
            type="checkbox"
            id="custom-terms-checkbox"
            name="terms_accepted"
            value="true"
            checked={checked}
            onChange={(e) => setChecked(e.target.checked)}
            className="mt-0.5 size-4 shrink-0 accent-primary"
          />
          <span>
            I have read and agree to the{' '}
            <a
              id="custom-terms-link"
              href={languagePath(language, '/terms#custom-stories')}
              target="_blank"
              rel="noopener"
              className="font-semibold text-primary underline underline-offset-2 hover:text-primary/80"
            >
              Terms of Service, including the custom and community-generated story terms
            </a>
            .
          </span>
        </label>

        <button
          type="submit"
          id="custom-terms-accept"
          className="inline-flex min-h-11 w-full items-center justify-center gap-2 rounded-full bg-primary px-4 py-2.5 text-sm font-semibold text-primary-content shadow-sm transition-transform duration-150 hover:brightness-105 active:scale-95 sm:w-auto"
        >
          <Icon name="hero-check" className="size-4" />
          Agree and continue
        </button>
      </form>
    </section>
  );
}
