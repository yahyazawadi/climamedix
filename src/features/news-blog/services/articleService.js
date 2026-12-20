import { supabase } from '../../../utils/supabaseClient';

const FULL_UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const SHORT_HEX_RE = /^[0-9a-f]{4,31}$/i;

/**
 * Shorten a full UUID to a 7-character prefix for clean URLs.
 * Non-UUID mock/test IDs are returned unchanged.
 */
export function toShortArticleId(id) {
  if (!id || typeof id !== 'string') return id;
  return FULL_UUID_RE.test(id) ? id.slice(0, 7) : id;
}

function formatHexAsUuid(hex) {
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20, 32)}`;
}

/**
 * Apply either an exact `.eq('id', ...)` filter (full UUID or test ID)
 * or a UUID range filter when given a 7-char hex prefix.
 */
export function resolveArticleFilter(queryBuilder, rawId) {
  const clean = String(rawId || '').replace(/-/g, '');
  if (!FULL_UUID_RE.test(String(rawId || '')) && SHORT_HEX_RE.test(clean)) {
    const minUuid = formatHexAsUuid(clean + '0'.repeat(32 - clean.length));
    const maxUuid = formatHexAsUuid(clean + 'f'.repeat(32 - clean.length));
    return queryBuilder.gte('id', minUuid).lte('id', maxUuid).limit(1);
  }
  return queryBuilder.eq('id', rawId);
}

/**
 * Delete an article and its dependent reactions/comments.
 * Caller must verify article ownership / permissions before calling.
 */
export async function deleteArticleById(articleId) {
  if (!articleId) return;

  const { error: reactionsError } = await supabase
    .from('article_reactions')
    .delete()
    .eq('article_id', articleId);
  if (reactionsError) throw reactionsError;

  const { error: commentsError } = await supabase
    .from('article_comments')
    .delete()
    .eq('article_id', articleId);
  if (commentsError) throw commentsError;

  const { error } = await supabase
    .from('news_articles')
    .delete()
    .eq('id', articleId);

  if (error) throw error;
}

