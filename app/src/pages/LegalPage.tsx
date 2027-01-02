import { type ReactNode } from 'react';
import { Link } from 'react-router-dom';
import { useApp } from '../lib/store';
import { languageConfig, languagePath, type LanguageCode } from '../lib/languages';
import { AppShell } from '../components/AppShell';
import { DATA_DELETION_URL, SUPPORT_EMAIL } from '../lib/support';

const TERMS_VERSION = 'custom-stories-v1';

function effectiveDate(): string {
  try {
    return new Intl.DateTimeFormat('en-US', { month: 'long', day: 'numeric', year: 'numeric' }).format(new Date());
  } catch {
    return new Date().toDateString();
  }
}


function LegalLink({
  to,
  id,
  className,
  children,
}: {
  to: string;
  id?: string;
  className?: string;
  children: ReactNode;
}) {
  const { language } = useApp();
  return (
    <Link id={id} to={languagePath(language, to)} className={className}>
      {children}
    </Link>
  );
}

export function LegalPage({
  kind,
}: {
  kind: 'privacy' | 'terms' | 'support' | 'data-deletion' | 'attribution' | 'license';
}) {
  const date = effectiveDate();
  return (
    <AppShell>
      {kind === 'privacy' ? (
        <Privacy date={date} />
      ) : kind === 'terms' ? (
        <Terms date={date} />
      ) : kind === 'support' ? (
        <Support />
      ) : kind === 'attribution' ? (
        <Attribution date={date} />
      ) : kind === 'license' ? (
        <SourceLicense date={date} />
      ) : (
        <DataDeletion />
      )}
    </AppShell>
  );
}

function Attribution({ date }: { date: string }) {
  return (
    <article id="attribution-page" className="space-y-6 py-2">
      <header className="space-y-1">
        <p className="text-xs font-semibold uppercase tracking-[0.18em] text-primary">Legal</p>
        <h1 className="text-2xl font-semibold tracking-tight">Content Attribution</h1>
        <p className="text-xs text-base-content/55">Last updated: {date}</p>
      </header>

      <section className="space-y-3 text-sm leading-relaxed text-base-content/80">
        <h2 className="text-base font-semibold text-base-content">
          Chinese vocabulary and stories
        </h2>
        <p>
          HSK 3.0 terms, pinyin, POS, traditional forms, and variants: ivankra/hsk30 (MIT
          license). English definitions: CC-CEDICT (CC BY-SA 4.0 — attribution, link to
          license, indication of changes, share-alike). Frequency ranks:
          drkameleon/complete-hsk-vocabulary (MIT).
        </p>

        <h2 className="text-base font-semibold text-base-content">
          Russian vocabulary and stories
        </h2>
        <p>
          The bundled Russian starter dictionary is an original curated development fixture
          (licensed with the app). Production Russian dictionary data is intended to derive from OpenRussian /
          Wiktionary / Kaikki (CC BY-SA 4.0) with permissive frequency lists (Leipzig CC BY
          4.0, Leeds CC BY 2.5, DetCorpus CC0). Morphology tooling: pymorphy3 and Natasha
          (MIT); accentuation: RUAccent (MIT). Full notices are bundled in
          content/ru/ATTRIBUTION.md.
        </p>

        <h2 className="text-base font-semibold text-base-content">
          Spanish vocabulary and stories
        </h2>
        <p id="attribution-spanish">
          The bundled Spanish starter dictionary and seed stories are original curated
          development content; frequency ranks are derived from the hermitdave/FrequencyWords
          Spanish list (MIT). Audio is synthesized with Azure AI{' '}
          <span className="whitespace-nowrap">Speech Spanish neural voices</span>. Full notices
          live in priv/data/es/ATTRIBUTION.md; the bundled copy is content/es/ATTRIBUTION.md.
        </p>

        <h2 className="text-base font-semibold text-base-content">
          French vocabulary and stories
        </h2>
        <p id="attribution-french">
          The bundled French starter dictionary and seed stories are original curated
          development content; frequency ranks use a deterministic curated fixture ordering with
          no external frequency corpus bundled. Audio is synthesized with Azure AI{' '}
          <span className="whitespace-nowrap">Speech French neural voices</span>:
          fr-FR-DeniseNeural is the pinned default female voice for word and number clips, and
          story narration and character voices use fr-FR-DeniseNeural, fr-FR-EloiseNeural, and
          fr-FR-HenriNeural. Full notices live in priv/data/fr/ATTRIBUTION.md; the bundled copy is
          content/fr/ATTRIBUTION.md.
        </p>

        <h2 className="text-base font-semibold text-base-content">
          Audio, artwork, and generation tooling
        </h2>
        <p>
          Story and word audio is synthesized with Azure AI Speech neural voices under the
          app operator&apos;s Azure account. Story generation and verification use DeepSeek
          models. Story text, SVG cover artwork, and generated audio are original BornFluent
          content created under the operator&apos;s accounts and distributed with the app;
          no third-party non-free recordings or artwork are bundled.
        </p>

        <h2 className="text-base font-semibold text-base-content">Fonts and app code</h2>
        <p>
          Inter (Copyright 2016 The Inter Project Authors) and Noto Sans SC (Copyright
          Google Inc.) are bundled under the SIL Open Font License 1.1. App source code and
          original scripts are source-available under the{' '}
          <LegalLink to="/license" className="font-medium text-primary underline underline-offset-2">
            BornFluent Source-Available License
          </LegalLink>
          : personal, non-commercial use only; commercial use, redistribution, paid or hosted
          third-party services, clones, and app-store distribution require written permission.
          The BornFluent name and logo are trademarks. Full third-party notices, including
          Apache-2.0 dependencies, are in ASSET_LICENSES.md in the source repository.
        </p>

        <h2 className="text-base font-semibold text-base-content">License links</h2>
        <p>
          MIT:{' '}
          <a
            href="https://opensource.org/license/mit"
            className="font-medium text-primary underline underline-offset-2"
          >
            opensource.org/license/mit
          </a>{' '}
          · CC BY-SA 4.0:{' '}
          <a
            href="https://creativecommons.org/licenses/by-sa/4.0/"
            className="font-medium text-primary underline underline-offset-2"
          >
            creativecommons.org/licenses/by-sa/4.0/
          </a>{' '}
          · CC BY 4.0:{' '}
          <a
            href="https://creativecommons.org/licenses/by/4.0/"
            className="font-medium text-primary underline underline-offset-2"
          >
            creativecommons.org/licenses/by/4.0/
          </a>{' '}
          · CC BY 2.5:{' '}
          <a
            href="https://creativecommons.org/licenses/by/2.5/"
            className="font-medium text-primary underline underline-offset-2"
          >
            creativecommons.org/licenses/by/2.5/
          </a>{' '}
          · CC0:{' '}
          <a
            href="https://creativecommons.org/publicdomain/zero/1.0/"
            className="font-medium text-primary underline underline-offset-2"
          >
            creativecommons.org/publicdomain/zero/1.0/
          </a>{' '}
          · SIL OFL 1.1:{' '}
          <a
            href="https://openfontlicense.org/open-font-license-official-text/"
            className="font-medium text-primary underline underline-offset-2"
          >
            openfontlicense.org
          </a>{' '}
          · Apache-2.0:{' '}
          <a
            href="https://www.apache.org/licenses/LICENSE-2.0"
            className="font-medium text-primary underline underline-offset-2"
          >
            apache.org/licenses/LICENSE-2.0
          </a>
        </p>
      </section>
    </article>
  );
}

function SourceLicense({ date }: { date: string }) {
  return (
    <article id="license-page" className="space-y-6 py-2">
      <header className="space-y-1">
        <p className="text-xs font-semibold uppercase tracking-[0.18em] text-primary">Legal</p>
        <h1 className="text-2xl font-semibold tracking-tight">Source-Available License</h1>
        <p className="text-xs text-base-content/55">Last updated: {date}</p>
      </header>

      <section className="space-y-3 rounded-2xl border border-base-300/70 bg-base-200/50 p-4 text-sm leading-relaxed text-base-content/80">
        <p>
          <strong>Short version:</strong> you can view, run, and modify the BornFluent source
          code for personal, non-commercial use, including a private self-hosted instance.
          Commercial use, redistribution, paid or hosted third-party services, clones, and
          app-store distribution require written permission from the Owner. The BornFluent name
          and logo are trademarks.
        </p>
      </section>

      <section className="space-y-3 text-sm leading-relaxed text-base-content/80">
        <h2 className="text-base font-semibold text-base-content">License terms</h2>
        <p>BornFluent Source-Available License, Version 1.1</p>
        <p>Copyright 2025-2026 Nathan Malishev. All rights reserved.</p>
        <p>
          Subject to your compliance with the license, the Owner grants you a limited, personal,
          non-exclusive, non-transferable, non-sublicensable, revocable license to view, clone,
          and inspect the Software; to run and modify it for your own personal, non-commercial
          use (including self-hosting a private instance for yourself or your household); and to
          prepare and submit contributions to the Owner under CLA.md.
        </p>
        <ol className="list-decimal space-y-2 pl-5">
          <li>
            <strong>No commercial use or redistribution.</strong> You may not sell, license,
            rent, sublicense, distribute, publish, or otherwise make the Software or any
            derivative available to any third party; operate it as a hosted or managed service;
            offer a competing service or clone; or use it for any commercial advantage or
            monetary compensation (including credits, subscriptions, ads, or in-app purchases).
          </li>
          <li>
            <strong>Owner rights.</strong> The Owner retains all rights to use, modify,
            distribute, host, and commercialize the Software, including through paid apps,
            credits, subscriptions, and hosted services, and may grant commercial licenses.
          </li>
          <li>
            <strong>Notice and trademarks.</strong> You must preserve copyright, license, and
            attribution notices. The license grants no right to use the BornFluent name, logo,
            or app icon; see TRADEMARK.md. Contributions are governed by CLA.md.
          </li>
        </ol>

        <h2 className="text-base font-semibold text-base-content">Third-party materials</h2>
        <p>
          Third-party libraries, fonts, media, and learning content included in or used with the
          app remain under their own licenses. See the{' '}
          <LegalLink to="/attribution" className="font-medium text-primary underline underline-offset-2">
            Attribution page
          </LegalLink>{' '}
          and ASSET_LICENSES.md in the source repository.
        </p>

        <h2 className="text-base font-semibold text-base-content">No warranty; limitation of liability</h2>
        <p>
          THE SOFTWARE IS PROVIDED &quot;AS IS&quot;, WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
          IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY, FITNESS FOR A
          PARTICULAR PURPOSE, TITLE, AND NON-INFRINGEMENT. IN NO EVENT SHALL THE OWNER BE LIABLE
          FOR ANY INDIRECT, INCIDENTAL, SPECIAL, CONSEQUENTIAL, EXEMPLARY, OR PUNITIVE DAMAGES,
          OR FOR ANY LOSS OF PROFITS, REVENUE, DATA, OR GOODWILL, ARISING OUT OF OR IN CONNECTION
          WITH THE SOFTWARE OR THIS LICENSE. THE OWNER&apos;S TOTAL AGGREGATE LIABILITY SHALL NOT
          EXCEED THE GREATER OF THE AMOUNT PAID FOR THE SOFTWARE IN THE PRIOR TWELVE MONTHS OR
          US$100.
        </p>
      </section>
    </article>
  );
}

function appLanguageName(language: LanguageCode): string {
  if (language === 'zh') return 'Mandarin Chinese';
  return languageConfig(language).name;
}

function Privacy({ date }: { date: string }) {
  const { language } = useApp();
  const levelName = language === 'zh' ? 'HSK level' : 'CEFR level';
  return (
    <article id="privacy-page" className="space-y-6 py-2">
      <header className="space-y-1">
        <p className="text-xs font-semibold uppercase tracking-[0.18em] text-primary">Legal</p>
        <h1 className="text-2xl font-semibold tracking-tight">Privacy Policy</h1>
        <p className="text-xs text-base-content/55">Last updated: {date}</p>
      </header>

      <section className="space-y-3 rounded-2xl border border-base-300/70 bg-base-200/50 p-4 text-sm leading-relaxed text-base-content/80">
        <p>
          {`BornFluent is a ${appLanguageName(language)} graded-reading app for general and adult learners. It is not directed to children under 13.`}
        </p>
      </section>

      <section className="space-y-3 text-sm leading-relaxed text-base-content/80">
        <h2 className="text-base font-semibold text-base-content">Information we store</h2>
        <ul className="list-disc space-y-2 pl-5">
          <li>
            Account data: your chosen username and a PBKDF2 password hash. We do not collect an email
            address or phone number.
          </li>
          <li>
            Learning data: saved vocabulary, word status, reading progress, and reader preferences
            associated with your account.
          </li>
          <li>Session cookie: a signed, HTTP-only session cookie used to keep you signed in.</li>
          <li>
            Pronunciation practice data: attempt metadata, scores, per-syllable feedback, timings,
            and any optional pitch-contour data saved with your account for progress. We do not
            store your practice recordings.
          </li>
          <li>
            Community and custom-story data: prompts and word lists you submit, generated story
            content published to the community gallery, your username as the author name, and
            votes/upvotes.
          </li>
          <li>
            Safety and moderation data: reports you submit about community stories (reason, optional
            details, story id) and the list of authors you block, used to review reports, remove
            violating content, and hide blocked authors from your view.
          </li>
          <li>
            Support correspondence: if you email support, we receive your email address and message
            to respond to your request.
          </li>
          <li>
            Local browser storage: your selected theme may be kept in localStorage on your device.
          </li>
          <li>
            Local-only progress analytics: an activity history (activity type, local date/time,
            duration, {levelName}, and scores — never prompt text, saved sentences, or audio) is
            kept in your device&apos;s app storage to show streaks, daily goals, weekly/30-day
            progress, and weak areas. It is not uploaded to our servers, not shared, and not used
            for tracking. You can turn local analytics off in Settings or clear it by deleting
            your account/clearing app data.
          </li>
          <li>
            Review reminders: if you turn reminders on, the app schedules a local notification on
            your device (time, quiet hours, and enabled state are stored locally). No push
            notification service or remote messaging is used. Notification permission is
            requested only when you turn reminders on and can be revoked in system settings.
            Reminders are never used to infer streak activity.
          </li>
          <li>
            Offline packs: downloaded media is stored in the app&apos;s private media cache on your
            device and excluded from cloud backups where supported (iOS backup exclusion and
            Android backup/device-transfer rules).
          </li>
        </ul>

        <h2 className="text-base font-semibold text-base-content">How we use it</h2>
        <p>
          We use this data only to operate your account, save your reading and vocabulary progress,
          and display the app in your preferred theme. Local-only activity analytics, streaks,
          goals, and reminders stay on your device and are not transmitted to us. We do not sell
          personal data, run advertising, or use third-party analytics trackers.
        </p>

        <h2 className="text-base font-semibold text-base-content">Service providers</h2>
        <p>
          BornFluent runs on Fly.io and stores media in a private Cloudflare R2 bucket. These
          providers process data on our behalf to host the application and its content.
        </p>
        <p>
          Pronunciation assessment (Practice) uses TonePerfect as a third-party scoring processor.
          Practice recordings are sent to TonePerfect only to score your pronunciation; TonePerfect
          deletes the audio after scoring and keeps the scoring result for up to 24 hours so retries
          with the same idempotency key do not charge twice. See the{' '}
          <a
            href="https://toneperfect.app/privacy"
            className="font-medium text-primary underline underline-offset-2"
            target="_blank"
            rel="noopener noreferrer"
          >
            TonePerfect privacy policy
          </a>
          {' '}and{' '}
          <a
            href="https://toneperfect.app/terms"
            className="font-medium text-primary underline underline-offset-2"
            target="_blank"
            rel="noopener noreferrer"
          >
            terms
          </a>
          .
        </p>
        <p>
          Optional word model audio is generated with Azure AI Speech from the word text (not from
          learner recordings). Learner recordings are not sent to Azure or to content-generation
          providers.
        </p>

        <h2 className="text-base font-semibold text-base-content">AI-generated content</h2>
        <p>
          Stories, translations, and audio may be produced with AI services and automatically
          validated before publication. AI-generated learning content can contain mistakes; please
          use it as a study aid rather than an authoritative reference. Your account data is not
          sent to content-generation providers; custom-story requests send your prompt/word list and
          generation settings to the AI provider to generate the requested story.
        </p>

        <h2 className="text-base font-semibold text-base-content">
          Community content and moderation
        </h2>
        <p>
          Community stories are visible to other learners with the author username and word list.
          Signed-in learners can report a story from the community gallery or reader and can block
          an author to hide that author&apos;s stories from their view. Reports and blocks are used
          to review content, enforce our Terms, remove violating stories, and restrict abusive
          accounts. We may remove content or accounts that violate our Terms.
        </p>

        <h2 className="text-base font-semibold text-base-content">
          Pronunciation practice recordings
        </h2>
        <p>
          When you record a word or sentence in Practice, the audio is sent from your browser to our
          server and forwarded to TonePerfect for scoring. We do not write the recording to our
          database, object storage, or logs. The audio is processed in memory and TonePerfect deletes
          it after scoring; TonePerfect retains the scoring result for up to 24 hours for idempotent
          retries. We store derived scores, per-syllable feedback, timings, attempt metadata, and
          optional pitch-contour data with your account. Practice requires microphone permission in
          your browser; you can decline it and still browse items.
        </p>

        <h2 className="text-base font-semibold text-base-content">Retention and deletion</h2>
        <p>
          Account and learning data are kept while your account exists. You can delete your account
          in the app from <strong>Account → Delete account</strong> (type DELETE to confirm).
          Deleting your account removes your username/password hash and sessions, settings,
          vocabulary and story progress, tags, listening misses, practice attempts/results,
          votes, custom story requests/generated stories, reports you submitted, and block lists;
          associated data is removed from active systems immediately and from backups within 30
          days. Practice audio is never stored by us. You can also request deletion by emailing{' '}
          <a href={`mailto:${SUPPORT_EMAIL}`} className="font-medium text-primary underline underline-offset-2">
            {SUPPORT_EMAIL}
          </a>{' '}
          or by following the steps at{' '}
          <a href={DATA_DELETION_URL} className="font-medium text-primary underline underline-offset-2">
            {DATA_DELETION_URL}
          </a>
          . Some records may be retained where required by law or for fraud/abuse prevention.
        </p>

        <h2 className="text-base font-semibold text-base-content">Contact</h2>
        <p>
          Questions about this policy, your data, or account deletion can be sent to{' '}
          <a href={`mailto:${SUPPORT_EMAIL}`} className="font-medium text-primary underline underline-offset-2">
            {SUPPORT_EMAIL}
          </a>
          . Our support page is at{' '}
          <LegalLink to="/support" className="font-medium text-primary underline underline-offset-2">
            /support
          </LegalLink>
          .
        </p>

        <h2 className="text-base font-semibold text-base-content">Changes</h2>
        <p>
          We may update this policy as the service changes. Material changes will be reflected by the
          date at the top of this page.
        </p>
      </section>
    </article>
  );
}

function Terms({ date }: { date: string }) {
  const { language } = useApp();
  return (
    <article id="terms-page" className="space-y-6 py-2">
      <header className="space-y-1">
        <p className="text-xs font-semibold uppercase tracking-[0.18em] text-primary">Legal</p>
        <h1 className="text-2xl font-semibold tracking-tight">Terms of Use</h1>
        <p className="text-xs text-base-content/55">Last updated: {date}</p>
      </header>

      <section className="space-y-3 text-sm leading-relaxed text-base-content/80">
        <h2 className="text-base font-semibold text-base-content">Using BornFluent</h2>
        <p>
          {`BornFluent is a ${
            language === 'zh' ? 'Mandarin' : languageConfig(language).name
          } graded reader for personal study. By creating an account or using the app, you agree to these terms and to keep your login credentials private.`}
        </p>

        <h2 className="text-base font-semibold text-base-content">Accounts</h2>
        <p>
          You are responsible for activity under your account. Do not impersonate others, abuse the
          service, attempt to disrupt it, or access data that does not belong to you.
        </p>

        <h2 className="text-base font-semibold text-base-content">Learning content</h2>
        <p>
          Stories, translations, audio, and exercises are provided for language-learning purposes.
          Some content is generated with AI and automatically checked; it may still contain errors or
          omissions. The service is provided “as is” without warranties of accuracy or fitness for a
          particular purpose.
        </p>

        <h2 className="text-base font-semibold text-base-content">Pronunciation practice</h2>
        <p>
          Pronunciation practice is an automated study aid, not an official language assessment. When
          you record a word or sentence, the recording is sent to our third-party scoring processor,
          TonePerfect, for scoring; we do not store the audio. Derived scores, feedback, and attempt
          metadata are stored with your account for progress. Use the feedback as practice guidance —
          automated scores may be inaccurate or uncertain. Record only your own voice or speech you
          have permission to record, and do not record other people's private conversations.
        </p>

        <h2 id="custom-stories" className="scroll-mt-24 text-base font-semibold text-base-content">
          Custom and community-generated stories
        </h2>
        <p id="custom-stories-terms-version" className="text-xs text-base-content/55">
          Custom story terms version: {TERMS_VERSION}
        </p>
        <p>
          Before you generate a custom story, or read or listen to a community-generated custom
          story, you must review and accept this section. Custom stories are generated automatically
          from the word list and settings you submit using third-party AI language and speech
          providers. Do not include personal, private, confidential, or sensitive information in a
          word list.
        </p>
        <p>
          Custom stories are AI-generated and automatically checked, not reviewed by a human or native
          speaker. They may be inaccurate, incomplete, unexpected, or unsuitable for your purposes.
          Use them only as a language-learning aid and do not rely on them as factual, medical, legal,
          or safety advice.
        </p>
        <p>
          You are responsible for the word lists you submit. Do not submit unlawful, hateful,
          harassing, sexually explicit, or otherwise harmful content, or content you do not have
          permission to use. We may remove, reject, or limit any custom story or request, and may
          restrict access for abuse or misuse.
        </p>
        <p>
          By submitting a custom story request, you give the service permission to generate, store,
          play, and display the resulting story, audio, and cover in the community gallery. Generated
          stories may resemble content generated for other learners. You are responsible for
          reviewing a story before sharing or relying on it.
        </p>
        <p>
          <strong>Community guidelines and moderation:</strong> We do not tolerate objectionable
          content or abusive behavior. Community stories can be reported from the community gallery
          or reader, and you can block an author to hide their stories from your view. We review
          reports and may remove or restrict any story, request, or account, including content that
          is unlawful, hateful, harassing, sexually explicit, harmful, spam, or otherwise violates
          these terms. Repeated or severe violations may result in account termination.
        </p>

        <h2 className="text-base font-semibold text-base-content">Source code license</h2>
        <p>
          The BornFluent source code is source-available under the{' '}
          <LegalLink to="/license" className="font-medium text-primary underline underline-offset-2">
            BornFluent Source-Available License
          </LegalLink>
          . It is licensed for personal, non-commercial use (including private self-hosting);
          commercial use, redistribution, paid or hosted third-party services, clones, and
          app-store distribution require written permission from the Owner. Third-party
          components remain under their own licenses; see the{' '}
          <LegalLink to="/attribution" className="font-medium text-primary underline underline-offset-2">
            Attribution page
          </LegalLink>
          .
        </p>

        <h2 className="text-base font-semibold text-base-content">
          Third-party and open-data attribution
        </h2>
        <p>
          {language === 'ru'
            ? 'Russian vocabulary data includes the bundled starter fixture and derived open dictionary data (CC BY-SA 4.0), with permissive frequency lists; see the Attribution page for details. Any redistribution of derived vocabulary data must preserve the applicable attribution and share-alike terms.'
            : language === 'es'
              ? 'Spanish vocabulary data includes the bundled starter dictionary and seed stories with frequency ranks derived from the hermitdave/FrequencyWords Spanish list (MIT); see the Attribution page for details. Any redistribution of derived vocabulary data must preserve the applicable attribution terms.'
              : language === 'fr'
                ? 'French vocabulary data includes the bundled starter dictionary and seed stories with deterministic curated fixture frequency ordering; see the Attribution page for details. Any redistribution of derived vocabulary data must preserve the applicable attribution terms.'
                : 'Vocabulary data includes CC-CEDICT (CC BY-SA) and HSK word lists (MIT). Any redistribution of derived vocabulary data must preserve the applicable attribution and share-alike terms.'}
        </p>

        <h2 className="text-base font-semibold text-base-content">Changes and termination</h2>
        <p>
          We may update, suspend, or discontinue parts of the service, and may update these terms by
          posting a revised version with a new date. Continued use after changes means you accept the
          updated terms.
        </p>

        <h2 className="text-base font-semibold text-base-content">Liability</h2>
        <p>
          To the extent permitted by law, the site operator is not liable for indirect or
          consequential losses arising from use of the app or reliance on its content.
        </p>

        <h2 className="text-base font-semibold text-base-content">Contact and reporting</h2>
        <p>
          Report content in the app with the Report button, or contact support at{' '}
          <a href={`mailto:${SUPPORT_EMAIL}`} className="font-medium text-primary underline underline-offset-2">
            {SUPPORT_EMAIL}
          </a>
          . Support information is available on the{' '}
          <LegalLink to="/support" className="font-medium text-primary underline underline-offset-2">
            support page
          </LegalLink>
          .
        </p>
      </section>
    </article>
  );
}

function Support() {
  return (
    <article id="support-page" className="space-y-6 py-2">
      <header className="space-y-1">
        <p className="text-xs font-semibold uppercase tracking-[0.18em] text-primary">Help</p>
        <h1 className="text-2xl font-semibold tracking-tight">Support</h1>
        <p className="text-xs text-base-content/55">BornFluent help, feedback, and reporting</p>
      </header>
      <section className="space-y-3 rounded-2xl border border-base-300/70 bg-base-200/50 p-4 text-sm leading-relaxed text-base-content/80">
        <h2 className="text-base font-semibold text-base-content">Contact us</h2>
        <p>
          Email{' '}
          <a id="support-email-link" href={`mailto:${SUPPORT_EMAIL}`} className="font-medium text-primary underline underline-offset-2">
            {SUPPORT_EMAIL}
          </a>{' '}
          for account help, bug reports, billing/credit questions, or privacy requests. We aim to
          respond within 2 business days.
        </p>
        <h2 className="text-base font-semibold text-base-content">Report community content</h2>
        <p>
          In the Community gallery (or in a community story reader), tap <strong>Report</strong> on
          the story and choose a reason. Signed-in learners can also block an author to hide their
          stories. Reports are reviewed and violating content/accounts may be removed.
        </p>
        <h2 className="text-base font-semibold text-base-content">Account and data deletion</h2>
        <p>
          Signed-in learners can delete their account in the app from{' '}
          <strong>Account → Delete account</strong>. You can also read the public deletion
          instructions at{' '}
          <LegalLink to="/data-deletion" className="font-medium text-primary underline underline-offset-2">
            /data-deletion
          </LegalLink>{' '}
          or email us.
        </p>
        <h2 className="text-base font-semibold text-base-content">Legal</h2>
        <p className="flex flex-wrap gap-4">
          <LegalLink to="/privacy" className="font-medium text-primary underline underline-offset-2">
            Privacy Policy
          </LegalLink>
          <LegalLink to="/terms" className="font-medium text-primary underline underline-offset-2">
            Terms of Use
          </LegalLink>
          <LegalLink to="/license" className="font-medium text-primary underline underline-offset-2">
            Source-Available License
          </LegalLink>
        </p>
      </section>
    </article>
  );
}

function DataDeletion() {
  return (
    <article id="data-deletion-page" className="space-y-6 py-2">
      <header className="space-y-1">
        <p className="text-xs font-semibold uppercase tracking-[0.18em] text-primary">Privacy</p>
        <h1 className="text-2xl font-semibold tracking-tight">Delete your account and data</h1>
        <p className="text-xs text-base-content/55">BornFluent account and data deletion instructions</p>
      </header>
      <section className="space-y-3 rounded-2xl border border-base-300/70 bg-base-200/50 p-4 text-sm leading-relaxed text-base-content/80">
        <h2 className="text-base font-semibold text-base-content">Delete in the app</h2>
        <ol className="list-decimal space-y-2 pl-5">
          <li>Sign in to BornFluent on iOS or Android.</li>
          <li>Open <strong>Account</strong> from the bottom navigation.</li>
          <li>Scroll to <strong>Danger zone → Delete account</strong>.</li>
          <li>Type <strong>DELETE</strong> and confirm permanent deletion.</li>
        </ol>
        <p>
          This immediately deletes your account and associated data from active systems: username
          and password hash, sessions, settings, vocabulary and reading progress, tags,
          listening history, practice scores/attempt metrics, votes, custom story requests/generated
          stories, reports you submitted, and block lists. Local app state is cleared on the device
          when deletion completes. Backups expire within 30 days.
        </p>
        <h2 className="text-base font-semibold text-base-content">Delete by email</h2>
        <p>
          If you cannot access the app, email{' '}
          <a id="data-deletion-email" href={`mailto:${SUPPORT_EMAIL}?subject=Account%20deletion%20request`} className="font-medium text-primary underline underline-offset-2">
            {SUPPORT_EMAIL}
          </a>{' '}
          from the address or with your username. We may ask you to verify account ownership before
          deleting. Requests are processed within 30 days.
        </p>
        <h2 className="text-base font-semibold text-base-content">Data we may retain</h2>
        <p>
          We may retain records where required by law, or limited logs/records needed for security,
          fraud prevention, and abuse moderation. Encryption keys and backups are purged on normal
          retention schedules (within 30 days).
        </p>
        <p className="text-xs text-base-content/55">
          Public URL:{' '}
          <a href={DATA_DELETION_URL} className="font-medium text-primary underline underline-offset-2">
            {DATA_DELETION_URL}
          </a>
        </p>
      </section>
    </article>
  );
}
