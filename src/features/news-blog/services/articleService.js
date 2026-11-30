import { supabase } from '../../../utils/supabaseClient';

/**
 * Delete an article and its dependent reactions/comments.
 * Caller must verify article ownership / permissions before calling.
 */
export async function deleteArticleById(articleId) {
  if (!articleId) return;

  await supabase.from('article_reactions').delete().eq('article_id', articleId);
  await supabase.from('article_comments').delete().eq('article_id', articleId);

  const { error } = await supabase
    .from('news_articles')
    .delete()
    .eq('id', articleId);

  if (error) throw error;
}

