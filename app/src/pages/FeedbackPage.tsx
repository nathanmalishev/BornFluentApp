import { useState, type FormEvent } from 'react';
import { Capacitor } from '@capacitor/core';
import { Link } from 'react-router-dom';
import { AppShell } from '../components/AppShell';
import { Icon } from '../components/Icon';
import { languagePath } from '../lib/languages';
import {
  FEEDBACK_KIND_OPTIONS,
  FEEDBACK_MESSAGE_MAX,
  FEEDBACK_MESSAGE_MIN,
  buildFeedbackMailto,
  feedbackBody,
  feedbackCopyText,
  feedbackKind,
  feedbackSubject,
  validateFeedback,
  type FeedbackErrors,
  type FeedbackInput,
  type FeedbackKind,
} from '../lib/feedback';
import { SUPPORT_EMAIL } from '../lib/support';
import { useApp } from '../lib/store';

async function copyText(text: string): Promise<void> {
  if (typeof navigator !== 'undefined' && navigator.clipboard?.writeText) {
    await navigator.clipboard.writeText(text);
    return;
  }
  const textarea = document.createElement('textarea');
  textarea.value = text;
  textarea.setAttribute('readonly', '');
  textarea.style.position = 'fixed';
  textarea.style.opacity = '0';
  document.body.appendChild(textarea);
  textarea.select();
  try {
    const ok = typeof document.execCommand === 'function' ? document.execCommand('copy') : false;
    if (!ok) throw new Error('copy unavailable');
  } finally {
    textarea.remove();
  }
}

function openMailto(url: string): void {
  try {
    const link = document.createElement('a');
    link.href = url;
    link.rel = 'noopener';
    link.style.display = 'none';
    document.body.appendChild(link);
    link.click();
    link.remove();
  } catch {
    /* The visible "Open email app" link is the fallback. */
  }
}

export function FeedbackPage() {
  const { language, user } = useApp();
  const [kind, setKind] = useState<FeedbackKind>('feedback');
  const [message, setMessage] = useState('');
  const [email, setEmail] = useState('');
  const [errors, setErrors] = useState<FeedbackErrors>({});
  const [ready, setReady] = useState<{ mailtoUrl: string; copyText: string } | null>(null);
  const [copyStatus, setCopyStatus] = useState<'copied' | 'error' | null>(null);

  const selectedKind = feedbackKind(kind);
  const remaining = FEEDBACK_MESSAGE_MAX - message.length;

  function currentInput(): FeedbackInput {
    return {
      kind,
      message,
      email,
      language,
      username: user?.username ?? null,
      platform: Capacitor.getPlatform(),
    };
  }

  function handleKindChange(next: FeedbackKind) {
    setKind(next);
    setReady(null);
    setCopyStatus(null);
  }

  function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const nextErrors = validateFeedback({ message, email });
    setErrors(nextErrors);
    if (nextErrors.message || nextErrors.email) {
      setReady(null);
      return;
    }
    const input = currentInput();
    const mailtoUrl = buildFeedbackMailto(input);
    setReady({ mailtoUrl, copyText: feedbackCopyText(input) });
    setCopyStatus(null);
    openMailto(mailtoUrl);
  }

  async function handleCopy() {
    if (!ready) return;
    try {
      await copyText(ready.copyText);
      setCopyStatus('copied');
    } catch {
      setCopyStatus('error');
    }
  }

  return (
    <AppShell activeNav="settings">
      <div id="feedback-page" className="space-y-5 pb-6 pt-1">
        <header className="flex items-start justify-between gap-3">
          <div className="min-w-0 space-y-1">
            <p className="text-[0.68rem] font-semibold uppercase tracking-[0.2em] text-primary">
              Settings
            </p>
            <h1 id="feedback-title" className="text-[2rem] font-bold leading-tight tracking-tight">
              Send feedback
            </h1>
            <p className="max-w-xl text-sm leading-relaxed text-base-content/60">
              Tell us what could be better, report a bug, or request a feature.
            </p>
          </div>
          <Link
            id="feedback-back-link"
            to={languagePath(language, '/settings')}
            className="inline-flex min-h-11 shrink-0 items-center gap-1.5 rounded-full border border-base-300 bg-base-200/60 px-3.5 py-2 text-sm font-semibold text-base-content/80 transition-all duration-150 hover:border-primary/40 hover:bg-base-200 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary"
          >
            <Icon name="hero-arrow-left" className="size-4" />
            Settings
          </Link>
        </header>

        <form id="feedback-form" onSubmit={handleSubmit} className="space-y-4" noValidate>
          <section className="space-y-4 rounded-3xl border border-base-300/55 bg-base-200/35 p-4 shadow-[0_1px_0_0_rgb(255_255_255/0.03)_inset,0_10px_30px_-28px_rgb(0_0_0/0.7)] sm:p-5">
            <div className="space-y-2">
              <p id="feedback-kind-label" className="text-sm font-semibold tracking-tight">
                What would you like to send?
              </p>
              <div
                role="group"
                aria-labelledby="feedback-kind-label"
                className="grid gap-2 sm:grid-cols-3"
              >
                {FEEDBACK_KIND_OPTIONS.map((option) => {
                  const active = option.value === kind;
                  return (
                    <button
                      key={option.value}
                      id={`feedback-kind-${option.value}`}
                      type="button"
                      aria-pressed={active}
                      onClick={() => handleKindChange(option.value)}
                      className={`flex min-h-11 items-center gap-2.5 rounded-2xl border px-3.5 py-2.5 text-left text-sm font-semibold transition-all duration-150 active:scale-[0.99] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary ${
                        active
                          ? 'border-primary/60 bg-primary/10 text-primary shadow-sm'
                          : 'border-base-300/60 bg-base-100/45 text-base-content/70 hover:border-primary/35 hover:bg-base-200/70'
                      }`}
                    >
                      <span
                        className={`flex size-8 shrink-0 items-center justify-center rounded-xl ${
                          active ? 'bg-primary/15 text-primary' : 'bg-base-200/70 text-base-content/55'
                        }`}
                        aria-hidden="true"
                      >
                        <Icon name={option.icon} className="size-4" />
                      </span>
                      {option.label}
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="space-y-1.5">
              <label htmlFor="feedback-message" className="flex items-baseline justify-between gap-3">
                <span className="text-sm font-semibold tracking-tight">Your message</span>
                <span
                  id="feedback-message-count"
                  className={`text-[0.68rem] font-medium tabular-nums ${
                    remaining < 200 ? 'text-error' : 'text-base-content/45'
                  }`}
                >
                  {message.length}/{FEEDBACK_MESSAGE_MAX}
                </span>
              </label>
              <textarea
                id="feedback-message"
                name="message"
                rows={6}
                value={message}
                onChange={(event) => {
                  setMessage(event.target.value);
                  setErrors((prev) => ({ ...prev, message: undefined }));
                  setReady(null);
                  setCopyStatus(null);
                }}
                placeholder={selectedKind.placeholder}
                maxLength={FEEDBACK_MESSAGE_MAX}
                aria-invalid={errors.message ? 'true' : undefined}
                aria-describedby={errors.message ? 'feedback-message-error' : 'feedback-message-help'}
                className={`w-full resize-y rounded-2xl border bg-base-100/60 px-3.5 py-3 text-sm leading-relaxed outline-none transition focus:border-primary/60 focus:ring-2 focus:ring-primary/25 ${
                  errors.message ? 'border-error/70' : 'border-base-300/70'
                }`}
              />
              {errors.message ? (
                <p
                  id="feedback-message-error"
                  role="alert"
                  className="flex items-center gap-2 text-xs text-error"
                >
                  <Icon name="hero-exclamation-circle" className="size-4 shrink-0" />
                  {errors.message}
                </p>
              ) : (
                <p id="feedback-message-help" className="text-xs leading-relaxed text-base-content/50">
                  Minimum {FEEDBACK_MESSAGE_MIN} characters. Please don&apos;t include passwords or
                  sensitive account details.
                </p>
              )}
            </div>

            <div className="space-y-1.5">
              <label htmlFor="feedback-email" className="block text-sm font-semibold tracking-tight">
                Email for a reply <span className="font-normal text-base-content/45">(optional)</span>
              </label>
              <input
                id="feedback-email"
                name="email"
                type="email"
                autoComplete="email"
                inputMode="email"
                value={email}
                onChange={(event) => {
                  setEmail(event.target.value);
                  setErrors((prev) => ({ ...prev, email: undefined }));
                  setReady(null);
                  setCopyStatus(null);
                }}
                placeholder="you@example.com"
                aria-invalid={errors.email ? 'true' : undefined}
                aria-describedby={errors.email ? 'feedback-email-error' : undefined}
                className={`w-full rounded-2xl border bg-base-100/60 px-3.5 py-3 text-sm outline-none transition focus:border-primary/60 focus:ring-2 focus:ring-primary/25 ${
                  errors.email ? 'border-error/70' : 'border-base-300/70'
                }`}
              />
              {errors.email && (
                <p
                  id="feedback-email-error"
                  role="alert"
                  className="flex items-center gap-2 text-xs text-error"
                >
                  <Icon name="hero-exclamation-circle" className="size-4 shrink-0" />
                  {errors.email}
                </p>
              )}
            </div>

            <div className="rounded-2xl border border-sky-500/25 bg-sky-500/[0.06] px-3.5 py-3 text-xs leading-relaxed text-base-content/65">
              <p className="flex gap-2">
                <Icon name="hero-information-circle" className="mt-0.5 size-4 shrink-0 text-sky-600 dark:text-sky-300" />
                <span>
                  <strong className="font-semibold text-base-content">Sending opens your email app</strong>{' '}
                  with your message ready for {SUPPORT_EMAIL}. Nothing is sent until you press send in
                  your email app. We usually reply within 2 business days.
                </span>
              </p>
            </div>

            <button
              id="feedback-submit"
              type="submit"
              className="inline-flex min-h-12 w-full items-center justify-center gap-2 rounded-2xl bg-primary px-4 py-3 text-sm font-semibold text-primary-content shadow-sm transition-all duration-150 hover:brightness-110 active:scale-[0.99] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary"
            >
              <Icon name="hero-paper-airplane" className="size-5" />
              Send feedback
            </button>
          </section>
        </form>

        {ready && (
          <section
            id="feedback-ready"
            role="status"
            aria-live="polite"
            className="space-y-3 rounded-3xl border border-emerald-500/30 bg-emerald-500/[0.07] p-4 sm:p-5"
          >
            <div className="flex items-start gap-3">
              <span className="flex size-9 shrink-0 items-center justify-center rounded-2xl bg-emerald-500/15 text-emerald-700 dark:text-emerald-300">
                <Icon name="hero-check-circle" className="size-5" />
              </span>
              <div className="min-w-0">
                <p className="text-sm font-semibold tracking-tight">Your email is ready to send</p>
                <p className="mt-1 text-sm leading-relaxed text-base-content/70">
                  Your email app should be opening with the message addressed to {SUPPORT_EMAIL}. If
                  nothing opened, use the buttons below.
                </p>
              </div>
            </div>
            <div className="flex flex-wrap gap-2">
              <a
                id="feedback-open-email"
                href={ready.mailtoUrl}
                className="inline-flex min-h-10 items-center justify-center gap-1.5 rounded-full bg-primary px-3.5 py-2 text-xs font-semibold text-primary-content shadow-sm transition-all duration-150 hover:brightness-110 active:scale-[0.97] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary"
              >
                <Icon name="hero-envelope" className="size-4" />
                Open email app
              </a>
              <button
                id="feedback-copy"
                type="button"
                onClick={() => void handleCopy()}
                className="inline-flex min-h-10 items-center justify-center gap-1.5 rounded-full border border-base-300/60 bg-base-100/60 px-3.5 py-2 text-xs font-semibold text-base-content/80 transition-colors hover:border-primary/40 hover:bg-base-200"
              >
                <Icon name="hero-clipboard-document" className="size-4" />
                Copy message
              </button>
            </div>
            <div className="rounded-2xl border border-base-300/55 bg-base-100/55 px-3.5 py-3">
              <p className="text-[0.65rem] font-semibold uppercase tracking-[0.14em] text-base-content/45">
                Subject
              </p>
              <p id="feedback-ready-subject" className="mt-0.5 text-sm font-medium">
                {feedbackSubject({ kind })}
              </p>
              <p className="mt-3 whitespace-pre-wrap text-xs leading-relaxed text-base-content/65">
                {feedbackBody(currentInput())}
              </p>
            </div>
            {copyStatus && (
              <p
                id="feedback-copy-status"
                role="status"
                aria-live="polite"
                className={`text-xs font-medium ${
                  copyStatus === 'copied' ? 'text-emerald-700 dark:text-emerald-300' : 'text-error'
                }`}
              >
                {copyStatus === 'copied'
                  ? 'Message copied to clipboard.'
                  : 'Couldn’t copy automatically — select the message text above and copy it manually.'}
              </p>
            )}
          </section>
        )}

        <section className="rounded-3xl border border-base-300/55 bg-base-200/35 p-4 text-sm leading-relaxed text-base-content/70 sm:p-5">
          <h2 className="text-sm font-semibold tracking-tight text-base-content">Prefer email?</h2>
          <p className="mt-1 text-xs leading-relaxed text-base-content/55">
            You can always write to{' '}
            <a
              id="feedback-support-email"
              href={`mailto:${SUPPORT_EMAIL}`}
              className="font-medium text-primary underline underline-offset-2"
            >
              {SUPPORT_EMAIL}
            </a>
            . For account help and content reports, see the{' '}
            <Link
              to={languagePath(language, '/support')}
              className="font-medium text-primary underline underline-offset-2"
            >
              Support page
            </Link>
            .
          </p>
        </section>
      </div>
    </AppShell>
  );
}
