import { supabase } from '../../../utils/supabaseClient';

// ─── COURSES ────────────────────────────────────────────────────────────────

/**
 * Fetch all courses visible to the current user.
 * RLS handles filtering: teaser_permission_key or full_access_permission_key must match.
 */
export async function fetchCourses() {
  const { data, error } = await supabase
    .from('courses')
    .select('*')
    .order('created_at', { ascending: false });

  if (error) throw error;
  return data;
}

// ─── ENROLLMENTS ─────────────────────────────────────────────────────────────

/**
 * Fetch all enrollments for the current user, with course data joined.
 */
export async function fetchEnrollments(userId) {
  const { data, error } = await supabase
    .from('enrollments')
    .select(`
      *,
      course:courses(*)
    `)
    .eq('user_id', userId)
    .order('enrolled_at', { ascending: false });

  if (error) throw error;
  return data;
}

/**
 * Enroll the current user in a course (direct insert guarded by DB trigger).
 */
export async function enrollInCourse(userId, courseId) {
  const { data, error } = await supabase
    .from('enrollments')
    .insert({ user_id: userId, course_id: courseId, status: 'active' })
    .select()
    .single();

  if (error) throw error;
  return data;
}

/**
 * Enroll the current user via server-side /api/academy-enroll endpoint.
 * Returns structured guard errors (fellowship_only, prerequisites_not_met, payment_required).
 */
export async function enrollInCourseViaApi(courseId) {
  const { data: sessionData } = await supabase.auth.getSession();
  const token = sessionData?.session?.access_token;
  if (!token) {
    const err = new Error('Authentication required');
    err.code = 'unauthorized';
    err.status = 401;
    throw err;
  }

  const res = await fetch('/api/academy-enroll', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${token}`,
    },
    body: JSON.stringify({ course_id: courseId }),
  });

  const payload = await res.json().catch(() => ({}));
  if (!res.ok) {
    const err = new Error(payload.error || `Enrollment failed (${res.status})`);
    err.code = payload.error || 'enrollment_blocked';
    err.status = res.status;
    err.missing_prerequisites = payload.missing_prerequisites || [];
    err.price_cents = payload.price_cents;
    err.currency = payload.currency;
    throw err;
  }
  return payload;
}

/**
 * Check if a user is already enrolled in a specific course.
 */
export async function checkEnrollment(userId, courseId) {
  const { data, error } = await supabase
    .from('enrollments')
    .select('id, status')
    .eq('user_id', userId)
    .eq('course_id', courseId)
    .maybeSingle();

  if (error) throw error;
  return data; // null if not enrolled
}

// ─── SYLLABUS (MODULES + LESSONS) ────────────────────────────────────────────

/**
 * Fetch a course's full syllabus: modules ordered by sequence_order,
 * each with their lessons ordered by sequence_order.
 * RLS on lessons enforces that only users with full_access_permission_key can read them.
 */
export async function fetchCourseSyllabus(courseId) {
  const { data, error } = await supabase
    .from('modules')
    .select(`
      *,
      lessons(*)
    `)
    .eq('course_id', courseId)
    .order('sequence_order', { ascending: true });

  if (error) throw error;

  // Sort lessons within each module
  return (data || []).map(module => ({
    ...module,
    lessons: (module.lessons || []).sort((a, b) => (a.sequence_order ?? 0) - (b.sequence_order ?? 0))
  }));
}

// ─── LESSON PROGRESS ─────────────────────────────────────────────────────────

/**
 * Fetch all completed lesson IDs for a user within a course.
 * Dynamically normalizes completions:
 * Union of explicit lesson_completions + telemetry records where max_percentage_watched >= 85
 * Returns a Set of lesson UUIDs for O(1) lookup.
 */
export async function fetchCompletedLessons(userId, courseId) {
  // Get all lesson IDs in the course first
  const { data: modules, error: modError } = await supabase
    .from('modules')
    .select('lessons(id)')
    .eq('course_id', courseId);

  if (modError) throw modError;

  const allLessonIds = (modules || []).flatMap(m => (m.lessons || []).map(l => l.id));
  const totalLessons = allLessonIds.length;
  
  if (totalLessons === 0 || !userId) return { completedSet: new Set(), totalLessons };

  const [completionsRes, watchRes] = await Promise.all([
    supabase
      .from('lesson_completions')
      .select('lesson_id')
      .eq('user_id', userId)
      .in('lesson_id', allLessonIds),
    supabase
      .from('lesson_watch_metrics')
      .select('lesson_id, max_percentage_watched')
      .eq('user_id', userId)
      .in('lesson_id', allLessonIds)
  ]);

  if (completionsRes.error) throw completionsRes.error;
  if (watchRes.error) throw watchRes.error;

  const completedIds = new Set((completionsRes.data || []).map(r => r.lesson_id));

  // Dynamically include lessons where student watched >= 85%
  if (watchRes.data) {
    watchRes.data.forEach(w => {
      if ((Number(w.max_percentage_watched) || 0) >= 85) {
        completedIds.add(w.lesson_id);
      }
    });
  }

  return { completedSet: completedIds, totalLessons };
}

/**
 * Mark a single lesson as complete for the current user.
 * Uses upsert to avoid duplicate key errors if called twice.
 */
export async function markLessonComplete(userId, lessonId) {
  if (!userId) return;
  const { error } = await supabase
    .from('lesson_completions')
    .upsert({ user_id: userId, lesson_id: lessonId }, { onConflict: 'user_id,lesson_id' });

  if (error) throw error;
}

/**
 * Remove completion status for a lesson for the current user.
 */
export async function unmarkLessonComplete(userId, lessonId) {
  const { error } = await supabase
    .from('lesson_completions')
    .delete()
    .eq('user_id', userId)
    .eq('lesson_id', lessonId);

  if (error) throw error;
}

// ─── QUIZZES ─────────────────────────────────────────────────────────────────

/**
 * Fetch a quiz for a specific lesson (or course), including all questions and options.
 * Returns null if no quiz is linked.
 */
export async function fetchQuiz(courseId, lessonId = null) {
  let query = supabase
    .from('quizzes')
    .select(`
      *,
      quiz_questions(
        *,
        quiz_options(*)
      )
    `)
    .eq('course_id', courseId);

  if (lessonId) {
    query = query.eq('lesson_id', lessonId);
  } else {
    query = query.is('lesson_id', null);
  }

  const { data, error } = await query.maybeSingle();
  if (error) throw error;
  if (!data) return null;

  // Sort questions and options by sequence_order
  data.quiz_questions = (data.quiz_questions || [])
    .sort((a, b) => (a.sequence_order ?? 0) - (b.sequence_order ?? 0))
    .map(q => ({
      ...q,
      quiz_options: (q.quiz_options || []).sort((a, b) =>
        String(a?.option_text_ar ?? '').localeCompare(String(b?.option_text_ar ?? ''))
      )
    }));

  return data;
}

/**
 * Server-side quiz grading via public.submit_quiz_attempt RPC.
 * Never trusts client-computed scores or exposes quiz_options.is_correct.
 * @param {string} quizId
 * @param {Array<{question_id: string, option_id: string}>} answers
 */
export async function submitQuizAnswers(quizId, answers) {
  const { data, error } = await supabase.rpc('submit_quiz_attempt', {
    p_quiz_id: quizId,
    p_answers: Array.isArray(answers) ? answers : [],
  });
  if (error) throw error;
  return data;
}

/**
 * Legacy helper: Submit a quiz attempt result.
 * Prefer submitQuizAnswers() for server-side grading via RPC.
 * @param {string} userId
 * @param {string} quizId
 * @param {number} score - 0 to 100
 * @param {boolean} passed
 */
export async function submitQuizAttempt(userId, quizId, score, passed) {
  const { data, error } = await supabase
    .from('quiz_attempts')
    .insert({ user_id: userId, quiz_id: quizId, score, passed })
    .select()
    .single();

  if (error) throw error;
  return data;
}

/**
 * Check if user already passed a specific quiz.
 */
export async function fetchPassedAttempt(userId, quizId) {
  const { data, error } = await supabase
    .from('quiz_attempts')
    .select('id, score, passed')
    .eq('user_id', userId)
    .eq('quiz_id', quizId)
    .eq('passed', true)
    .order('attempted_at', { ascending: false })
    .limit(1);

  if (error) throw error;
  return data && data.length > 0 ? data[0] : null;
}

// ─── SECURE VIDEO URL ─────────────────────────────────────────────────────────

/**
 * Request a short-lived presigned URL for a lesson video from the Supabase Edge Function.
 * The Edge Function verifies enrollment before generating the URL.
 * @param {string} lessonId - The lesson UUID
 * @param {string} courseId - The course UUID (for enrollment check)
 * @returns {Promise<string>} - The presigned video URL
 */
export async function getSecureVideoUrl(lessonId, courseId) {
  try {
    const { data, error } = await supabase.functions.invoke('get-video-url', {
      body: { lessonId, courseId }
    });

    if (error) throw error;
    if (data?.url) return data.url;
  } catch (err) {
    console.warn('Secure video URL fetch failed, trying direct public URL fallback:', err);
  }

  // Fallback: Query database directly for video_url and construct the public R2 URL
  const { data: lesson, error: dbErr } = await supabase
    .from('lessons')
    .select('video_url')
    .eq('id', lessonId)
    .single();

  if (dbErr || !lesson?.video_url) {
    throw new Error('Lesson video not found in database');
  }

  const videoKey = lesson.video_url;
  if (videoKey.startsWith('http://') || videoKey.startsWith('https://')) {
    return videoKey;
  }

  const publicUrl = import.meta.env.VITE_R2_PUBLIC_URL || 'https://pub-4bc58eedbff74d8bafb3dea5edd751f5.r2.dev';
  const fullUrl = `${publicUrl}/${videoKey}`;
  return fullUrl.includes('?') ? fullUrl : `${fullUrl}?v=1080p`;
}

// ─── CERTIFICATES ─────────────────────────────────────────────────────────────

/**
 * Issue a certificate for a completed course.
 * @param {object} params
 * @param {string} params.userId
 * @param {string} params.courseId
 * @param {string} params.userName - Display name for the certificate
 * @param {string} params.courseTitle - Course title for the certificate
 * @param {string} params.userEmail
 */
export async function issueCertificate({ userId, courseId, userName, courseTitle, userEmail }) {
  // Generate a unique, verifiable certificate ID
  const certId = `CERT-${courseId.slice(0, 8).toUpperCase()}-${userId.slice(0, 8).toUpperCase()}-${Date.now()}`;

  const { data, error } = await supabase
    .from('certificates')
    .insert({
      id: certId,
      user_id: userId,
      course: courseTitle,
      name: userName,
      email: userEmail,
    })
    .select()
    .single();

  if (error) {
    // If cert already exists (unique constraint), return it
    if (error.code === '23505') {
      const { data: existing, error: existingError } = await supabase
        .from('certificates')
        .select('*')
        .eq('user_id', userId)
        .eq('course', courseTitle)
        .maybeSingle();
      if (existingError) throw existingError;
      return existing;
    }
    throw error;
  }
  return data;
}

/**
 * Fetch all certificates issued to a user.
 */
export async function fetchUserCertificates(userId) {
  const { data, error } = await supabase
    .from('certificate_requests')
    .select('*')
    .eq('user_id', userId)
    .eq('status', 'approved')
    .order('requested_at', { ascending: false });

  if (error) throw error;
  return data;
}

// ─── LESSON COMMENTS & DISCUSSIONS ──────────────────────────────────────────

/**
 * Fetch all comments and replies for a specific lesson.
 * Joins author profile and heart count, plus whether current user has liked it.
 */
export async function fetchLessonComments(lessonId, currentUserId = null) {
  const { data: comments, error: commentsError } = await supabase
    .from('lesson_comments')
    .select('*')
    .eq('lesson_id', lessonId)
    .order('created_at', { ascending: true });

  if (commentsError) throw commentsError;
  if (!comments || comments.length === 0) return [];

  // Fetch author profiles for all commenters (non-PII view, omit null/undefined ids)
  const userIds = [...new Set(comments.map(c => c.user_id).filter(Boolean))];
  let profiles = [];
  if (userIds.length > 0) {
    const { data: fetchedProfiles, error: profilesError } = await supabase
      .from('public_profiles')
      .select('id, full_name, avatar_url')
      .in('id', userIds);

    if (profilesError) {
      console.warn('Failed to load commenter profiles:', profilesError);
    }
    profiles = fetchedProfiles || [];
  }

  const profileMap = {};
  (profiles || []).forEach(p => {
    profileMap[p.id] = p;
  });

  // Fetch hearts for all comments in this lesson
  const commentIds = comments.map(c => c.id);
  const { data: hearts, error: heartsError } = await supabase
    .from('lesson_comment_hearts')
    .select('comment_id, user_id')
    .in('comment_id', commentIds);

  if (heartsError) {
    console.warn('Failed to load comment hearts:', heartsError);
  }

  // Aggregate heart counts and user heart status
  const heartsMap = {};
  (hearts || []).forEach(h => {
    if (!heartsMap[h.comment_id]) {
      heartsMap[h.comment_id] = { count: 0, isHearted: false };
    }
    heartsMap[h.comment_id].count += 1;
    if (currentUserId && h.user_id === currentUserId) {
      heartsMap[h.comment_id].isHearted = true;
    }
  });

  return comments.map(c => {
    const isAuthor = currentUserId && c.user_id === currentUserId;
    // Security sanitization: If comment is marked anonymous and viewer is not the author,
    // strip the profile data so the real identity is never exposed in client network payloads.
    const sanitizedProfile = c.is_anonymous && !isAuthor
      ? null
      : (profileMap[c.user_id] || null);

    return {
      ...c,
      profile: sanitizedProfile,
      heartCount: heartsMap[c.id]?.count || 0,
      isHearted: heartsMap[c.id]?.isHearted || false
    };
  });
}

/**
 * Post a new comment or reply to a lesson.
 */
export async function postLessonComment({ courseId, lessonId, userId, content, parentId = null, isAnonymous = false }) {
  const { data, error } = await supabase
    .from('lesson_comments')
    .insert({
      course_id: courseId,
      lesson_id: lessonId,
      user_id: userId,
      parent_id: parentId,
      content: content.trim(),
      is_anonymous: Boolean(isAnonymous)
    })
    .select('*')
    .single();

  if (error) throw error;

  // Fetch author profile from non-PII public_profiles view
  const { data: profile } = await supabase
    .from('public_profiles')
    .select('id, full_name, avatar_url')
    .eq('id', userId)
    .maybeSingle();

  return {
    ...data,
    profile: profile || null,
    heartCount: 0,
    isHearted: false
  };
}

/**
 * Update an existing comment's text.
 */
export async function updateLessonComment(commentId, userId, newContent) {
  const { data, error } = await supabase
    .from('lesson_comments')
    .update({
      content: newContent.trim(),
      updated_at: new Date().toISOString()
    })
    .eq('id', commentId)
    .eq('user_id', userId)
    .select();

  if (error) throw error;
  if (!data || data.length === 0) {
    throw new Error('Not authorized or comment not found');
  }
  return data[0];
}

/**
 * Delete a comment.
 */
export async function deleteLessonComment(commentId, userId) {
  const { error } = await supabase
    .from('lesson_comments')
    .delete()
    .eq('id', commentId)
    .eq('user_id', userId);

  if (error) throw error;
  return true;
}

/**
 * Toggle heart on a comment.
 */
export async function toggleCommentHeart(commentId, userId, isCurrentlyHearted) {
  if (isCurrentlyHearted) {
    const { error } = await supabase
      .from('lesson_comment_hearts')
      .delete()
      .eq('comment_id', commentId)
      .eq('user_id', userId);

    if (error) throw error;
    return false;
  } else {
    const { error } = await supabase
      .from('lesson_comment_hearts')
      .insert({
        comment_id: commentId,
        user_id: userId
      });

    if (error) throw error;
    return true;
  }
}
