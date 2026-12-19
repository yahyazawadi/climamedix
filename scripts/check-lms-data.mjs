import { createClient } from '@supabase/supabase-js';
import dotenv from 'dotenv';
dotenv.config();

const supabaseUrl = process.env.VITE_SUPABASE_URL;
const supabaseKey = process.env.SUPABASE_SERVICE_ROLE_KEY || process.env.VITE_SUPABASE_ANON_KEY;

const supabase = createClient(supabaseUrl, supabaseKey);

async function inspectData() {
  console.log('--- Inspecting Supabase Data ---');

  // 1. Courses
  const { data: courses, count: coursesCount } = await supabase.from('courses').select('id, title_ar, title_en', { count: 'exact' });
  console.log(`Courses count: ${courses?.length || 0}`);
  courses?.forEach(c => console.log(`  - [${c.id}] ${c.title_ar || c.title_en}`));

  // 2. Profiles (Students/Users)
  const { count: profilesCount } = await supabase.from('profiles').select('id', { count: 'exact', head: true });
  console.log(`Total Profiles (Users): ${profilesCount}`);

  // 3. Enrollments
  const { data: enrollments, count: enrollmentsCount } = await supabase.from('enrollments').select('id, user_id, course_id, status, enrolled_at', { count: 'exact' });
  console.log(`Total Enrollments: ${enrollmentsCount || 0}`);

  // 4. Lessons & Modules
  const { count: modulesCount } = await supabase.from('modules').select('id', { count: 'exact', head: true });
  const { count: lessonsCount } = await supabase.from('lessons').select('id', { count: 'exact', head: true });
  console.log(`Modules: ${modulesCount}, Lessons: ${lessonsCount}`);

  // 5. Lesson Completions (Attendance / Progress)
  const { data: completions, count: completionsCount } = await supabase.from('lesson_completions').select('user_id, lesson_id, completed_at', { count: 'exact' });
  console.log(`Total Lesson Completions records: ${completionsCount || 0}`);

  // 6. Quiz Attempts
  const { data: quizAttempts, count: quizAttemptsCount } = await supabase.from('quiz_attempts').select('id, user_id, score, passed, created_at', { count: 'exact' });
  console.log(`Quiz Attempts count: ${quizAttemptsCount || 0}`);

  // 7. Video Watch Logs / Analytics if any table exists
  const tables = ['video_watch_logs', 'video_progress', 'assignment_submissions', 'analytics'];
  for (const t of tables) {
    try {
      const { count, error } = await supabase.from(t).select('id', { count: 'exact', head: true });
      if (!error) console.log(`Table '${t}' count: ${count}`);
    } catch (e) {}
  }

  // Aggregate completion per user
  const userCompletions = {};
  (completions || []).forEach(c => {
    userCompletions[c.user_id] = (userCompletions[c.user_id] || 0) + 1;
  });
  console.log(`Distinct active learners who completed lessons: ${Object.keys(userCompletions).length}`);

  // Top 5 users with highest completed lessons
  const topUsers = Object.entries(userCompletions).sort((a,b) => b[1] - a[1]).slice(0, 5);
  for (const [uid, cnt] of topUsers) {
    const { data: p } = await supabase.from('profiles').select('full_name, email').eq('id', uid).maybeSingle();
    console.log(`  User ${p?.full_name || uid} (${p?.email}): completed ${cnt} lessons`);
  }
}

inspectData().catch(console.error);
