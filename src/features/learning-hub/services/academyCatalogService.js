import { supabase } from '../../../utils/supabaseClient';

/**
 * Fetch active healthcare disciplines for Academy catalog filtering.
 */
export async function fetchActiveDisciplines() {
  const { data, error } = await supabase
    .from('disciplines')
    .select('id, slug, name_ar, name_en, sort_order')
    .eq('is_active', true)
    .order('sort_order', { ascending: true });
  if (error) throw error;
  return data || [];
}

/**
 * Fetch course_id -> discipline_id[] map for catalog filtering.
 */
export async function fetchCourseDisciplinesMap() {
  const { data, error } = await supabase
    .from('course_disciplines')
    .select('course_id, discipline_id');
  if (error) throw error;
  const map = {};
  (data || []).forEach((row) => {
    if (!map[row.course_id]) map[row.course_id] = [];
    map[row.course_id].push(row.discipline_id);
  });
  return map;
}

