import { useState } from 'react';
import { Navigate, useNavigate } from 'react-router-dom';
import { Brand } from '../components/Brand';
import { Icon } from '../components/Icon';
import { useApp } from '../lib/store';
import {
  languageHomePath,
  supportedLanguages,
  type LanguageCode,
} from '../lib/languages';

/**
 * First-run study-language chooser (`/welcome`). Mirrors
 * `WelcomeController` + `welcome_html/new.html.heex` from the reference app.
 * No app shell nav/footer; the choice is remembered on this device.
 */
export function WelcomePage() {
  const { languageChosen, preferredLanguage, setLanguage } = useApp();
  const navigate = useNavigate();
  const [error, setError] = useState<string | null>(null);

  if (languageChosen) {
    return <Navigate to={languageHomePath(preferredLanguage)} replace />;
  }

  function choose(code: LanguageCode) {
    setLanguage(code);
    navigate(languageHomePath(code), { replace: true });
  }

  const options = supportedLanguages().map((config) => ({
    code: config.code,
    native: config.nativeName,
    name: config.name.toUpperCase(),
    detail: config.ui.languageCard.detail,
  }));

  return (
    <div className="app-top-safe min-h-dvh bg-base-100 text-base-content">
      <main className="mx-auto flex min-h-dvh w-full max-w-md flex-1 flex-col justify-center px-5 py-10 sm:px-6">
        <div id="welcome-page" className="space-y-8">
          <header className="space-y-3 text-center">
            <Brand id="welcome-brand" size="lg" className="mx-auto" tagline={false} />
            <div className="space-y-1.5">
              <p className="text-[0.68rem] font-semibold uppercase tracking-[0.2em] text-primary">
                Welcome
              </p>
              <h1 className="text-2xl font-semibold tracking-tight sm:text-3xl">
                Which language do you want to study?
              </h1>
              <p className="mx-auto max-w-xs text-sm leading-relaxed text-base-content/55">
                Pick one to get started. You can change this later in Settings after signing in.
              </p>
            </div>
          </header>

          <form
            id="welcome-language-form"
            action="/welcome"
            method="post"
            className="space-y-3"
            onSubmit={(event) => {
              event.preventDefault();
            }}
          >
            {options.map((option) => (
              <button
                key={option.code}
                type="button"
                name="language"
                value={option.code}
                id={`welcome-language-${option.code}`}
                onClick={() => choose(option.code)}
                className="group flex w-full items-center gap-4 rounded-3xl border border-base-300/60 bg-base-200/45 p-4 text-left shadow-[0_1px_0_0_rgb(255_255_255/0.03)_inset,0_10px_30px_-24px_rgb(0_0_0/0.7)] transition-all duration-150 hover:border-primary/45 hover:bg-base-200 active:scale-[0.99] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary"
              >
                <span
                  className="flex size-14 shrink-0 items-center justify-center rounded-2xl bg-primary/12 text-xl font-semibold text-primary transition-transform duration-150 group-hover:scale-105"
                  aria-hidden="true"
                >
                  {Array.from(option.native)[0]}
                </span>
                <span className="min-w-0 flex-1">
                  <span className="flex flex-wrap items-baseline gap-x-2 gap-y-0.5">
                    <span className="text-lg font-semibold leading-tight text-base-content">
                      {option.native}
                    </span>
                    <span className="text-[0.7rem] font-semibold uppercase tracking-[0.14em] text-base-content/45">
                      {option.name}
                    </span>
                  </span>
                  <span className="mt-1 block text-xs leading-relaxed text-base-content/55">
                    {option.detail}
                  </span>
                </span>
                <Icon
                  name="hero-arrow-right"
                  className="size-5 shrink-0 text-base-content/30 transition-all duration-150 group-hover:translate-x-0.5 group-hover:text-primary"
                />
              </button>
            ))}
          </form>

          {error && (
            <p role="alert" className="text-center text-sm text-error">
              {error}
            </p>
          )}
          <p className="text-center text-[0.7rem] leading-relaxed text-base-content/45">
            Your choice is remembered on this device.
          </p>
        </div>
      </main>
    </div>
  );
}
