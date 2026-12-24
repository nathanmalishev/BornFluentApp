import { AppShell } from '../components/AppShell';

const TERMS_VERSION = 'custom-stories-v1';

function effectiveDate(): string {
  try {
    return new Intl.DateTimeFormat('en-US', { month: 'long', day: 'numeric', year: 'numeric' }).format(new Date());
  } catch {
    return new Date().toDateString();
  }
}

export function LegalPage({ kind }: { kind: 'privacy' | 'terms' }) {
  const date = effectiveDate();
  return (
    <AppShell>
      {kind === 'privacy' ? <Privacy date={date} /> : <Terms date={date} />}
    </AppShell>
  );
}

function Privacy({ date }: { date: string }) {
  return (
    <article id="privacy-page" className="space-y-6 py-2">
      <header className="space-y-1">
        <p className="text-xs font-semibold uppercase tracking-[0.18em] text-primary">Legal</p>
        <h1 className="text-2xl font-semibold tracking-tight">Privacy Policy</h1>
        <p className="text-xs text-base-content/55">Last updated: {date}</p>
      </header>

      <section className="space-y-3 rounded-2xl border border-base-300/70 bg-base-200/50 p-4 text-sm leading-relaxed text-base-content/80">
        <p>
          BornFluent is a Mandarin Chinese graded-reading app for general and adult learners. It is
          not directed to children under 13.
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
            Local browser storage: your selected theme may be kept in localStorage on your device.
          </li>
        </ul>

        <h2 className="text-base font-semibold text-base-content">How we use it</h2>
        <p>
          We use this data only to operate your account, save your reading and vocabulary progress,
          and display the app in your preferred theme. We do not sell personal data, run advertising,
          or use third-party analytics trackers.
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
          sent to content-generation providers.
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
          Account and learning data are kept while your account exists. Deleting your account also
          deletes your practice attempts and per-syllable practice results (database cascade);
          practice audio is never stored by us. To request deletion of your account or data, contact
          the site operator.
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
          BornFluent is a Mandarin graded reader for personal study. By creating an account or using
          the app, you agree to these terms and to keep your login credentials private.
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
          reviewing a story before sharing or relying on it, and you may report problematic content
          to the site operator.
        </p>

        <h2 className="text-base font-semibold text-base-content">
          Third-party and open-data attribution
        </h2>
        <p>
          Vocabulary data includes CC-CEDICT (CC BY-SA) and HSK word lists (MIT). Any redistribution
          of derived vocabulary data must preserve the applicable attribution and share-alike terms.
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
      </section>
    </article>
  );
}
