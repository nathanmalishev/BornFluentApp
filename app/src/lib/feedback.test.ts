import { describe, expect, it } from 'vitest';
import {
  FEEDBACK_MESSAGE_MAX,
  buildFeedbackMailto,
  feedbackBody,
  feedbackCopyText,
  feedbackSubject,
  validateFeedback,
} from './feedback';

describe('feedback helpers', () => {
  it('validates message length and optional email', () => {
    expect(validateFeedback({ message: '' }).message).toMatch(/at least 5 characters/);
    expect(validateFeedback({ message: 'hi' }).message).toMatch(/at least 5 characters/);
    expect(validateFeedback({ message: 'Useful feedback' })).toEqual({});
    expect(validateFeedback({ message: 'x'.repeat(FEEDBACK_MESSAGE_MAX + 1) }).message).toMatch(
      /under 4000 characters/,
    );
    expect(validateFeedback({ message: 'Useful feedback', email: 'nope' }).email).toMatch(
      /valid email/,
    );
    expect(validateFeedback({ message: 'Useful feedback', email: 'a@b.co' })).toEqual({});
  });

  it('builds a contextual subject, body and mailto link', () => {
    const input = {
      kind: 'feature' as const,
      message: '  Let me schedule weekend reviews.  ',
      email: 'learner@example.com',
      language: 'ru' as const,
      username: 'demo',
      platform: 'ios',
    };

    expect(feedbackSubject(input)).toBe('[Feature request] BornFluent');
    expect(feedbackBody(input)).toBe(
      [
        'Type: Feature request',
        'Study language: Russian',
        'Platform: ios',
        'Username: demo',
        'Reply-to: learner@example.com',
        '',
        'Let me schedule weekend reviews.',
      ].join('\n'),
    );

    const mailto = buildFeedbackMailto(input);
    expect(mailto.startsWith('mailto:support@bornfluent.app?subject=')).toBe(true);
    expect(decodeURIComponent(mailto)).toContain('subject=[Feature request] BornFluent');
    expect(decodeURIComponent(mailto)).toContain('Let me schedule weekend reviews.');
    expect(feedbackCopyText(input)).toContain('To: support@bornfluent.app');
    expect(feedbackCopyText(input)).toContain('Subject: [Feature request] BornFluent');
  });

  it('omits empty optional metadata lines', () => {
    const body = feedbackBody({
      kind: 'bug',
      message: 'The audio stopped.',
      language: 'zh',
    });
    expect(body).toBe('Type: Bug report\nStudy language: Chinese\n\nThe audio stopped.');
  });

  it('reports Spanish as the study language', () => {
    const body = feedbackBody({
      kind: 'feedback',
      message: 'Me gusta mucho.',
      language: 'es',
    });
    expect(body).toBe('Type: Feedback\nStudy language: Spanish\n\nMe gusta mucho.');
  });
});
