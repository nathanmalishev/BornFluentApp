import { normalizeDefinitions } from '../../lib/readerHelpers';

/** Port of `VocabComponents.format_definitions/2` for compact game copy. */
export function formatDefinitions(definitions: unknown, limit = 2): string {
  const parts = normalizeDefinitions(definitions).slice(0, limit);
  return parts.length > 0 ? parts.join(' · ') : 'No definition yet';
}
