import { useState, useEffect, useRef } from 'preact/hooks';
import { supabase } from '../../../../utils/supabaseClient';
import { uploadFileToR2 } from '../../../../utils/s3Client';
import { GlassCard } from '../../../shared/components/GlassCard';
import { PageBanner } from '../../../shared/components/PageBanner';
import { Button } from '../../../shared/components/Button';
import { useAuth } from '../../../auth/hooks/useAuth';
import { 
  adminFetchAllCourses, 
  adminCreateCourse, 
  adminUpdateCourse, 
  adminDeleteCourse,
  adminFetchModules,
  adminCreateModule,
  adminUpdateModule,
  adminDeleteModule,
  adminCreateLesson,
  adminUpdateLesson,
  adminDeleteLesson,
  adminFetchFullQuiz,
  adminCreateQuiz,
  adminCreateQuestion,
  adminCreateOption,
  adminDeleteQuiz,
  adminDeleteQuestion,
  adminFetchCourseDisciplines,
  adminSetCourseDisciplines,
} from '../../services/adminLmsService';
import { fetchActiveDisciplines } from '../../services/academyCatalogService';
import './CourseBuilderPage.css';
import { useLmsDragDrop } from '../../hooks/useLmsDragDrop';
import { RichTextEditor } from '../../../shared/components/RichTextEditor';
import { AdminSubmissionsModal } from './AdminSubmissionsModal';

const convertToWebP = (file) => {
  return new Promise((resolve, reject) => {
    if (!file.type.startsWith('image/') || file.type === 'image/webp') {
      resolve(file); // Don't convert if it's already webp or not an image
      return;
    }
    const img = new Image();
    const objectUrl = URL.createObjectURL(file);
    img.onload = () => {
      const canvas = document.createElement('canvas');
      canvas.width = img.width;
      canvas.height = img.height;
      const ctx = canvas.getContext('2d');
      ctx.drawImage(img, 0, 0);
      canvas.toBlob((blob) => {
        URL.revokeObjectURL(objectUrl);
        const webpFile = new File([blob], file.name.replace(/\.[^/.]+$/, "") + ".webp", { type: "image/webp" });
        resolve(webpFile);
      }, "image/webp", 0.85);
    };
    img.onerror = (e) => {
      URL.revokeObjectURL(objectUrl);
      reject(e);
    };
    img.src = objectUrl;
  });
};

export function CourseBuilderPage({ lang = 'ar', onNavigate }) {
  const { hasPermission, authLoading, userProfile } = useAuth();
  const canManage = hasPermission('manage:any_course');

  // List of courses
  const [courses, setCourses] = useState([]);
  const [loadingCourses, setLoadingCourses] = useState(true);

  // Selected entities for editing/building
  const [selectedCourse, setSelectedCourse] = useState(null);
  const [modules, setModules] = useState([]);
  const [loadingModules, setLoadingModules] = useState(false);
  const [modulesError, setModulesError] = useState('');

  // Modal / Form state for Course
  const [showCourseModal, setShowCourseModal] = useState(false);
  const [editingCourse, setEditingCourse] = useState(null); // null = new course
  const [courseForm, setCourseForm] = useState({
    title_ar: '',
    title_en: '',
    description_ar: '',
    description_en: '',
    category: 'Climate & Health',
    cover_image: '',
    duration: '',
    full_access_permission_key: 'view:all_courses',
    teaser_permission_key: 'view:free_content',
    level: 'beginner',
    language: 'bilingual',
    price_cents: 0,
    currency: 'USD',
    is_fellowship_only: false,
    is_published: true,
    estimated_minutes: '',
    completion_rules: {
      require_all_lessons: true,
      min_quiz_score: null,
      require_final_assessment: false,
    },
  });
  const [availableDisciplines, setAvailableDisciplines] = useState([]);
  const [selectedDisciplineIds, setSelectedDisciplineIds] = useState([]);
  const courseDiscReqRef = useRef(0);

  // Modal / Form state for Module
  const [showModuleModal, setShowModuleModal] = useState(false);
  const [editingModule, setEditingModule] = useState(null);
  const [moduleForm, setModuleForm] = useState({
    title_ar: '',
    title_en: '',
    sequence_order: 1
  });

  // Modal / Form state for Lesson
  const [showLessonModal, setShowLessonModal] = useState(false);
  const [editingLesson, setEditingLesson] = useState(null);
  const [lessonModuleId, setLessonModuleId] = useState(null);
  const [lessonForm, setLessonForm] = useState({
    title_ar: '',
    title_en: '',
    content_ar: '',
    content_en: '',
    duration: '',
    sequence_order: 1
  });
  const [activeLessonTab, setActiveLessonTab] = useState('content'); // 'content' or 'quiz'
  const [activeLangTab, setActiveLangTab] = useState('ar'); // 'ar' or 'en'

  // R2 Video Upload State
  const [uploadProgress, setUploadProgress] = useState(null);
  const [uploadError, setUploadError] = useState('');
  const [uploadingCover, setUploadingCover] = useState(false);
  const [isUploadingMedia, setIsUploadingMedia] = useState(false);

  // Quiz Builder State (attached to active editing lesson or loaded on demand)
  const [quiz, setQuiz] = useState(null);
  const [loadingQuiz, setLoadingQuiz] = useState(false);
  const [newQuestionTextAr, setNewQuestionTextAr] = useState('');
  const [newQuestionTextEn, setNewQuestionTextEn] = useState('');
  const [newQuestionPoints, setNewQuestionPoints] = useState(10);
  const [newOptions, setNewOptions] = useState([
    { textAr: '', textEn: '', isCorrect: false },
    { textAr: '', textEn: '', isCorrect: false },
    { textAr: '', textEn: '', isCorrect: false },
    { textAr: '', textEn: '', isCorrect: false }
  ]);

  const {
    draggedLessonId,
    draggedModuleId,
    handleLessonDragStart,
    handleLessonDragOver,
    handleLessonDrop,
    handleLessonListDrop,
    handleModuleDragStart,
    handleModuleDragOver,
    handleModuleDrop
  } = useLmsDragDrop({ modules, setModules, selectedCourse });

  const [permissions, setPermissions] = useState([]);
  const [showSubmissionsModal, setShowSubmissionsModal] = useState(false);

  useEffect(() => {
    if (canManage) {
      loadCourses();
      loadPermissions();
    }
  }, [canManage]);

  async function loadPermissions() {
    try {
      const { data, error } = await supabase
        .from('permissions')
        .select('perm_key')
        .order('perm_key', { ascending: true });
      if (error) throw error;
      if (data && data.length > 0) {
        setPermissions(data.map(p => p.perm_key));
      } else {
        setPermissions([
          'view:all_courses',
          'view:free_content',
          'view:public_content',
          'apply:specialized_roles'
        ]);
      }
    } catch (err) {
      console.error(err);
      setPermissions([
        'view:all_courses',
        'view:free_content',
        'view:public_content',
        'apply:specialized_roles'
      ]);
    }
  }

  async function loadCourses() {
    setLoadingCourses(true);
    try {
      const data = await adminFetchAllCourses();
      setCourses(data || []);
    } catch (err) {
      console.error(err);
      alert('Error fetching courses: ' + (err.message || JSON.stringify(err)));
    } finally {
      setLoadingCourses(false);
    }
  }

  async function handleSelectCourse(course) {
    setSelectedCourse(course);
    setLoadingModules(true);
    setModulesError('');
    try {
      const data = await adminFetchModules(course.id);
      setModules(data || []);
    } catch (err) {
      console.error(err);
      setModules([]);
      setModulesError(
        lang === 'ar'
          ? 'حدث خطأ أثناء تحميل وحدات المساق.'
          : 'Failed to load course modules.'
      );
    } finally {
      setLoadingModules(false);
    }
  }

  // ─── Course Save/Edit ───
  async function saveCourse(e) {
    e.preventDefault();
    try {
      const payload = {
        ...courseForm,
        price_cents: Math.max(0, Math.round(Number(courseForm.price_cents) || 0)),
        estimated_minutes: courseForm.estimated_minutes === '' || courseForm.estimated_minutes === null
          ? null
          : Math.max(0, Math.round(Number(courseForm.estimated_minutes) || 0)),
      };
      let saved;
      if (editingCourse) {
        saved = await adminUpdateCourse(editingCourse.id, payload);
      } else {
        saved = await adminCreateCourse(payload);
      }
      const targetCourseId = saved?.id || editingCourse?.id;
      if (targetCourseId && typeof adminSetCourseDisciplines === 'function') {
        try {
          await adminSetCourseDisciplines(targetCourseId, selectedDisciplineIds);
        } catch (discErr) {
          console.warn('Failed to save course disciplines:', discErr);
          alert(lang === 'ar' ? 'تم حفظ المساق، لكن تعذر حفظ التخصصات المرتبطة.' : 'Course saved, but failed to save discipline tags.');
        }
      }
      setShowCourseModal(false);
      loadCourses();
      setSelectedCourse(null);
      setModules([]);
    } catch (err) {
      console.error(err);
      alert('Failed to save course: ' + (err.message || JSON.stringify(err)));
    }
  }

  async function deleteCourse(id) {
    if (!confirm('Are you sure you want to delete this course and all associated modules/lessons/quizzes?')) return;
    try {
      await adminDeleteCourse(id);
      loadCourses();
      if (selectedCourse?.id === id) {
        setSelectedCourse(null);
        setModules([]);
      }
    } catch (err) {
      console.error(err);
      alert('Failed to delete course: ' + (err.message || JSON.stringify(err)));
    }
  }

  function handleEditCourse(course) {
    setEditingCourse(course);
    setCourseForm({
      title_ar: course.title_ar,
      title_en: course.title_en || '',
      description_ar: course.description_ar || '',
      description_en: course.description_en || '',
      category: course.category || 'Climate & Health',
      cover_image: course.cover_image || '',
      duration: course.duration || '',
      full_access_permission_key: course.full_access_permission_key || 'view:all_courses',
      teaser_permission_key: course.teaser_permission_key || 'view:free_content',
      level: course.level || 'beginner',
      language: course.language || 'bilingual',
      price_cents: Number(course.price_cents) || 0,
      currency: course.currency || 'USD',
      is_fellowship_only: Boolean(course.is_fellowship_only),
      is_published: course.is_published !== false,
      estimated_minutes: course.estimated_minutes ?? '',
      completion_rules: {
        require_all_lessons: course.completion_rules?.require_all_lessons !== false,
        min_quiz_score: course.completion_rules?.min_quiz_score ?? null,
        require_final_assessment: Boolean(course.completion_rules?.require_final_assessment),
      },
    });
    setSelectedDisciplineIds([]);
    const reqId = ++courseDiscReqRef.current;
    if (typeof fetchActiveDisciplines === 'function') {
      fetchActiveDisciplines().then((d) => {
        if (reqId === courseDiscReqRef.current) setAvailableDisciplines(Array.isArray(d) ? d : []);
      }).catch(() => {});
    }
    if (typeof adminFetchCourseDisciplines === 'function' && course?.id) {
      adminFetchCourseDisciplines(course.id).then((ids) => {
        if (reqId === courseDiscReqRef.current) setSelectedDisciplineIds(Array.isArray(ids) ? ids : []);
      }).catch(() => {});
    }
    setShowCourseModal(true);
  }



  // ─── Module Save/Edit ───
  async function saveModule(e) {
    e.preventDefault();
    try {
      if (editingModule) {
        await adminUpdateModule(editingModule.id, moduleForm);
      } else {
        await adminCreateModule({
          ...moduleForm,
          course_id: selectedCourse.id
        });
      }
      setShowModuleModal(false);
      handleSelectCourse(selectedCourse);
    } catch (err) {
      console.error(err);
      alert('Failed to save module: ' + (err.message || JSON.stringify(err)));
    }
  }

  async function deleteModule(id) {
    if (!confirm('Delete module and all lessons?')) return;
    try {
      await adminDeleteModule(id);
      handleSelectCourse(selectedCourse);
    } catch (err) {
      console.error(err);
      alert('Failed to delete module: ' + (err.message || JSON.stringify(err)));
    }
  }

  // ─── Lesson Save/Edit ───
  async function openLessonModalForNew(modId, isExam = false) {
    setEditingLesson(null);
    setLessonModuleId(modId);
    setLessonForm({
      title_ar: '',
      title_en: '',
      content_ar: '',
      content_en: '',
      duration: '',
      is_quiz: isExam,
      sequence_order: (modules.find(m => m.id === modId)?.lessons?.length || 0) + 1
    });
    setQuiz(null);
    setActiveLessonTab(isExam ? 'quiz' : 'content');
    setShowLessonModal(true);
  }

  async function openLessonModalForEdit(lesson, modId) {
    setEditingLesson(lesson);
    setLessonModuleId(modId);
    setLessonForm({
      title_ar: lesson.title_ar,
      title_en: lesson.title_en || '',
      content_ar: lesson.content_ar || '',
      content_en: lesson.content_en || '',
      duration: lesson.duration || '',
      is_quiz: lesson.is_quiz || false,
      sequence_order: lesson.sequence_order || 1
    });
    setActiveLessonTab(lesson.is_quiz ? 'quiz' : 'content');
    setShowLessonModal(true);
    loadLessonQuiz(lesson.id);
  }

  async function loadLessonQuiz(lessonId) {
    setLoadingQuiz(true);
    try {
      const q = await adminFetchFullQuiz(lessonId);
      setQuiz(q);
    } catch (err) {
      console.error(err);
    } finally {
      setLoadingQuiz(false);
    }
  }

  async function saveLesson(e) {
    e.preventDefault();
    try {
      let savedLesson;
      if (editingLesson) {
        savedLesson = await adminUpdateLesson(editingLesson.id, lessonForm);
      } else {
        savedLesson = await adminCreateLesson({
          ...lessonForm,
          module_id: lessonModuleId
        });
      }
      setShowLessonModal(false);
      handleSelectCourse(selectedCourse);
    } catch (err) {
      console.error(err);
      alert('Failed to save lesson: ' + (err.message || JSON.stringify(err)));
    }
  }

  async function deleteLesson(id) {
    if (!confirm('Delete lesson?')) return;
    try {
      await adminDeleteLesson(id);
      handleSelectCourse(selectedCourse);
    } catch (err) {
      console.error(err);
      alert('Failed to delete lesson: ' + (err.message || JSON.stringify(err)));
    }
  }

  // ─── Video R2 Upload ───
  async function handleVideoUpload(e) {
    const file = e.target.files?.[0];
    if (!file) return;

    setUploadProgress(0);
    setUploadError('');
    try {
      const videoKey = await uploadVideoToR2(file, (progress) => {
        setUploadProgress(progress);
      });
      setLessonForm(prev => ({ ...prev, video_url: videoKey }));
      setUploadProgress(null);
    } catch (err) {
      console.error(err);
      setUploadError('Failed to upload video to Cloudflare R2.');
      setUploadProgress(null);
    }
  }

  async function handleCoverUpload(e) {
    const file = e.target.files?.[0];
    if (!file) return;
    setUploadingCover(true);
    try {
      const webpFile = await convertToWebP(file);
      const publicUrl = await uploadFileToR2(webpFile, 'course_covers');
      if (publicUrl) {
        setCourseForm(prev => ({ ...prev, cover_image: publicUrl }));
      }
    } catch (err) {
      console.error(err);
      alert('Failed to upload cover image: ' + (err.message || JSON.stringify(err)));
    } finally {
      setUploadingCover(false);
    }
  }

  // ─── Quiz Actions ───
  async function createQuiz() {
    if (!editingLesson) return;
    try {
      const q = await adminCreateQuiz({
        lesson_id: editingLesson.id,
        course_id: selectedCourse.id,
        title_ar: `اختبار - ${editingLesson.title_ar}`,
        title_en: `Quiz - ${editingLesson.title_en || editingLesson.title_ar}`,
        passing_score: 80
      });
      setQuiz({ ...q, quiz_questions: [] });
    } catch (err) {
      console.error(err);
      alert('Failed to create quiz: ' + (err.message || JSON.stringify(err)));
    }
  }

  async function addQuestionToQuiz() {
    if (!quiz) return;
    if (!newQuestionTextAr.trim()) return;

    // Validate options
    const correctCount = newOptions.filter(o => o.isCorrect).length;
    if (correctCount < 1) {
      alert(lang === 'ar' ? 'يجب تحديد خيار صحيح واحد على الأقل.' : 'You must select at least one correct option.');
      return;
    }

    try {
      const q = await adminCreateQuestion({
        quiz_id: quiz.id,
        question_text_ar: newQuestionTextAr,
        question_text_en: newQuestionTextEn,
        points: newQuestionPoints,
        sequence_order: (quiz.quiz_questions?.length || 0) + 1
      });

      const optionsToCreate = newOptions.filter(o => o.textAr.trim()).map((o, idx) => ({
        question_id: q.id,
        option_text_ar: o.textAr,
        option_text_en: o.textEn,
        is_correct: o.isCorrect
      }));

      const createdOptions = [];
      for (const opt of optionsToCreate) {
        const created = await adminCreateOption(opt);
        createdOptions.push(created);
      }

      const updatedQuestions = [
        ...(quiz.quiz_questions || []),
        { ...q, quiz_options: createdOptions }
      ];

      setQuiz({ ...quiz, quiz_questions: updatedQuestions });

      // Clear input form
      setNewQuestionTextAr('');
      setNewQuestionTextEn('');
      setNewOptions([
        { textAr: '', textEn: '', isCorrect: false },
        { textAr: '', textEn: '', isCorrect: false },
        { textAr: '', textEn: '', isCorrect: false },
        { textAr: '', textEn: '', isCorrect: false }
      ]);
    } catch (err) {
      console.error(err);
      alert('Failed to add question: ' + (err.message || JSON.stringify(err)));
    }
  }

  async function prefillTestQuestions() {
    if (!quiz) return;
    try {
      // 1. True/False
      const q1 = await adminCreateQuestion({ quiz_id: quiz.id, question_text_ar: 'سؤال صح وخطأ', question_text_en: 'True / False Question', points: 10, sequence_order: 1 });
      await adminCreateOption({ question_id: q1.id, option_text_ar: 'صح', option_text_en: 'True', is_correct: true });
      await adminCreateOption({ question_id: q1.id, option_text_ar: 'خطأ', option_text_en: 'False', is_correct: false });

      // 2. 2 True out of 4
      const q2 = await adminCreateQuestion({ quiz_id: quiz.id, question_text_ar: 'اختر إجابتين صحيحتين', question_text_en: '2 Correct Options', points: 10, sequence_order: 2 });
      await adminCreateOption({ question_id: q2.id, option_text_ar: 'صحيح ١', option_text_en: 'Correct 1', is_correct: true });
      await adminCreateOption({ question_id: q2.id, option_text_ar: 'خاطئ ١', option_text_en: 'Wrong 1', is_correct: false });
      await adminCreateOption({ question_id: q2.id, option_text_ar: 'صحيح ٢', option_text_en: 'Correct 2', is_correct: true });
      await adminCreateOption({ question_id: q2.id, option_text_ar: 'خاطئ ٢', option_text_en: 'Wrong 2', is_correct: false });

      // 3. 1 True out of 7
      const q3 = await adminCreateQuestion({ quiz_id: quiz.id, question_text_ar: 'خيار واحد صحيح من ٧', question_text_en: '1 Correct out of 7', points: 10, sequence_order: 3 });
      await adminCreateOption({ question_id: q3.id, option_text_ar: 'خاطئ', option_text_en: 'Wrong', is_correct: false });
      await adminCreateOption({ question_id: q3.id, option_text_ar: 'خاطئ', option_text_en: 'Wrong', is_correct: false });
      await adminCreateOption({ question_id: q3.id, option_text_ar: 'خاطئ', option_text_en: 'Wrong', is_correct: false });
      await adminCreateOption({ question_id: q3.id, option_text_ar: 'خاطئ', option_text_en: 'Wrong', is_correct: false });
      await adminCreateOption({ question_id: q3.id, option_text_ar: 'صحيح', option_text_en: 'Correct', is_correct: true });
      await adminCreateOption({ question_id: q3.id, option_text_ar: 'خاطئ', option_text_en: 'Wrong', is_correct: false });
      await adminCreateOption({ question_id: q3.id, option_text_ar: 'خاطئ', option_text_en: 'Wrong', is_correct: false });

      // Reload quiz
      loadLessonQuiz(editingLesson.id);
    } catch (err) {
      console.error(err);
      alert('Failed to prefill: ' + err.message);
    }
  }

  async function removeQuestion(questionId) {
    if (!confirm('Remove this question?')) return;
    try {
      await adminDeleteQuestion(questionId);
      setQuiz({
        ...quiz,
        quiz_questions: quiz.quiz_questions.filter(q => q.id !== questionId)
      });
    } catch (err) {
      console.error(err);
      alert('Failed to remove question: ' + (err.message || JSON.stringify(err)));
    }
  }

  if (authLoading) {
    return (
      <div style={{ padding: '120px 20px', minHeight: '100vh', display: 'flex', alignItems: 'center', justifyContent: 'center', background: '#f8fafc' }}>
        <h2 style={{ color: '#0b2849' }}>{lang === 'ar' ? 'جاري التحقق من الصلاحيات...' : 'Checking Permissions...'}</h2>
      </div>
    );
  }

  if (!canManage) {
    return (
      <div style={{ padding: '120px 20px', minHeight: '100vh', display: 'flex', alignItems: 'center', justifyContent: 'center', background: '#f8fafc' }}>
        <GlassCard style={{ padding: '40px', textAlign: 'center', color: '#0b2849' }}>
          <h2>{lang === 'ar' ? 'غير مصرح بالدخول' : 'Access Denied'}</h2>
          <p>{lang === 'ar' ? 'ليس لديك صلاحيات لإدارة المساقات.' : 'You do not have permissions to manage courses.'}</p>
        </GlassCard>
      </div>
    );
  }

  return (
    <div className={`course-builder-page ${lang === 'ar' ? 'rtl' : 'ltr'}`}>
      {/* Header Banner */}
      <PageBanner
        className="cb-banner"
        title={lang === 'ar' ? 'منشئ ومنظم المساقات' : 'Course & Curriculum Builder'}
        subtitle={lang === 'ar' ? 'إدارة المناهج، الدروس، الفيديوهات والتقييمات' : 'Manage curriculum, lessons, videos, and quizzes'}
        maxWidth="1200px"
        style={{ padding: '50px 20px 50px 20px', boxShadow: 'none' }}
      />

      <div className="cb-container">
        <div className="cb-layout">
          
          {/* ─── Column 1: Courses list ─── */}
          <GlassCard className="cb-card cb-list-card">
            <div className="cb-card-header">
              <h3>{lang === 'ar' ? 'قائمة المساقات' : 'Courses'}</h3>
              <Button variant="gradient" onClick={() => {
                setEditingCourse(null);
                setSelectedDisciplineIds([]);
                const reqId = ++courseDiscReqRef.current;
                if (typeof fetchActiveDisciplines === 'function') {
                  fetchActiveDisciplines().then((d) => {
                    if (reqId === courseDiscReqRef.current) setAvailableDisciplines(Array.isArray(d) ? d : []);
                  }).catch(() => {});
                }
                setCourseForm({
                  title_ar: '',
                  title_en: '',
                  description_ar: '',
                  description_en: '',
                  category: 'Climate & Health',
                  cover_image: '',
                  duration: '',
                  full_access_permission_key: 'view:all_courses',
                  teaser_permission_key: 'view:free_content',
                  level: 'beginner',
                  language: 'bilingual',
                  price_cents: 0,
                  currency: 'USD',
                  is_fellowship_only: false,
                  is_published: true,
                  estimated_minutes: '',
                  completion_rules: {
                    require_all_lessons: true,
                    min_quiz_score: null,
                    require_final_assessment: false,
                  },
                });
                setShowCourseModal(true);
              }} style={{ fontSize: '12.5px', padding: '6px 14px' }}>
                + {lang === 'ar' ? 'مساق جديد' : 'New Course'}
              </Button>
            </div>

            {loadingCourses ? (
              <div className="cb-loading">{lang === 'ar' ? 'جاري التحميل...' : 'Loading courses...'}</div>
            ) : courses.length === 0 ? (
              <div className="cb-empty">{lang === 'ar' ? 'لا توجد مساقات' : 'No courses created yet'}</div>
            ) : (
              <div className="cb-list">
                {courses.map(c => (
                  <div 
                    key={c.id} 
                    className={`cb-list-item ${selectedCourse?.id === c.id ? 'active' : ''}`}
                    onClick={() => handleSelectCourse(c)}
                  >
                    <div className="cb-item-info">
                      <strong>{lang === 'ar' ? c.title_ar : (c.title_en || c.title_ar)}</strong>
                      <span>{c.category} • {c.duration || '?'}</span>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </GlassCard>

          {/* ─── Column 2: Modules and Lessons list ─── */}
          <GlassCard className="cb-card cb-curriculum-card">
            {selectedCourse ? (
              <div>
                <div className="cb-card-header">
                  <div>
                    <span className="cb-badge">{selectedCourse.category}</span>
                    <h3 style={{ marginTop: '4px' }}>{lang === 'ar' ? selectedCourse.title_ar : (selectedCourse.title_en || selectedCourse.title_ar)}</h3>
                  </div>
                  <div style={{ display: 'flex', gap: '8px', alignItems: 'center' }}>
                    <button
                      type="button"
                      onClick={() => setShowSubmissionsModal(true)}
                      style={{
                        background: '#0b2849',
                        color: '#ffffff',
                        border: 'none',
                        padding: '6px 14px',
                        borderRadius: '8px',
                        fontSize: '12px',
                        fontWeight: '700',
                        cursor: 'pointer'
                      }}
                    >
                      {lang === 'ar' ? 'تسليمات الواجبات' : 'View Submissions'}
                    </button>
                    <CourseSettingsMenu 
                      lang={lang} 
                      onEdit={() => handleEditCourse(selectedCourse)} 
                      onDelete={() => deleteCourse(selectedCourse.id)} 
                    />
                    <Button variant="outline" onClick={() => {
                      setEditingModule(null);
                      setModuleForm({
                        title_ar: '',
                        title_en: '',
                        sequence_order: modules.length + 1
                      });
                      setShowModuleModal(true);
                    }} style={{ fontSize: '12px', padding: '6px 14px' }}>
                      + {lang === 'ar' ? 'وحدة جديدة' : 'Add Module'}
                    </Button>
                  </div>
                </div>

                {loadingModules ? (
                  <div className="cb-loading">{lang === 'ar' ? 'جاري تحميل المنهج...' : 'Loading syllabus...'}</div>
                ) : modulesError ? (
                  <div className="cb-empty" role="alert" style={{ color: '#991b1b', background: '#fef2f2', borderRadius: '10px', padding: '16px' }}>{modulesError}</div>
                ) : modules.length === 0 ? (
                  <div className="cb-empty">{lang === 'ar' ? 'لم يتم إضافة وحدات أو فصول بعد' : 'No modules or sections added yet.'}</div>
                ) : (
                  <div className="cb-modules-list">
                    {modules.map(mod => (
                      <div 
                        key={mod.id} 
                        className={`cb-module-section ${draggedModuleId === mod.id ? 'dragging' : ''}`}
                        onDragOver={(e) => handleModuleDragOver(e)}
                        onDrop={(e) => handleModuleDrop(e, mod.id)}
                      >
                        <div 
                          className="cb-module-header"
                          draggable={true}
                          onDragStart={(e) => handleModuleDragStart(e, mod.id)}
                        >
                          <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                            <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" style={{ cursor: 'grab', opacity: 0.5 }}>
                              <circle cx="9" cy="5" r="1"/><circle cx="9" cy="12" r="1"/><circle cx="9" cy="19" r="1"/>
                              <circle cx="15" cy="5" r="1"/><circle cx="15" cy="12" r="1"/><circle cx="15" cy="19" r="1"/>
                            </svg>
                            <h4>
                              {lang === 'ar' ? mod.title_ar : (mod.title_en || mod.title_ar)}
                            </h4>
                          </div>
                          <div className="cb-module-actions" draggable={false} onDragStart={e => e.stopPropagation()} onClick={e => e.stopPropagation()}>
                            <button onClick={() => openLessonModalForNew(mod.id, false)} title="Add Lesson" style={{ fontSize: '11px' }}>+ {lang === 'ar' ? 'درس' : 'Lesson'}</button>
                            <button onClick={() => openLessonModalForNew(mod.id, true)} title="Add Exam" style={{ fontSize: '11px', background: 'rgba(234, 67, 53, 0.1)', color: '#ea4335' }}>+ {lang === 'ar' ? 'اختبار' : 'Exam'}</button>
                            <button onClick={() => {
                              setEditingModule(mod);
                              setModuleForm({
                                title_ar: mod.title_ar,
                                title_en: mod.title_en || '',
                                sequence_order: mod.sequence_order || 1
                              });
                              setShowModuleModal(true);
                            }} title="Edit Module" style={{ fontSize: '11px' }}>{lang === 'ar' ? 'تعديل' : 'Edit'}</button>
                            <button onClick={() => deleteModule(mod.id)} title="Delete Module" style={{ fontSize: '11px', color: '#ff4d4d' }}>{lang === 'ar' ? 'حذف' : 'Delete'}</button>
                          </div>
                        </div>

                        <div 
                          className="cb-lessons-list"
                          onDragOver={(e) => handleLessonDragOver(e)}
                          onDrop={(e) => handleLessonListDrop(e, mod.id)}
                          style={{ minHeight: '40px' }}
                        >
                          {(mod.lessons || []).map(les => (
                            <div 
                              key={les.id} 
                              className={`cb-lesson-item ${draggedLessonId === les.id ? 'dragging' : ''}`}
                              onClick={() => openLessonModalForEdit(les, mod.id)}
                              draggable={true}
                              onDragStart={(e) => handleLessonDragStart(e, les.id, mod.id)}
                              onDragOver={(e) => handleLessonDragOver(e)}
                              onDrop={(e) => handleLessonDrop(e, les.id, mod.id)}
                            >
                              <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                                <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" style={{ cursor: 'grab', opacity: 0.4 }}>
                                  <circle cx="9" cy="5" r="1"/><circle cx="9" cy="12" r="1"/><circle cx="9" cy="19" r="1"/>
                                  <circle cx="15" cy="5" r="1"/><circle cx="15" cy="12" r="1"/><circle cx="15" cy="19" r="1"/>
                                </svg>
                                <span>
                                  {les.is_quiz && <span style={{ color: '#ea4335', marginRight: '4px', fontSize: '12px' }}>★</span>}
                                  {lang === 'ar' ? les.title_ar : (les.title_en || les.title_ar)}
                                </span>
                              </div>
                              <div className="cb-lesson-meta" draggable={false} onDragStart={e => e.stopPropagation()} onClick={e => e.stopPropagation()}>
                                <button onClick={(e) => { e.stopPropagation(); deleteLesson(les.id); }} className="cb-lesson-del" style={{ color: '#ff4d4d' }}>{lang === 'ar' ? 'حذف' : 'Delete'}</button>
                              </div>
                            </div>
                          ))}
                          {(mod.lessons || []).length === 0 && (
                            <div className="cb-lessons-empty">{lang === 'ar' ? 'لا توجد دروس في هذه الوحدة' : 'No lessons in this module.'}</div>
                          )}
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            ) : (
              <div className="cb-unselected-msg">
                <span>{lang === 'ar' ? 'اختر مساقاً من القائمة للبدء بتنظيم المحتوى' : 'Select a course from the list to start building its content'}</span>
              </div>
            )}
          </GlassCard>

        </div>
      </div>

      {/* ─── MODAL: Course Form ─── */}
      {showCourseModal && (
        <div className="cb-modal-overlay">
          <GlassCard className="cb-modal-card">
            <h4>{editingCourse ? (lang === 'ar' ? 'تعديل مساق' : 'Edit Course') : (lang === 'ar' ? 'مساق جديد' : 'New Course')}</h4>
            <form onSubmit={saveCourse} className="cb-form">
              <div className="cb-form-row">
                <div className="cb-form-group">
                  <label>Title (AR)</label>
                  <input type="text" required value={courseForm.title_ar} onInput={e => setCourseForm({...courseForm, title_ar: e.target.value})} />
                </div>
                <div className="cb-form-group">
                  <label>Title (EN)</label>
                  <input type="text" required value={courseForm.title_en} onInput={e => setCourseForm({...courseForm, title_en: e.target.value})} />
                </div>
              </div>

              <div className="cb-form-group">
                <label>Description (AR)</label>
                <textarea rows={3} value={courseForm.description_ar} onInput={e => setCourseForm({...courseForm, description_ar: e.target.value})} />
              </div>
              <div className="cb-form-group">
                <label>Description (EN)</label>
                <textarea rows={3} value={courseForm.description_en} onInput={e => setCourseForm({...courseForm, description_en: e.target.value})} />
              </div>

              <div className="cb-form-row">
                <div className="cb-form-group">
                  <label>Category</label>
                  <input type="text" value={courseForm.category} onInput={e => setCourseForm({...courseForm, category: e.target.value})} />
                </div>
                <div className="cb-form-group">
                  <label>Duration (e.g. 4 weeks, 10 hours)</label>
                  <input type="text" value={courseForm.duration} onInput={e => setCourseForm({...courseForm, duration: e.target.value})} />
                </div>
              </div>

              <div className="cb-form-group">
                <label>Cover Image URL</label>
                <div style={{ display: 'flex', gap: '10px', alignItems: 'center' }}>
                  <input 
                    type="text" 
                    value={courseForm.cover_image} 
                    onInput={e => setCourseForm({...courseForm, cover_image: e.target.value})} 
                    style={{ flexGrow: 1 }}
                  />
                  <label className="cb-badge" style={{ cursor: 'pointer', padding: '10px 14px', borderRadius: '10px', background: '#004c6d', color: '#ffffff', border: 'none', fontWeight: 'bold', display: 'inline-block', margin: 0 }}>
                    {uploadingCover ? 'Uploading...' : 'Upload Image'}
                    <input type="file" accept="image/*" onChange={handleCoverUpload} style={{ display: 'none' }} />
                  </label>
                </div>
              </div>

              <div className="cb-form-row">
                <div className="cb-form-group">
                  <label>Full Access Permission Key</label>
                  <select 
                    value={courseForm.full_access_permission_key} 
                    onChange={e => setCourseForm({...courseForm, full_access_permission_key: e.target.value})}
                  >
                    <option value="">Select Permission</option>
                    {permissions.map(perm => (
                      <option key={perm} value={perm}>{perm}</option>
                    ))}
                  </select>
                </div>
                <div className="cb-form-group">
                  <label>Teaser Permission Key</label>
                  <select 
                    value={courseForm.teaser_permission_key} 
                    onChange={e => setCourseForm({...courseForm, teaser_permission_key: e.target.value})}
                  >
                    <option value="">Select Permission</option>
                    {permissions.map(perm => (
                      <option key={perm} value={perm}>{perm}</option>
                    ))}
                  </select>
                </div>
              </div>

              <div className="cb-form-row">
                <div className="cb-form-group">
                  <label>{lang === 'ar' ? 'المستوى' : 'Level'}</label>
                  <select
                    value={courseForm.level}
                    onChange={e => setCourseForm({ ...courseForm, level: e.target.value })}
                  >
                    <option value="beginner">{lang === 'ar' ? 'مبتدئ' : 'Beginner'}</option>
                    <option value="intermediate">{lang === 'ar' ? 'متوسط' : 'Intermediate'}</option>
                    <option value="advanced">{lang === 'ar' ? 'متقدم' : 'Advanced'}</option>
                  </select>
                </div>
                <div className="cb-form-group">
                  <label>{lang === 'ar' ? 'لغة المساق' : 'Language'}</label>
                  <select
                    value={courseForm.language}
                    onChange={e => setCourseForm({ ...courseForm, language: e.target.value })}
                  >
                    <option value="bilingual">{lang === 'ar' ? 'ثنائي اللغة' : 'Bilingual'}</option>
                    <option value="ar">{lang === 'ar' ? 'عربي' : 'Arabic'}</option>
                    <option value="en">{lang === 'ar' ? 'إنجليزي' : 'English'}</option>
                  </select>
                </div>
              </div>

              <div className="cb-form-row">
                <div className="cb-form-group">
                  <label>{lang === 'ar' ? 'السعر (بالسنت، 0 = مجاني)' : 'Price (cents, 0 = Free)'}</label>
                  <input
                    type="number"
                    min="0"
                    value={courseForm.price_cents}
                    onInput={e => setCourseForm({ ...courseForm, price_cents: e.target.value })}
                  />
                </div>
                <div className="cb-form-group">
                  <label>{lang === 'ar' ? 'العملة' : 'Currency'}</label>
                  <select
                    value={courseForm.currency}
                    onChange={e => setCourseForm({ ...courseForm, currency: e.target.value })}
                  >
                    <option value="USD">USD</option>
                    <option value="EUR">EUR</option>
                    <option value="SAR">SAR</option>
                    <option value="JOD">JOD</option>
                    <option value="EGP">EGP</option>
                  </select>
                </div>
              </div>

              <div className="cb-form-row" style={{ flexWrap: 'wrap', gap: '14px' }}>
                <label style={{ display: 'inline-flex', alignItems: 'center', gap: '6px', cursor: 'pointer', fontSize: '13px' }}>
                  <input
                    type="checkbox"
                    checked={courseForm.is_published !== false}
                    onChange={e => setCourseForm({ ...courseForm, is_published: e.target.checked })}
                  />
                  {lang === 'ar' ? 'منشور في الكتالوج' : 'Published in catalog'}
                </label>
                <label style={{ display: 'inline-flex', alignItems: 'center', gap: '6px', cursor: 'pointer', fontSize: '13px' }}>
                  <input
                    type="checkbox"
                    checked={Boolean(courseForm.is_fellowship_only)}
                    onChange={e => setCourseForm({ ...courseForm, is_fellowship_only: e.target.checked })}
                  />
                  {lang === 'ar' ? 'مخصص للزمالة فقط' : 'Fellowship-only course'}
                </label>
                <label style={{ display: 'inline-flex', alignItems: 'center', gap: '6px', cursor: 'pointer', fontSize: '13px' }}>
                  <input
                    type="checkbox"
                    checked={Boolean(courseForm.completion_rules?.require_final_assessment)}
                    onChange={e => setCourseForm({
                      ...courseForm,
                      completion_rules: {
                        ...(courseForm.completion_rules || {}),
                        require_final_assessment: e.target.checked,
                      },
                    })}
                  />
                  {lang === 'ar' ? 'يتطلب اجتياز التقييم النهائي للشهادة' : 'Require final assessment for certificate'}
                </label>
              </div>

              {availableDisciplines.length > 0 && (
                <div className="cb-form-group">
                  <label>{lang === 'ar' ? 'التخصصات المرتبطة' : 'Disciplines'}</label>
                  <div style={{ display: 'flex', flexWrap: 'wrap', gap: '8px' }}>
                    {availableDisciplines.map((d) => {
                      const checked = selectedDisciplineIds.includes(d.id);
                      return (
                        <label
                          key={d.id}
                          style={{
                            display: 'inline-flex',
                            alignItems: 'center',
                            gap: '6px',
                            padding: '5px 10px',
                            borderRadius: '999px',
                            border: `1px solid ${checked ? '#167568' : '#cbd5e1'}`,
                            background: checked ? '#e1f0e8' : '#fff',
                            fontSize: '12.5px',
                            cursor: 'pointer',
                          }}
                        >
                          <input
                            type="checkbox"
                            checked={checked}
                            onChange={() => {
                              setSelectedDisciplineIds((prev) =>
                                prev.includes(d.id) ? prev.filter((id) => id !== d.id) : [...prev, d.id]
                              );
                            }}
                          />
                          {lang === 'ar' ? (d.name_ar || d.name_en) : (d.name_en || d.name_ar)}
                        </label>
                      );
                    })}
                  </div>
                </div>
              )}

              <div className="cb-form-actions">
                <Button type="button" variant="outline" onClick={() => setShowCourseModal(false)}>{lang === 'ar' ? 'إلغاء' : 'Cancel'}</Button>
                <Button type="submit" variant="gradient">{lang === 'ar' ? 'حفظ' : 'Save'}</Button>
              </div>
            </form>
          </GlassCard>
        </div>
      )}

      {/* ─── MODAL: Module Form ─── */}
      {showModuleModal && (
        <div className="cb-modal-overlay">
          <GlassCard className="cb-modal-card">
            <h4>{editingModule ? (lang === 'ar' ? 'تعديل وحدة' : 'Edit Module') : (lang === 'ar' ? 'إضافة وحدة' : 'Add Module')}</h4>
            <form onSubmit={saveModule} className="cb-form">
              <div className="cb-form-group">
                <label>Module Title (AR)</label>
                <input type="text" required value={moduleForm.title_ar} onInput={e => setModuleForm({...moduleForm, title_ar: e.target.value})} />
              </div>
              <div className="cb-form-group">
                <label>Module Title (EN)</label>
                <input type="text" required value={moduleForm.title_en} onInput={e => setModuleForm({...moduleForm, title_en: e.target.value})} />
              </div>
              <div className="cb-form-group">
                <label>Sequence Order</label>
                <input type="number" required value={moduleForm.sequence_order} onInput={e => setModuleForm({...moduleForm, sequence_order: Number(e.target.value)})} />
              </div>

              <div className="cb-form-actions">
                <Button type="button" variant="outline" onClick={() => setShowModuleModal(false)}>{lang === 'ar' ? 'إلغاء' : 'Cancel'}</Button>
                <Button type="submit" variant="gradient">{lang === 'ar' ? 'حفظ' : 'Save'}</Button>
              </div>
            </form>
          </GlassCard>
        </div>
      )}

      {/* ─── MODAL: Lesson Form & Quiz Builder ─── */}
      {showLessonModal && (
        <div className="cb-modal-overlay">
          <GlassCard className="cb-modal-card cb-large-modal">
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '20px', borderBottom: '1px solid rgba(11,40,73,0.1)', paddingBottom: '12px' }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: '20px' }}>
                <h4 style={{ margin: 0 }}>
                  {editingLesson 
                    ? (lessonForm.is_quiz ? (lang === 'ar' ? 'تعديل الاختبار' : 'Edit Exam') : (lang === 'ar' ? 'تعديل الدرس' : 'Edit Lesson')) 
                    : (lessonForm.is_quiz ? (lang === 'ar' ? 'اختبار جديد' : 'New Exam') : (lang === 'ar' ? 'درس جديد' : 'New Lesson'))
                  }
                </h4>
                {(editingLesson && !lessonForm.is_quiz) && (
                  <div className="cb-modal-tabs">
                    <button type="button" className={`cb-modal-tab ${activeLessonTab === 'content' ? 'active' : ''}`} onClick={() => setActiveLessonTab('content')}>
                      {lang === 'ar' ? 'محتوى الدرس' : 'Lesson Content'}
                    </button>
                    <button type="button" className={`cb-modal-tab ${activeLessonTab === 'quiz' ? 'active' : ''}`} onClick={() => setActiveLessonTab('quiz')}>
                      {lang === 'ar' ? 'الاختبار (Exam)' : 'Exam (Quiz)'}
                    </button>
                  </div>
                )}
              </div>
              <button onClick={() => setShowLessonModal(false)} style={{ background: 'none', border: 'none', fontSize: '20px', cursor: 'pointer' }}>✕</button>
            </div>

            <div className="cb-lesson-modal-layout">
              {/* Left Column: Lesson Form */}
              {(activeLessonTab === 'content' || lessonForm.is_quiz) && (
              <div className="cb-lesson-modal-left">
                <form onSubmit={saveLesson} className="cb-form">
                  <div style={{ display: 'flex', gap: '8px', marginBottom: '10px' }}>
                    <button type="button" className={`cb-modal-tab ${activeLangTab === 'ar' ? 'active' : ''}`} onClick={() => setActiveLangTab('ar')} style={{ padding: '6px 12px' }}>
                      العربية (AR)
                    </button>
                    <button type="button" className={`cb-modal-tab ${activeLangTab === 'en' ? 'active' : ''}`} onClick={() => setActiveLangTab('en')} style={{ padding: '6px 12px' }}>
                      English (EN)
                    </button>
                  </div>

                  {activeLangTab === 'ar' && (
                    <>
                      <div className="cb-form-group">
                        <label>{lessonForm.is_quiz ? (lang === 'ar' ? 'عنوان الاختبار (عربي)' : 'Exam Title (AR)') : (lang === 'ar' ? 'عنوان الدرس (عربي)' : 'Lesson Title (AR)')}</label>
                        <input type="text" required value={lessonForm.title_ar} onInput={e => setLessonForm({...lessonForm, title_ar: e.target.value})} />
                      </div>
                      {!lessonForm.is_quiz && (
                        <div className="cb-form-group">
                          <label>{lang === 'ar' ? 'محتوى الدرس (عربي)' : 'Lesson Content (AR)'}</label>
                          <RichTextEditor 
                            value={lessonForm.content_ar} 
                            onChange={val => setLessonForm({...lessonForm, content_ar: val})} 
                            isRtl={true} 
                            placeholder="ابدأ بكتابة الدرس أو إدراج وسائط..."
                            onUploadingMedia={setIsUploadingMedia}
                          />
                        </div>
                      )}
                    </>
                  )}

                  {activeLangTab === 'en' && (
                    <>
                      <div className="cb-form-group">
                        <label>{lessonForm.is_quiz ? (lang === 'ar' ? 'عنوان الاختبار (إنجليزي)' : 'Exam Title (EN)') : (lang === 'ar' ? 'عنوان الدرس (إنجليزي)' : 'Lesson Title (EN)')}</label>
                        <input type="text" required value={lessonForm.title_en} onInput={e => setLessonForm({...lessonForm, title_en: e.target.value})} />
                      </div>
                      {!lessonForm.is_quiz && (
                        <div className="cb-form-group">
                          <label>{lang === 'ar' ? 'محتوى الدرس (إنجليزي)' : 'Lesson Content (EN)'}</label>
                          <RichTextEditor 
                            value={lessonForm.content_en} 
                            onChange={val => setLessonForm({...lessonForm, content_en: val})} 
                            isRtl={false} 
                            placeholder="Start writing the lesson or insert media..."
                            onUploadingMedia={setIsUploadingMedia}
                          />
                        </div>
                      )}
                    </>
                  )}

                  <div className="cb-form-group">
                    <label>{lang === 'ar' ? 'المدة (بالدقائق)' : 'Duration (in minutes)'}</label>
                    <input type="number" min="0" value={lessonForm.duration} onInput={e => setLessonForm({...lessonForm, duration: e.target.value})} placeholder={lang === 'ar' ? 'مثال: 15' : 'e.g. 15'} />
                  </div>

                  <div className="cb-form-group">
                    <label>{lang === 'ar' ? 'ترتيب التسلسل' : 'Sequence Order'}</label>
                    <input type="number" required value={lessonForm.sequence_order} onInput={e => setLessonForm({...lessonForm, sequence_order: Number(e.target.value)})} />
                  </div>

                  <div className="cb-form-actions">
                    <Button type="button" variant="outline" onClick={() => setShowLessonModal(false)}>{lang === 'ar' ? 'إلغاء' : 'Cancel'}</Button>
                    <Button type="submit" variant="gradient" disabled={isUploadingMedia}>
                      {isUploadingMedia ? (lang === 'ar' ? 'جاري الرفع...' : 'Uploading...') : (lessonForm.is_quiz ? (lang === 'ar' ? 'حفظ الاختبار' : 'Save Exam') : (lang === 'ar' ? 'حفظ الدرس' : 'Save Lesson'))}
                    </Button>
                  </div>
                </form>
              </div>
              )}

              {/* Right Column: Quiz Builder */}
              {(activeLessonTab === 'quiz' || lessonForm.is_quiz) && (
              <div className="cb-lesson-modal-right">
                <h5>{lessonForm.is_quiz ? (lang === 'ar' ? 'منشئ الأسئلة' : 'Exam Builder') : (lang === 'ar' ? 'منشئ الاختبار الخاص بالدرس' : 'Lesson Quiz Builder')}</h5>
                <hr style={{ border: 'none', borderTop: '1px solid rgba(11,40,73,0.08)', margin: '12px 0' }} />

                {loadingQuiz ? (
                  <div className="cb-loading">{lang === 'ar' ? 'جاري التحميل...' : 'Loading quiz...'}</div>
                ) : !quiz ? (
                  <div style={{ textAlign: 'center', padding: '24px 0' }}>
                    <p style={{ fontSize: '13px', color: 'rgba(11,40,73,0.5)', marginBottom: '14px' }}>
                      {!editingLesson 
                        ? (lang === 'ar' ? 'يرجى حفظ الاختبار أولاً (من القائمة الجانبية) لتتمكن من إضافة الأسئلة.' : 'Please save the exam first (on the left) before adding questions.')
                        : (lang === 'ar' ? 'لا يوجد اختبار لهذا الدرس.' : 'No quiz created for this lesson yet.')}
                    </p>
                    <Button variant="outline" onClick={createQuiz} disabled={!editingLesson} style={{ fontSize: '12px' }}>
                      {lang === 'ar' ? 'إنشاء اختبار جديد' : 'Create Quiz'}
                    </Button>
                  </div>
                ) : (
                  <div className="cb-quiz-editor">
                    {/* List of existing questions */}
                    <div className="cb-quiz-questions">
                      <h6>{lang === 'ar' ? 'الأسئلة الحالية:' : 'Current Questions:'}</h6>
                      {(quiz.quiz_questions || []).map((q, idx) => (
                        <div key={q.id} className="cb-quiz-q-item">
                          <div>
                            <strong>Q{idx + 1}: {q.question_text_ar}</strong>
                            <div className="cb-quiz-q-options">
                              {(q.quiz_options || []).map(opt => (
                                <span key={opt.id} className={`cb-q-opt-badge ${opt.is_correct ? 'correct' : ''}`}>
                                  {opt.option_text_ar} {opt.is_correct && '✓'}
                                </span>
                              ))}
                            </div>
                          </div>
                          <button onClick={() => removeQuestion(q.id)} className="cb-q-del-btn" style={{ color: '#ff4d4d' }}>{lang === 'ar' ? 'حذف' : 'Delete'}</button>
                        </div>
                      ))}
                      {(quiz.quiz_questions || []).length === 0 && (
                        <p style={{ fontSize: '12px', color: 'rgba(11,40,73,0.4)', margin: '8px 0' }}>
                          {lang === 'ar' ? 'لا توجد أسئلة بعد.' : 'No questions added yet.'}
                        </p>
                      )}
                    </div>

                    {/* Form to add a new question */}
                    <div className="cb-quiz-new-q-form">
                      <h6>{lang === 'ar' ? 'إضافة سؤال جديد' : 'Add Question'}</h6>
                      <div className="cb-form-group" style={{ marginBottom: '8px' }}>
                        <input type="text" placeholder="Question Text (AR)" value={newQuestionTextAr} onInput={e => setNewQuestionTextAr(e.target.value)} style={{ fontSize: '12.5px', padding: '8px' }} />
                      </div>
                      <div className="cb-form-group" style={{ marginBottom: '8px' }}>
                        <input type="text" placeholder="Question Text (EN)" value={newQuestionTextEn} onInput={e => setNewQuestionTextEn(e.target.value)} style={{ fontSize: '12.5px', padding: '8px' }} />
                      </div>
                      <div className="cb-form-group" style={{ marginBottom: '12px' }}>
                        <label style={{ fontSize: '11px' }}>Points</label>
                        <input type="number" value={newQuestionPoints} onInput={e => setNewQuestionPoints(Number(e.target.value))} style={{ fontSize: '12.5px', padding: '6px' }} />
                      </div>

                      {/* Options */}
                      <label style={{ fontSize: '11px', display: 'block', marginBottom: '6px' }}>
                        {lang === 'ar' ? 'الخيارات (حدد الخيارات الصحيحة):' : 'Options (Select correct options):'}
                      </label>
                      <div className="cb-new-options-list">
                        {newOptions.map((opt, idx) => (
                          <div key={idx} className="cb-option-input-row">
                            <input 
                              type="checkbox" 
                              checked={opt.isCorrect} 
                              onChange={(e) => {
                                const checked = e.target.checked;
                                setNewOptions(prev => prev.map((o, i) => i === idx ? { ...o, isCorrect: checked } : o));
                              }} 
                            />
                            <input 
                              type="text" 
                              placeholder={`Option ${idx + 1} (AR)`} 
                              value={opt.textAr} 
                              onInput={e => {
                                const val = e.target.value;
                                setNewOptions(prev => prev.map((o, i) => i === idx ? { ...o, textAr: val } : o));
                              }} 
                              style={{ fontSize: '12px', padding: '6px' }}
                            />
                            <input 
                              type="text" 
                              placeholder={`Option ${idx + 1} (EN)`} 
                              value={opt.textEn} 
                              onInput={e => {
                                const val = e.target.value;
                                setNewOptions(prev => prev.map((o, i) => i === idx ? { ...o, textEn: val } : o));
                              }} 
                              style={{ fontSize: '12px', padding: '6px' }}
                            />
                            {newOptions.length > 2 && (
                              <button 
                                type="button" 
                                onClick={() => setNewOptions(prev => prev.filter((_, i) => i !== idx))} 
                                style={{ background: 'none', border: 'none', color: '#ff4d4d', cursor: 'pointer', fontSize: '16px', padding: '0 4px' }}
                                title="Remove Option"
                              >
                                ✕
                              </button>
                            )}
                          </div>
                        ))}
                      </div>

                      <button 
                        type="button" 
                        onClick={() => setNewOptions(prev => [...prev, { textAr: '', textEn: '', isCorrect: false }])} 
                        style={{ background: 'none', border: 'none', color: '#4CAF50', cursor: 'pointer', fontSize: '12px', marginTop: '6px', fontWeight: 'bold' }}
                      >
                        + {lang === 'ar' ? 'إضافة خيار' : 'Add Option'}
                      </button>

                      <Button onClick={addQuestionToQuiz} variant="gradient" style={{ fontSize: '12px', padding: '8px 16px', marginTop: '12px', width: '100%' }}>
                        {lang === 'ar' ? 'إضافة السؤال للاختبار' : 'Add Question'}
                      </Button>
                      
                      {/* DEV PREFILL BUTTON */}
                      <button 
                        type="button" 
                        onClick={prefillTestQuestions} 
                        style={{ display: 'block', width: '100%', padding: '6px', marginTop: '8px', background: '#f0f0f0', border: '1px dashed #ccc', borderRadius: '4px', fontSize: '11px', color: '#555', cursor: 'pointer' }}
                      >
                        ⚡ Prefill Demo Questions (Testing)
                      </button>
                    </div>
                  </div>
                )}
              </div>
              )}
            </div>
          </GlassCard>
        </div>
      )}

      {/* Admin Submissions Modal */}
      {showSubmissionsModal && selectedCourse && (
        <AdminSubmissionsModal
          userProfile={userProfile}
          courseId={selectedCourse.id}
          onClose={() => setShowSubmissionsModal(false)}
          lang={lang}
        />
      )}
    </div>
  );
}

function CourseSettingsMenu({ lang, onEdit, onDelete }) {
  const [isOpen, setIsOpen] = useState(false);

  useEffect(() => {
    if (!isOpen) return;
    const handleClose = () => setIsOpen(false);
    window.addEventListener('click', handleClose);
    return () => window.removeEventListener('click', handleClose);
  }, [isOpen]);

  return (
    <div className="cb-settings-menu" style={{ position: 'relative', display: 'inline-block' }} onClick={e => e.stopPropagation()}>
      <Button 
        variant="outline" 
        onClick={() => setIsOpen(!isOpen)} 
        style={{ padding: '6px 10px', display: 'flex', alignItems: 'center', gap: '6px', fontSize: '12px' }}
      >
        <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
          <circle cx="12" cy="12" r="3"/>
          <path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 1 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 0 1-4 0v-.09A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 1 1-2.83-2.83l.06-.06a1.65 1.65 0 0 0 .33-1.82 1.65 1.65 0 0 0-1.51-1H3a2 2 0 0 1 0-4h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 1 1 2.83-2.83l.06.06a1.65 1.65 0 0 0 1.82.33H9a1.65 1.65 0 0 0 1-1.51V3a2 2 0 0 1 4 0v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 1 1 2.83 2.83l-.06.06a1.65 1.65 0 0 0-.33 1.82V9a1.65 1.65 0 0 0 1.51 1H21a2 2 0 0 1 0 4h-.09a1.65 1.65 0 0 0-1.51 1z"/>
        </svg>
        {lang === 'ar' ? 'خيارات' : 'Options'}
      </Button>
      {isOpen && (
        <div 
          className="cb-settings-dropdown" 
          style={{ 
            position: 'absolute', 
            right: lang === 'ar' ? 'auto' : 0, 
            left: lang === 'ar' ? 0 : 'auto', 
            top: 'calc(100% + 5px)', 
            background: '#ffffff', 
            border: '1px solid rgba(11, 40, 73, 0.1)', 
            borderRadius: '12px', 
            boxShadow: '0 10px 25px rgba(0,0,0,0.1)', 
            zIndex: 10, 
            minWidth: '150px', 
            padding: '6px' 
          }}
        >
          <button 
            type="button"
            onClick={() => { setIsOpen(false); onEdit(); }} 
            style={{ 
              display: 'block', 
              width: '100%', 
              padding: '10px 12px', 
              textAlign: lang === 'ar' ? 'right' : 'left', 
              background: 'none', 
              border: 'none', 
              cursor: 'pointer', 
              fontSize: '13px', 
              color: '#0b2849', 
              borderRadius: '8px', 
              transition: 'background 0.2s' 
            }}
            onMouseEnter={e => e.target.style.background = 'rgba(11, 40, 73, 0.05)'}
            onMouseLeave={e => e.target.style.background = 'none'}
          >
            {lang === 'ar' ? 'تعديل المساق' : 'Edit Course'}
          </button>
          <button 
            type="button"
            onClick={() => { setIsOpen(false); onDelete(); }} 
            style={{ 
              display: 'block', 
              width: '100%', 
              padding: '10px 12px', 
              textAlign: lang === 'ar' ? 'right' : 'left', 
              background: 'none', 
              border: 'none', 
              cursor: 'pointer', 
              fontSize: '13px', 
              color: '#ff4d4d', 
              borderRadius: '8px', 
              transition: 'background 0.2s' 
            }}
            onMouseEnter={e => e.target.style.background = 'rgba(255, 77, 77, 0.05)'}
            onMouseLeave={e => e.target.style.background = 'none'}
          >
            {lang === 'ar' ? 'حذف المساق' : 'Delete Course'}
          </button>
        </div>
      )}
    </div>
  );
}
