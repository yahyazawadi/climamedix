import { supabase } from '../../../utils/supabaseClient';

// ─── ADMIN COURSE CRUD ────────────────────────────────────────────────────────

export async function adminFetchAllCourses() {
  const { data, error } = await supabase
    .from('courses')
    .select('*, modules(id, title_ar, sequence_order)')
    .order('created_at', { ascending: false });
  if (error) throw error;
  return data;
}

export async function adminCreateCourse(courseData) {
  const { data, error } = await supabase
    .from('courses')
    .insert(courseData)
    .select()
    .single();
  if (error) throw error;
  return data;
}

export async function adminUpdateCourse(courseId, courseData) {
  const { data, error } = await supabase
    .from('courses')
    .update({ ...courseData, updated_at: new Date().toISOString() })
    .eq('id', courseId)
    .select()
    .single();
  if (error) throw error;
  return data;
}

export async function adminDeleteCourse(courseId) {
  const { error } = await supabase.from('courses').delete().eq('id', courseId);
  if (error) throw error;
}

// ─── ADMIN MODULE CRUD ────────────────────────────────────────────────────────

export async function adminFetchModules(courseId) {
  const { data, error } = await supabase
    .from('modules')
    .select('*, lessons(*)')
    .eq('course_id', courseId)
    .order('sequence_order', { ascending: true });
  if (error) throw error;
  return (data || []).map(m => ({
    ...m,
    lessons: (m.lessons || []).sort((a, b) => (a.sequence_order ?? 0) - (b.sequence_order ?? 0))
  }));
}

export async function adminCreateModule(moduleData) {
  const { data, error } = await supabase
    .from('modules')
    .insert(moduleData)
    .select()
    .single();
  if (error) throw error;
  return data;
}

export async function adminUpdateModule(moduleId, moduleData) {
  const { data, error } = await supabase
    .from('modules')
    .update({ ...moduleData, updated_at: new Date().toISOString() })
    .eq('id', moduleId)
    .select()
    .single();
  if (error) throw error;
  return data;
}

export async function adminDeleteModule(moduleId) {
  const { error } = await supabase.from('modules').delete().eq('id', moduleId);
  if (error) throw error;
}

// ─── ADMIN LESSON CRUD ────────────────────────────────────────────────────────

export async function adminCreateLesson(lessonData) {
  const { data, error } = await supabase
    .from('lessons')
    .insert(lessonData)
    .select()
    .single();
  if (error) throw error;
  return data;
}

export async function adminUpdateLesson(lessonId, lessonData) {
  const { data, error } = await supabase
    .from('lessons')
    .update(lessonData)
    .eq('id', lessonId)
    .select()
    .single();
  if (error) throw error;
  return data;
}

export async function adminDeleteLesson(lessonId) {
  const { error } = await supabase.from('lessons').delete().eq('id', lessonId);
  if (error) throw error;
}

// ─── ADMIN QUIZ CRUD ──────────────────────────────────────────────────────────

export async function adminFetchFullQuiz(lessonId) {
  const { data, error } = await supabase
    .from('quizzes')
    .select('*, quiz_questions(*, quiz_options(*))')
    .eq('lesson_id', lessonId)
    .maybeSingle();
  if (error) throw error;
  if (!data) return null;
  data.quiz_questions = (data.quiz_questions || [])
    .sort((a, b) => (a.sequence_order ?? 0) - (b.sequence_order ?? 0));
  return data;
}

export async function adminCreateQuiz(quizData) {
  const { data, error } = await supabase
    .from('quizzes')
    .insert(quizData)
    .select()
    .single();
  if (error) throw error;
  return data;
}

export async function adminCreateQuestion(questionData) {
  const { data, error } = await supabase
    .from('quiz_questions')
    .insert(questionData)
    .select()
    .single();
  if (error) throw error;
  return data;
}

export async function adminCreateOption(optionData) {
  const { data, error } = await supabase
    .from('quiz_options')
    .insert(optionData)
    .select()
    .single();
  if (error) throw error;
  return data;
}

export async function adminDeleteQuiz(quizId) {
  const { error } = await supabase.from('quizzes').delete().eq('id', quizId);
  if (error) throw error;
}

export async function adminDeleteQuestion(questionId) {
  const { error } = await supabase.from('quiz_questions').delete().eq('id', questionId);
  if (error) throw error;
}

// ─── ADMIN COURSE DISCIPLINE TAGGING ──────────────────────────────────────────

export async function adminFetchCourseDisciplines(courseId) {
  const { data, error } = await supabase
    .from('course_disciplines')
    .select('discipline_id')
    .eq('course_id', courseId);
  if (error) throw error;
  return (data || []).map((r) => r.discipline_id);
}

export async function adminSetCourseDisciplines(courseId, disciplineIds = []) {
  const { error: delErr } = await supabase
    .from('course_disciplines')
    .delete()
    .eq('course_id', courseId);
  if (delErr) throw delErr;

  const uniqueIds = Array.from(new Set(disciplineIds.filter(Boolean)));
  if (uniqueIds.length === 0) return [];

  const rows = uniqueIds.map((discipline_id) => ({ course_id: courseId, discipline_id }));
  const { data, error: insErr } = await supabase
    .from('course_disciplines')
    .insert(rows)
    .select();
  if (insErr) throw insErr;
  return data || [];
}

// ─── R2 VIDEO UPLOAD ──────────────────────────────────────────────────────────

/**
 * Upload a video file to Cloudflare R2 via the server-signed presigned URL flow.
 * Eliminates client-side R2 credentials and external CDN dynamic imports.
 */
export async function uploadVideoToR2(file, onProgress) {
  const { uploadFileToR2 } = await import('../../../utils/s3Client');
  return uploadFileToR2(file, 'videos', onProgress);
}
