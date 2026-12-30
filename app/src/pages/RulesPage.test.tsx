import { describe, expect, it } from 'vitest';
import { fireEvent } from '@testing-library/react';
import { renderApp, waitFor } from '../test/utils';

const byId = (id: string) => document.getElementById(id);

describe('RulesPage', () => {
  it('shows one topic at a time and navigates Chinese rules from the topic bar', async () => {
    await renderApp({ route: '/rules' });
    await waitFor(() => expect(byId('rules-page')).toBeInTheDocument());

    expect(byId('rules-title')).toHaveTextContent('Chinese rules');
    expect(document.getElementById('rules-quick-facts')).toBeNull();
    expect(document.querySelectorAll('[data-rule-section]')).toHaveLength(1);
    expect(byId('rule-tones')).toHaveTextContent('four main tones');
    expect(byId('rule-tone-sandhi')).not.toBeInTheDocument();
    expect(byId('rules-topic-progress')).toHaveTextContent('1 of 12');

    const topic = (id: string) =>
      byId('rules-toc')?.querySelector(`a[href="#rule-${id}"]`) as HTMLElement;

    fireEvent.click(topic('tone-sandhi'));
    await waitFor(() => expect(byId('rule-tone-sandhi')).toBeInTheDocument());
    expect(byId('rule-tone-sandhi')).toHaveTextContent('3rd + 3rd → 2nd + 3rd');
    expect(byId('rule-tone-sandhi')).toHaveTextContent('nǐ hǎo → ní hǎo');
    expect(byId('rules-topic-progress')).toHaveTextContent('2 of 12');

    fireEvent.click(topic('bu-yi'));
    await waitFor(() => expect(byId('rule-bu-yi')).toBeInTheDocument());
    expect(byId('rule-bu-yi')).toHaveTextContent('bù shì → bú shì');
    expect(byId('rule-bu-yi')).toHaveTextContent('yī ge → yí ge');

    fireEvent.click(topic('pinyin'));
    await waitFor(() => expect(byId('rule-pinyin')).toHaveTextContent('nǚ'));

    fireEvent.click(topic('measure'));
    await waitFor(() => expect(byId('rule-measure')).toHaveTextContent('两个人'));

    fireEvent.click(topic('traps'));
    await waitFor(() => expect(byId('rule-traps')).toHaveTextContent('我是好'));
    expect(document.querySelectorAll('[data-rule-section]')).toHaveLength(1);

    expect(byId('rules-toc')?.querySelector('a[href="#rule-tone-sandhi"]')).toBeInTheDocument();
    expect(byId('rules-back-link')).toHaveAttribute('href', '/');
  });

  it('supports deep links, prev/next navigation, and Russian topics at the /ru route', async () => {
    await renderApp({ route: '/ru/rules#rule-cases-overview', language: 'ru' });
    await waitFor(() => expect(byId('rules-page')).toBeInTheDocument());

    expect(byId('rules-title')).toHaveTextContent('Russian rules');
    expect(byId('rules-quick-facts')).toBeInTheDocument();
    expect(byId('rule-cases-overview')).toHaveTextContent('Именительный');
    expect(byId('rule-cases-overview')).toHaveTextContent('Предложный');
    expect(byId('rules-prev-topic')).not.toBeDisabled();
    expect(byId('rules-next-topic')).not.toBeDisabled();

    fireEvent.click(byId('rules-next-topic'));
    await waitFor(() => expect(byId('rule-noun-declension')).toBeInTheDocument());
    expect(byId('rule-noun-declension')).toHaveTextContent('дочерью');

    const topic = (id: string) =>
      byId('rules-toc')?.querySelector(`a[href="#rule-${id}"]`) as HTMLElement;

    fireEvent.click(topic('aspect'));
    await waitFor(() => expect(byId('rule-aspect')).toBeInTheDocument());
    expect(byId('rule-aspect')).toHaveTextContent('Imperfective');
    expect(byId('rule-aspect')).toHaveTextContent('Perfective');

    fireEvent.click(topic('motion'));
    await waitFor(() => expect(byId('rule-motion')).toHaveTextContent('е́хать'));

    fireEvent.click(topic('stress-traps'));
    await waitFor(() => expect(byId('rule-stress-traps')).toHaveTextContent('звоня́т'));

    fireEvent.click(topic('common-mistakes'));
    await waitFor(() => expect(byId('rule-common-mistakes')).toHaveTextContent('Мне 20 лет'));
    expect(byId('rules-next-topic')).toBeDisabled();

    expect(byId('rules-back-link')).toHaveAttribute('href', '/ru');
    expect(byId('rules-toc')?.querySelector('a[href="#rule-cases-overview"]')).toBeInTheDocument();
    expect(byId('site-footer')).toHaveTextContent('Rules');
  });

  it('links to the rules page from the library and settings', async () => {
    await renderApp({ route: '/', signedIn: true });
    await waitFor(() => expect(byId('library-page')).toBeInTheDocument());
    expect(byId('library-more-link')).toHaveAttribute('href', '/more');

    await renderApp({ route: '/more', signedIn: true });
    await waitFor(() => expect(byId('more-page')).toBeInTheDocument());
    expect(byId('more-rules-link')).toHaveAttribute('href', '/rules');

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
