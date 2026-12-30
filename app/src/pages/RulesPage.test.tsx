import { describe, expect, it } from 'vitest';
import { renderApp, waitFor } from '../test/utils';

const byId = (id: string) => document.getElementById(id);

describe('RulesPage', () => {
  it('renders the Chinese cheat sheet with tone sandhi, pinyin and measure words', async () => {
    await renderApp({ route: '/rules' });
    await waitFor(() => expect(byId('rules-page')).toBeInTheDocument());

    expect(byId('rules-title')).toHaveTextContent('Chinese rules');
    expect(byId('rule-tone-sandhi')).toHaveTextContent('3rd + 3rd → 2nd + 3rd');
    expect(byId('rule-tone-sandhi')).toHaveTextContent('nǐ hǎo → ní hǎo');
    expect(byId('rule-bu-yi')).toHaveTextContent('bù shì → bú shì');
    expect(byId('rule-bu-yi')).toHaveTextContent('yī ge → yí ge');
    expect(byId('rule-pinyin')).toHaveTextContent('nǚ');
    expect(byId('rule-measure')).toHaveTextContent('两个人');
    expect(byId('rule-traps')).toHaveTextContent('我是好');
    expect(byId('rules-toc')?.querySelector('a[href="#rule-tone-sandhi"]')).toBeInTheDocument();
    expect(byId('rules-back-link')).toHaveAttribute('href', '/');
  });

  it('renders Russian cases, verbs and stress traps at the /ru route', async () => {
    await renderApp({ route: '/ru/rules', language: 'ru' });
    await waitFor(() => expect(byId('rules-page')).toBeInTheDocument());

    expect(byId('rules-title')).toHaveTextContent('Russian rules');
    expect(byId('rule-cases-overview')).toHaveTextContent('Именительный');
    expect(byId('rule-cases-overview')).toHaveTextContent('Предложный');
    expect(byId('rule-noun-declension')).toHaveTextContent('дочерью');
    expect(byId('rule-aspect')).toHaveTextContent('Imperfective');
    expect(byId('rule-aspect')).toHaveTextContent('Perfective');
    expect(byId('rule-motion')).toHaveTextContent('е́хать');
    expect(byId('rule-stress-traps')).toHaveTextContent('звоня́т');
    expect(byId('rule-common-mistakes')).toHaveTextContent('Мне 20 лет');
    expect(byId('rules-back-link')).toHaveAttribute('href', '/ru');
    expect(byId('rules-toc')?.querySelector('a[href="#rule-cases-overview"]')).toBeInTheDocument();
    expect(byId('site-footer')).toHaveTextContent('Rules');
  });

  it('links to the rules page from the library and settings', async () => {
    await renderApp({ route: '/', signedIn: true });
    await waitFor(() => expect(byId('library-page')).toBeInTheDocument());
    expect(byId('library-rules-link')).toHaveAttribute('href', '/rules');

    await renderApp({ route: '/settings', signedIn: true });
    await waitFor(() => expect(byId('settings-page')).toBeInTheDocument());
    expect(byId('settings-rules-link')).toHaveAttribute('href', '/rules');
    expect(byId('settings-rules-link')).toHaveTextContent('Chinese rules');

    await renderApp({ route: '/ru/settings', signedIn: true, language: 'ru' });
    await waitFor(() => expect(byId('settings-page')).toBeInTheDocument());
    expect(byId('settings-rules-link')).toHaveAttribute('href', '/ru/rules');
    expect(byId('settings-rules-link')).toHaveTextContent('Russian rules');
  });
});
