import { createClient } from '@supabase/supabase-js';
import 'dotenv/config';

const supabase = createClient(process.env.VITE_SUPABASE_URL, process.env.SUPABASE_SERVICE_ROLE_KEY);

async function main() {
  const { data: lessons, error } = await supabase.from('lessons').select('id');
  if (error) {
    console.error('Error fetching lessons:', error);
    return;
  }
  console.log(`Fetched ${lessons.length} lessons.`);

  const targetUserIds = [
    '80da7ecb-850e-494e-a88a-d6e6c5ef5ad1', // super.yahyaaa@gmail.com (Superadmin Yahya)
    '508149c1-d825-49bd-94cb-3b592497ea6b'  // yahyazawadi278@gmail.com
  ];
  const courseId = '0509ec71-4043-43d4-9865-b3bca0510458';
  const now = new Date().toISOString();

  for (const uid of targetUserIds) {
    // 1. Enrollment
    await supabase.from('enrollments').upsert({
      user_id: uid,
      course_id: courseId,
      status: 'active',
      enrolled_at: now
    });

    // 2. Completions
    const comps = lessons.map(l => ({
      user_id: uid,
      lesson_id: l.id,
      completed_at: now
    }));

    // 3. Watch Metrics (100% watched)
    const metrics = lessons.map(l => ({
      user_id: uid,
      lesson_id: l.id,
      furthest_second_reached: l.duration_seconds || 300,
      max_percentage_watched: 100,
      actual_play_duration_seconds: l.duration_seconds || 300,
      updated_at: now
    }));

    await supabase.from('lesson_completions').upsert(comps);
    await supabase.from('lesson_watch_metrics').upsert(metrics);
    console.log(`✅ User ${uid} marked 100% completed on all lessons!`);
  }

  console.log('🎉 ALL DONE! Refresh your LMS student view or admin panel!');
}

main().catch(console.error);
