import { languageConfig, type LanguageCode } from './languages';
import { SUPPORT_EMAIL } from './support';

export type FeedbackKind = 'feedback' | 'feature' | 'bug';

export interface FeedbackKindOption {
  value: FeedbackKind;
  label: string;
  icon: string;
  placeholder: string;
}

export const FEEDBACK_KIND_OPTIONS: readonly FeedbackKindOption[] = [
  {
    value: 'feedback',
    label: 'Feedback',
    icon: 'hero-chat-bubble-left-right',
    placeholder: 'Share what you like, what could be better, or anything else on your mind…',
  },
  {
    value: 'feature',
    label: 'Feature request',
    icon: 'hero-light-bulb',
    placeholder: 'Describe the feature you would like and how it would help your learning…',
  },
  {
    value: 'bug',
    label: 'Bug report',
    icon: 'hero-bug-ant',
    placeholder: 'What happened, what did you expect, and what screen were you on?',
  },
];

export const FEEDBACK_MESSAGE_MIN = 5;
export const FEEDBACK_MESSAGE_MAX = 4000;

export interface FeedbackInput {
  kind: FeedbackKind;
  message: string;
  email?: string;
  language: LanguageCode;
  username?: string | null;
  platform?: string;
}

export interface FeedbackErrors {
  message?: string;
  email?: string;
}

export function feedbackKind(kind: FeedbackKind): FeedbackKindOption {
  return FEEDBACK_KIND_OPTIONS.find((option) => option.value === kind) ?? FEEDBACK_KIND_OPTIONS[0];
}

export function validateFeedback(input: { message: string; email?: string }): FeedbackErrors {
  const errors: FeedbackErrors = {};
  const message = (input.message || '').trim();
  if (message.length < FEEDBACK_MESSAGE_MIN) {
    errors.message = `Please add a little more detail (at least ${FEEDBACK_MESSAGE_MIN} characters).`;
  } else if (message.length > FEEDBACK_MESSAGE_MAX) {
    errors.message = `Please keep your message under ${FEEDBACK_MESSAGE_MAX} characters.`;
  }
  const email = (input.email || '').trim();
  if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    errors.email = 'Enter a valid email address or leave it blank.';
  }
  return errors;
}

export function feedbackSubject(input: Pick<FeedbackInput, 'kind'>): string {
  return `[${feedbackKind(input.kind).label}] BornFluent`;
}

export function feedbackBody(input: FeedbackInput): string {
  const meta = [
    `Type: ${feedbackKind(input.kind).label}`,
    `Study language: ${languageConfig(input.language).name}`,
    input.platform ? `Platform: ${input.platform}` : null,
    input.username ? `Username: ${input.username}` : null,
    input.email?.trim() ? `Reply-to: ${input.email.trim()}` : null,
  ].filter((line): line is string => line !== null);
  return `${meta.join('\n')}\n\n${input.message.trim()}`;
}

export function buildFeedbackMailto(input: FeedbackInput): string {
  const subject = feedbackSubject(input);
  const body = feedbackBody(input);
  return `mailto:${SUPPORT_EMAIL}?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(body)}`;
}

export function feedbackCopyText(input: FeedbackInput): string {
  return `To: ${SUPPORT_EMAIL}\nSubject: ${feedbackSubject(input)}\n\n${feedbackBody(input)}`;
}
