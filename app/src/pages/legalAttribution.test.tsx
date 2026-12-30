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
    expect(screen.getByText(/DeepSeek/)).toBeInTheDocument();
    expect(screen.getByText(/no third-party non-free/i)).toBeInTheDocument();
    expect(screen.getByText(/Inter \(Copyright 2016 The Inter Project Authors\)/)).toBeInTheDocument();
    expect(screen.getByText(/Noto Sans SC \(Copyright Google Inc\.\)/)).toBeInTheDocument();
    expect(screen.getByText(/SIL Open Font License 1\.1/)).toBeInTheDocument();
    expect(screen.getAllByText(/Apache-2\.0/).length).toBeGreaterThan(0);
    const page = document.getElementById('attribution-page')!;
    expect(page.textContent).toMatch(/BornFluent Source Code License/);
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
  it('states source may be copied and distributed as long as it is not charged for, linked from footer', async () => {
    await renderApp({ route: '/license' });
    await waitFor(() => expect(document.getElementById('license-page')).toBeInTheDocument());

    expect(screen.getByRole('heading', { name: 'Source Code License' })).toBeInTheDocument();
    expect(
      screen.getByText(/you can copy, modify, and distribute the BornFluent source code/i),
    ).toBeInTheDocument();
    expect(screen.getByText(/as long as you do not charge for it/i)).toBeInTheDocument();
    expect(screen.getByText(/You may not sell the Software/i)).toBeInTheDocument();
    expect(document.querySelector('a[href="/license"]')).toBeInTheDocument();
    expect(document.querySelector('a[href="/attribution"]')).toBeInTheDocument();
  });
});
