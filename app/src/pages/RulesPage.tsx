import { Link } from 'react-router-dom';
import { AppShell } from '../components/AppShell';
import { Icon } from '../components/Icon';
import { languagePath } from '../lib/languages';
import { ruleAnchorId, rulesForLanguage } from '../lib/rules';
import type {
  LanguageRulesDoc,
  RuleBlock,
  RuleCalloutTone,
  RuleExample,
  RulePattern,
  RuleSection,
} from '../lib/rules/types';
import { useApp } from '../lib/store';

const CALLOUT_STYLES: Record<
  RuleCalloutTone,
  { container: string; icon: string; iconWrap: string }
> = {
  tip: {
    container: 'border-emerald-500/30 bg-emerald-500/[0.07]',
    icon: 'hero-light-bulb',
    iconWrap: 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300',
  },
  warn: {
    container: 'border-amber-500/35 bg-amber-500/[0.08]',
    icon: 'hero-exclamation-triangle',
    iconWrap: 'bg-amber-500/15 text-amber-700 dark:text-amber-300',
  },
  exception: {
    container: 'border-rose-500/30 bg-rose-500/[0.07]',
    icon: 'hero-no-symbol',
    iconWrap: 'bg-rose-500/15 text-rose-700 dark:text-rose-300',
  },
  note: {
    container: 'border-sky-500/30 bg-sky-500/[0.06]',
    icon: 'hero-information-circle',
    iconWrap: 'bg-sky-500/15 text-sky-700 dark:text-sky-300',
  },
};

/** Tiny inline formatter: renders **bold** and `code` spans without HTML. */
function InlineText({ text }: { text: string }) {
  const parts = text.split(/(\*\*[^*]+\*\*|`[^`]+`)/g).filter(Boolean);
  return (
    <>
      {parts.map((part, index) => {
        if (part.startsWith('**') && part.endsWith('**')) {
          return (
            <strong key={index} className="font-semibold text-base-content">
              {part.slice(2, -2)}
            </strong>
          );
        }
        if (part.startsWith('`') && part.endsWith('`')) {
          return (
            <code
              key={index}
              className="rounded bg-base-300/55 px-1 py-0.5 font-mono text-[0.86em] text-base-content/85"
            >
              {part.slice(1, -1)}
            </code>
          );
        }
        return <span key={index}>{part}</span>;
      })}
    </>
  );
}

function ExampleItem({
  example,
  language,
}: {
  example: RuleExample;
  language: LanguageRulesDoc['code'];
}) {
  return (
    <div className="rounded-2xl border border-base-300/55 bg-base-100/55 px-3.5 py-3">
      <div className="flex flex-wrap items-baseline gap-x-2.5 gap-y-1">
        <span
          lang={language === 'zh' ? 'zh-CN' : 'ru'}
          className={
            language === 'zh'
              ? 'font-cjk text-[1.3rem] font-semibold leading-snug tracking-tight'
              : 'text-base font-semibold leading-snug'
          }
        >
          {example.native}
        </span>
        {example.reading && (
          <span className="text-sm font-medium text-primary">{example.reading}</span>
        )}
      </div>
      {example.meaning && (
        <p className="mt-1 text-sm leading-relaxed text-base-content/65">{example.meaning}</p>
      )}
      {example.note && (
        <p className="mt-1 text-xs leading-relaxed text-base-content/50">{example.note}</p>
      )}
    </div>
  );
}

function PatternCard({
  item,
  language,
}: {
  item: RulePattern;
  language: LanguageRulesDoc['code'];
}) {
  return (
    <div className="rounded-2xl border border-primary/20 bg-primary/[0.045] px-3.5 py-3.5">
      <div className="flex flex-wrap items-baseline gap-x-2.5 gap-y-1">
        <code className="inline-block rounded-lg bg-primary/12 px-2 py-1 font-mono text-[0.76rem] font-semibold leading-snug text-primary sm:text-xs">
          {item.pattern}
        </code>
      </div>
      <p className="mt-2 text-sm leading-relaxed text-base-content/70">
        <InlineText text={item.gloss} />
      </p>
      {item.examples && item.examples.length > 0 && (
        <div className="mt-3 grid gap-2 sm:grid-cols-2">
          {item.examples.map((example, index) => (
            <ExampleItem key={index} example={example} language={language} />
          ))}
        </div>
      )}
    </div>
  );
}

function RuleTable({ block }: { block: Extract<RuleBlock, { kind: 'table' }> }) {
  const widthClass =
    block.columns.length >= 6
      ? 'min-w-[44rem]'
      : block.columns.length >= 4
        ? 'min-w-[34rem]'
        : block.columns.length === 3
          ? 'min-w-[26rem]'
          : 'min-w-[19rem]';
  return (
    <div className="overflow-hidden rounded-2xl border border-base-300/55 bg-base-100/45">
      <div className="overflow-x-auto">
        <table className={`w-full ${widthClass} text-left text-sm`}>
          <thead className="bg-base-200/60 text-[0.66rem] uppercase tracking-[0.13em] text-base-content/50">
            <tr>
              {block.columns.map((column, index) => (
                <th key={index} scope="col" className="px-3.5 py-2.5 font-semibold">
                  <InlineText text={column} />
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {block.rows.map((row, rowIndex) => (
              <tr key={rowIndex} className="border-t border-base-300/45">
                {row.map((cell, cellIndex) => (
                  <td
                    key={cellIndex}
                    className={`px-3.5 py-2.5 align-top leading-relaxed ${
                      cellIndex === 0
                        ? 'font-medium text-base-content/85'
                        : 'text-base-content/70'
                    }`}
                  >
                    <InlineText text={cell} />
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {block.note && (
        <p className="border-t border-base-300/45 bg-base-200/25 px-3.5 py-2.5 text-xs leading-relaxed text-base-content/55">
          <InlineText text={block.note} />
        </p>
      )}
    </div>
  );
}

function RuleBlockView({
  block,
  language,
}: {
  block: RuleBlock;
  language: LanguageRulesDoc['code'];
}) {
  switch (block.kind) {
    case 'paragraph':
      return (
        <p className="text-sm leading-relaxed text-base-content/75">
          <InlineText text={block.text} />
        </p>
      );
    case 'list':
      return (
        <ul className="space-y-2.5">
          {block.items.map((item, index) => (
            <li key={index} className="flex gap-2.5 text-sm leading-relaxed text-base-content/75">
              <span
                className="mt-[0.55rem] size-1.5 shrink-0 rounded-full bg-primary/70"
                aria-hidden="true"
              />
              <span>
                <InlineText text={item} />
              </span>
            </li>
          ))}
        </ul>
      );
    case 'table':
      return <RuleTable block={block} />;
    case 'examples':
      return (
        <div className="grid gap-2.5 sm:grid-cols-2">
          {block.items.map((example, index) => (
            <ExampleItem key={index} example={example} language={language} />
          ))}
        </div>
      );
    case 'patterns':
      return (
        <div className="space-y-3">
          {block.items.map((item, index) => (
            <PatternCard key={index} item={item} language={language} />
          ))}
        </div>
      );
    case 'callout': {
      const style = CALLOUT_STYLES[block.tone];
      return (
        <aside className={`flex gap-3 rounded-2xl border px-4 py-3.5 ${style.container}`}>
          <span
            className={`mt-0.5 flex size-8 shrink-0 items-center justify-center rounded-xl ${style.iconWrap}`}
            aria-hidden="true"
          >
            <Icon name={style.icon} className="size-4" />
          </span>
          <div className="min-w-0">
            <p className="text-sm font-semibold tracking-tight text-base-content">{block.title}</p>
            <p className="mt-1 text-sm leading-relaxed text-base-content/75">
              <InlineText text={block.text} />
            </p>
          </div>
        </aside>
      );
    }
  }
}

function RuleSectionView({
  section,
  index,
  language,
}: {
  section: RuleSection;
  index: number;
  language: LanguageRulesDoc['code'];
}) {
  return (
    <section
      id={ruleAnchorId(section.id)}
      className="scroll-mt-6 space-y-3.5"
      aria-labelledby={`rule-title-${section.id}`}
    >
      <div className="flex items-start gap-3 px-0.5">
        <span className="flex size-11 shrink-0 items-center justify-center rounded-2xl bg-primary/12 text-primary">
          <Icon name={section.icon} className="size-[1.3rem]" />
        </span>
        <div className="min-w-0 pt-0.5">
          <div className="flex items-baseline gap-2">
            <span className="text-[0.65rem] font-semibold tabular-nums uppercase tracking-[0.16em] text-base-content/40">
              {String(index + 1).padStart(2, '0')}
            </span>
            <h2
              id={`rule-title-${section.id}`}
              className="text-xl font-semibold tracking-tight sm:text-[1.35rem]"
            >
              {section.title}
            </h2>
          </div>
          <p className="mt-1 text-sm leading-relaxed text-base-content/60">{section.summary}</p>
        </div>
      </div>

      <div className="space-y-3.5 rounded-3xl border border-base-300/55 bg-base-200/35 p-4 shadow-[0_1px_0_0_rgb(255_255_255/0.03)_inset,0_10px_30px_-28px_rgb(0_0_0/0.7)] sm:p-5">
        {section.blocks.map((block, blockIndex) => (
          <RuleBlockView key={blockIndex} block={block} language={language} />
        ))}
      </div>
    </section>
  );
}

export function RulesPage() {
  const { language } = useApp();
  const doc = rulesForLanguage(language);
  const factsClass =
    doc.quickFacts.length === 5
      ? 'grid-cols-2 sm:grid-cols-3 md:grid-cols-5'
      : 'grid-cols-2 sm:grid-cols-4';

  return (
    <AppShell activeNav="library">
      <div id="rules-page" className="space-y-6 pb-6 pt-1">
        <header className="space-y-3">
          <div className="flex items-start justify-between gap-3">
            <div className="min-w-0 space-y-1">
              <p className="text-[0.68rem] font-semibold uppercase tracking-[0.2em] text-primary">
                Cheat sheet
              </p>
              <h1
                id="rules-title"
                className="text-[2rem] font-bold leading-tight tracking-tight"
              >
                {doc.title}
              </h1>
              <p className="max-w-xl text-sm leading-relaxed text-base-content/60">
                {doc.subtitle}
              </p>
            </div>
            <Link
              id="rules-back-link"
              to={languagePath(language, '/')}
              className="inline-flex min-h-11 shrink-0 items-center gap-1.5 rounded-full border border-base-300 bg-base-200/60 px-3.5 py-2 text-sm font-semibold text-base-content/80 transition-all duration-150 hover:border-primary/40 hover:bg-base-200 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary"
            >
              <Icon name="hero-arrow-left" className="size-4" />
              Library
            </Link>
          </div>
          <p className="font-cjk text-sm font-medium tracking-wide text-base-content/45">
            {doc.nativeTagline}
          </p>
        </header>

        <section aria-label="Quick facts" className={`grid gap-2.5 ${factsClass}`}>
          {doc.quickFacts.map((fact, index) => (
            <div
              key={fact.label}
              className={`rounded-2xl border border-base-300/55 bg-base-200/45 px-3 py-2.5 ${
                doc.quickFacts.length === 5 && index === doc.quickFacts.length - 1
                  ? 'col-span-2 sm:col-span-2 md:col-span-1'
                  : ''
              }`}
            >
              <p className="text-[0.62rem] font-semibold uppercase tracking-[0.14em] text-base-content/45">
                {fact.label}
              </p>
              <p className="mt-1 text-sm font-semibold leading-snug tracking-tight">
                {fact.value}
              </p>
            </div>
          ))}
        </section>

        <nav id="rules-toc" aria-label="Jump to a rule topic" className="space-y-2">
          <div className="flex items-baseline justify-between gap-3 px-0.5">
            <p className="text-[0.68rem] font-semibold uppercase tracking-[0.16em] text-base-content/45">
              Jump to
            </p>
            <p className="text-xs text-base-content/40">{doc.sections.length} topics</p>
          </div>
          <div className="-mx-1 flex gap-2 overflow-x-auto px-1 pb-1 [-ms-overflow-style:none] [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
            {doc.sections.map((section) => (
              <a
                key={section.id}
                href={`#${ruleAnchorId(section.id)}`}
                data-rule-topic={section.id}
                className="inline-flex shrink-0 items-center gap-1.5 rounded-full border border-base-300/60 bg-base-200/50 px-3 py-1.5 text-xs font-medium text-base-content/70 transition-colors hover:border-primary/40 hover:bg-primary/10 hover:text-primary focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary"
              >
                <Icon name={section.icon} className="size-3.5" />
                {section.shortTitle}
              </a>
            ))}
          </div>
        </nav>

        <div className="space-y-9">
          {doc.sections.map((section, index) => (
            <RuleSectionView
              key={section.id}
              section={section}
              index={index}
              language={language}
            />
          ))}
        </div>

        <div className="flex justify-center pt-1">
          <a
            href="#rules-page"
            className="inline-flex min-h-10 items-center gap-1.5 rounded-full border border-base-300/60 bg-base-200/50 px-4 py-2 text-xs font-semibold text-base-content/65 transition-colors hover:border-primary/40 hover:bg-base-200 hover:text-base-content focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary"
          >
            <Icon name="hero-arrow-up" className="size-3.5" />
            Back to top
          </a>
        </div>
      </div>
    </AppShell>
  );
}
