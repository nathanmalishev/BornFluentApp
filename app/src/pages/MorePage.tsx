import { Link } from 'react-router-dom';
import { AppShell } from '../components/AppShell';
import { Icon } from '../components/Icon';
import { languageConfig, languagePath, type LanguageCode } from '../lib/languages';
import { useApp } from '../lib/store';

interface MoreEntry {
  id: string;
  title: string;
  description: string;
  to: string;
  icon: string;
  accent: string;
}

interface MoreGroup {
  id: string;
  title: string;
  entries: MoreEntry[];
}

function MoreGroupSection({
  group,
  language,
}: {
  group: MoreGroup;
  language: LanguageCode;
}) {
  if (group.entries.length === 0) return null;
  return (
    <section id={`more-group-${group.id}`} className="space-y-2.5">
      <div className="flex items-baseline justify-between gap-3 px-0.5">
        <h2 className="text-xs font-semibold uppercase tracking-[0.2em] text-base-content/55">
          {group.title}
        </h2>
        <span className="text-[0.7rem] font-medium tabular-nums text-base-content/40">
          {group.entries.length}
        </span>
      </div>
      <div className="grid gap-2.5 sm:grid-cols-2">
        {group.entries.map((entry) => (
          <Link
            key={entry.id}
            id={`more-${entry.id}-link`}
            to={languagePath(language, entry.to)}
            className="group flex min-h-[4.5rem] items-center gap-3 rounded-2xl border border-base-300/70 bg-base-200/40 p-3.5 text-left transition-all duration-150 hover:-translate-y-0.5 hover:border-primary/35 hover:bg-base-200/70 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary active:scale-[0.99]"
          >
            <span
              className={`flex size-10 shrink-0 items-center justify-center rounded-2xl ${entry.accent}`}
            >
              <Icon name={entry.icon} className="size-5" />
            </span>
            <span className="min-w-0 flex-1">
              <span className="block text-sm font-semibold tracking-tight text-base-content">
                {entry.title}
              </span>
              <span className="mt-0.5 block text-xs leading-relaxed text-base-content/55">
                {entry.description}
              </span>
            </span>
            <Icon
              name="hero-chevron-right"
              className="size-4 shrink-0 text-base-content/35 transition-transform group-hover:translate-x-0.5 group-hover:text-primary"
            />
          </Link>
        ))}
      </div>
    </section>
  );
}

export function MorePage() {
  const { signedIn, language, features } = useApp();

  const listeningEntries: MoreEntry[] = [
    ...(signedIn && features.numberGames
      ? [
          {
            id: 'number-listen',
            title: 'Number listening',
            description: 'Practice hearing numbers at three difficulty levels.',
            to: '/vocab/listen/numbers',
            icon: 'hero-numbered-list',
            accent: 'bg-teal-500/15 text-teal-700 dark:text-teal-300',
          },
          {
            id: 'number-spot',
            title: 'Spot your number',
            description: 'Hear a sequence and tap when your number appears.',
            to: '/vocab/listen/numbers/spot',
            icon: 'hero-bolt',
            accent: 'bg-rose-500/15 text-rose-700 dark:text-rose-300',
          },
        ]
      : []),
    ...(signedIn && features.listeningGame
      ? [
          {
            id: 'listening-game',
            title: 'Listening game',
            description: 'Dictation practice with instant grading.',
            to: '/vocab/listen',
            icon: 'hero-language',
            accent: 'bg-sky-500/15 text-sky-700 dark:text-sky-300',
          },
        ]
      : []),
    ...(signedIn && features.toneGuesser
      ? [
          {
            id: 'tone-guess',
            title: 'Tone guesser',
            description: 'Hear a syllable and choose the right tone.',
            to: '/vocab/tone-guess',
            icon: 'hero-speaker-wave',
            accent: 'bg-violet-500/15 text-violet-700 dark:text-violet-300',
          },
        ]
      : []),
    {
      id: 'car-mode',
      title: 'Car mode',
      description: 'Hands-free vocab or story listening with large playback controls.',
      to: '/car-mode',
      icon: 'hero-truck',
      accent: 'bg-primary/15 text-primary',
    },
  ];

  const speakingEntries: MoreEntry[] = signedIn && features.assessment
    ? [
        {
          id: 'practice',
          title: 'Speaking practice',
          description: 'Record words or sentences and get pronunciation feedback.',
          to: '/practice',
          icon: 'hero-microphone',
          accent: 'bg-pink-500/15 text-pink-700 dark:text-pink-300',
        },
      ]
    : [];

  const groups: MoreGroup[] = [
    {
      id: 'listening',
      title: 'Listening',
      entries: listeningEntries,
    },
    {
      id: 'speaking',
      title: 'Speaking',
      entries: speakingEntries,
    },
    {
      id: 'vocab',
      title: 'Vocabulary',
      entries: signedIn
        ? [
            {
              id: 'daily',
              title: 'Daily challenge',
              description: 'One short mixed challenge keeps your streak alive.',
              to: '/vocab/daily',
              icon: 'hero-calendar-days',
              accent: 'bg-orange-500/15 text-orange-700 dark:text-orange-300',
            },
            {
              id: 'flashcards',
              title: 'Flashcards',
              description: 'Review due words with spaced repetition.',
              to: '/vocab/review',
              icon: 'hero-rectangle-stack',
              accent: 'bg-primary/15 text-primary',
            },
            {
              id: 'cloze',
              title: 'Cloze',
              description: 'Fill in missing words in real story sentences.',
              to: '/vocab/cloze',
              icon: 'hero-document-text',
              accent: 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300',
            },
            {
              id: 'vocab',
              title: 'My vocabulary',
              description: 'Browse, search and manage your saved words.',
              to: '/vocab',
              icon: 'hero-bookmark',
              accent: 'bg-amber-500/15 text-amber-700 dark:text-amber-300',
            },
            {
              id: 'tags',
              title: 'Tags',
              description: 'Organize saved words with tags.',
              to: '/vocab/tags',
              icon: 'hero-tag',
              accent: 'bg-violet-500/15 text-violet-700 dark:text-violet-300',
            },
          ]
        : [],
    },
    {
      id: 'community',
      title: 'Community & creation',
      entries: [
        {
          id: 'community',
          title: 'Community stories',
          description: 'Read, upvote and report stories by other learners.',
          to: '/community',
          icon: 'hero-users',
          accent: 'bg-violet-500/15 text-violet-700 dark:text-violet-300',
        },
        ...(signedIn && features.customStories
          ? [
              {
                id: 'custom',
                title: 'Create custom story',
                description: 'Generate a graded story from a prompt or your word list.',
                to: '/custom',
                icon: 'hero-sparkles',
                accent: 'bg-primary/15 text-primary',
              },
              {
                id: 'custom-stories',
                title: 'Your custom stories',
                description: 'Track generated stories and open published ones.',
                to: '/custom/stories',
                icon: 'hero-folder-open',
                accent: 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300',
              },
            ]
          : []),
      ],
    },
    {
      id: 'learn',
      title: 'Learn & help',
      entries: [
        {
          id: 'rules',
          title: `${languageConfig(language).name} rules`,
          description: 'Quick grammar, pronunciation and writing cheat sheet.',
          to: '/rules',
          icon: 'hero-academic-cap',
          accent: 'bg-sky-500/15 text-sky-700 dark:text-sky-300',
        },
        ...(signedIn
          ? [
              {
                id: 'progress',
                title: 'Progress',
                description: 'Streaks, goals and study analytics.',
                to: '/progress',
                icon: 'hero-chart-bar',
                accent: 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300',
              },
            ]
          : []),
        {
          id: 'feedback',
          title: 'Send feedback',
          description: 'Report a bug, share feedback or request a feature.',
          to: '/feedback',
          icon: 'hero-chat-bubble-left-right',
          accent: 'bg-amber-500/15 text-amber-700 dark:text-amber-300',
        },
      ],
    },
  ];

  return (
    <AppShell activeNav="library">
      <div id="more-page" className="space-y-6 pb-6 pt-1">
        <header className="space-y-3">
          <div className="flex items-start justify-between gap-3">
            <div className="min-w-0 space-y-1">
              <p className="text-[0.68rem] font-semibold uppercase tracking-[0.2em] text-primary">
                Explore
              </p>
              <h1 id="more-title" className="text-[2rem] font-bold leading-tight tracking-tight">
                More
              </h1>
              <p className="max-w-xl text-sm leading-relaxed text-base-content/60">
                Games, listening modes, vocabulary tools, community and more — all in one place.
              </p>
            </div>
            <Link
              id="more-back-link"
              to={languagePath(language, '/')}
              className="inline-flex min-h-11 shrink-0 items-center gap-1.5 rounded-full border border-base-300 bg-base-200/60 px-3.5 py-2 text-sm font-semibold text-base-content/80 transition-all duration-150 hover:border-primary/40 hover:bg-base-200 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary"
            >
              <Icon name="hero-arrow-left" className="size-4" />
              Library
            </Link>
          </div>
        </header>

        {!signedIn && (
          <Link
            id="more-sign-in-link"
            to={languagePath(language, '/users/log-in')}
            className="flex items-center gap-3 rounded-3xl border border-primary/30 bg-primary/10 p-4 transition-colors hover:border-primary/50 hover:bg-primary/15 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary"
          >
            <span className="flex size-10 shrink-0 items-center justify-center rounded-2xl bg-primary/15 text-primary">
              <Icon name="hero-user-circle" className="size-5" />
            </span>
            <span className="min-w-0 flex-1">
              <span className="block text-sm font-semibold tracking-tight">
                Sign in to unlock games & practice
              </span>
              <span className="mt-0.5 block text-xs leading-relaxed text-base-content/60">
                Flashcards, daily challenges, listening games, vocabulary tools and custom stories.
              </span>
            </span>
            <Icon name="hero-chevron-right" className="size-5 shrink-0 text-primary" />
          </Link>
        )}

        <div className="space-y-6">
          {groups.map((group) => (
            <MoreGroupSection key={group.id} group={group} language={language} />
          ))}
        </div>
      </div>
    </AppShell>
  );
}
