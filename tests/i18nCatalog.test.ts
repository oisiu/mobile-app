import { afterEach, expect, it, vi } from 'vitest';
import { messages } from '../src/i18n/messages/catalog';

const placeholders = (value: string) => [...value.matchAll(/\{(\w+)\}/g)].map(match => match[1]).sort();
afterEach(() => {
  vi.restoreAllMocks();
  vi.resetModules();
});

it('keeps every translation key and interpolation parameter aligned across supported languages', () => {
  expect(Object.keys(messages.es).sort()).toEqual(Object.keys(messages.en).sort());
  for (const key of Object.keys(messages.en) as (keyof typeof messages.en)[]) {
    expect(messages.en[key].trim(), key).not.toBe('');
    expect(messages.es[key].trim(), key).not.toBe('');
    expect(placeholders(messages.es[key]), key).toEqual(placeholders(messages.en[key]));
  }
});

it.each(['en-US', 'es-ES', 'fr-FR'])(
  'keeps zero interpolation and missing placeholders intact for %s',
  async locale => {
    const options = new Intl.DateTimeFormat().resolvedOptions();
    vi.spyOn(Intl.DateTimeFormat.prototype, 'resolvedOptions').mockReturnValue({ ...options, locale });
    const { t, language } = await import('../src/i18n');
    expect(language).toBe(locale === 'es-ES' ? 'es' : 'en');
    expect(t('habitNameCount', { count: 0, limit: 25 })).toBe(
      locale === 'es-ES' ? '0 de 25 caracteres' : '0 of 25 characters',
    );
    expect(t('habitNameCount', { count: 0 })).toContain('{limit}');
    expect(t('habitNameCount')).toContain('{count}');
  },
);

it.each([
  ['en-US', 0, 1, '0 sub-habits and 1 record move with it.'],
  ['en-US', 1, 2, '1 sub-habit and 2 records move with it.'],
  ['en-US', 1, 1, '1 sub-habit and 1 record move with it.'],
  ['en-US', 2, 0, '2 sub-habits and 0 records move with it.'],
  ['es-ES', 0, 1, 'También se mueven 0 subhábitos y 1 registro.'],
  ['es-ES', 1, 2, 'También se mueven 1 subhábito y 2 registros.'],
  ['es-ES', 1, 1, 'También se mueven 1 subhábito y 1 registro.'],
  ['es-ES', 2, 0, 'También se mueven 2 subhábitos y 0 registros.'],
] as const)(
  'formats move counts independently in %s with %i children and %i records',
  async (locale, habits, records, expected) => {
    const options = new Intl.DateTimeFormat().resolvedOptions();
    vi.spyOn(Intl.DateTimeFormat.prototype, 'resolvedOptions').mockReturnValue({ ...options, locale });
    const { formatMoveSummary } = await import('../src/i18n');
    expect(formatMoveSummary({ habits, records })).toBe(expected);
  },
);
