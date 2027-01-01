import { describe, expect, it } from 'vitest';
import { screen, waitFor } from '@testing-library/react';
import { renderApp } from '../test/utils';

describe('Attribution page', () => {
  it('lists content, audio, artwork, font, and code licenses', async () => {
    await renderApp({ route: '/attribution' });
    await waitFor(() => expect(document.getElementById('attribution-page')).toBeInTheDocument());

    expect(screen.getByText(/ivankra\/hsk30/)).toBeInTheDocument();
    expect(screen.getByText(/CC-CEDICT/)).toBeInTheDocument();
    expect(screen.getByText(/drkameleon\/complete-hsk-vocabulary/)).toBeInTheDocument();
    expect(screen.getByText(/curated development fixture/i)).toBeInTheDocument();
    expect(screen.getByText(/Azure AI Speech/)).toBeInTheDocument();
    expect(screen.getByText(/Spanish vocabulary and stories/)).toBeInTheDocument();
    const spanishSection = document.getElementById('attribution-spanish');
    expect(spanishSection).toBeInTheDocument();
    expect(spanishSection?.textContent).toMatch(/hermitdave\/FrequencyWords\s+Spanish list \(MIT\)/);
    expect(spanishSection?.textContent).toMatch(/Speech Spanish neural voices/);
    expect(screen.getByText(/DeepSeek/)).toBeInTheDocument();
    expect(screen.getByText(/no third-party non-free/i)).toBeInTheDocument();
    expect(screen.getByText(/Inter \(Copyright 2016 The Inter Project Authors\)/)).toBeInTheDocument();
    expect(screen.getByText(/Noto Sans SC \(Copyright Google Inc\.\)/)).toBeInTheDocument();
    expect(screen.getByText(/SIL Open Font License 1\.1/)).toBeInTheDocument();
    expect(screen.getAllByText(/Apache-2\.0/).length).toBeGreaterThan(0);
    const page = document.getElementById('attribution-page')!;
    expect(page.textContent).toMatch(/BornFluent Source-Available License/);
    expect(page.querySelector('a[href="/license"]')).toBeInTheDocument();
    expect(
      page.querySelector('a[href="https://www.apache.org/licenses/LICENSE-2.0"]'),
    ).toBeInTheDocument();
    expect(
      page.querySelector('a[href="https://openfontlicense.org/open-font-license-official-text/"]'),
    ).toBeInTheDocument();
  });
});

describe('Source code license page', () => {
  it('states personal non-commercial use only and forbids commercial use, linked from footer', async () => {
    await renderApp({ route: '/license' });
    await waitFor(() => expect(document.getElementById('license-page')).toBeInTheDocument());

    expect(
      screen.getByRole('heading', { name: 'Source-Available License' }),
    ).toBeInTheDocument();
    expect(
      screen.getByText(/you can view, run, and modify the BornFluent source code/i),
    ).toBeInTheDocument();
    expect(screen.getAllByText(/personal, non-commercial use/i).length).toBeGreaterThan(0);
    expect(screen.getByText(/No commercial use or redistribution/i)).toBeInTheDocument();
    expect(screen.getByText(/BornFluent Source-Available License, Version 1\.1/)).toBeInTheDocument();
    expect(document.querySelector('a[href="/license"]')).toBeInTheDocument();
    expect(document.querySelector('a[href="/attribution"]')).toBeInTheDocument();
  });
});
