import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertCircle,
  ArrowDown,
  ArrowUp,
  CheckCircle2,
  Clock,
  Eye,
  FileText,
  GripVertical,
  Loader2,
  Plus,
  RotateCcw,
  Save,
  Send,
  Trash2,
  Upload,
  Video,
} from 'lucide-react';
import { RichTextEditor } from '../../components/RichTextEditor';
import { VideoLessonPlayer } from '../../components/VideoLessonPlayer';
import { StatusText, getStatusTone } from '../../components/DesignSystem';
import { COURSE_STATUS_LABELS } from '../../lib/domainRules';
import { detectVideoProvider, uploadAssetToBucket } from '../../lib/storageService';
import type {
  Course,
  CourseModule,
  InteractiveLessonExercise,
  Lesson,
  LessonContentType,
  LessonResource,
  MediaAsset,
} from '../../types/cpa';

interface InstructorCourseEditorProps {
  courses: Course[];
  selectedCourseId: string;
  onSelectCourse: (courseId: string) => void;
  modules: CourseModule[];
  lessons: Lesson[];
  mediaAssets: MediaAsset[];
  onSaveCourse: (course: Partial<Course> & { id?: string }) => Promise<{ ok: boolean; error?: string }>;
  onSubmitForReview: (courseId: string, notes?: string) => Promise<{ ok: boolean; error?: string }>;
  onSaveModule: (mod: Partial<CourseModule> & { courseId: string }) => Promise<{ ok: boolean; error?: string; data?: CourseModule }>;
  onReorderModules: (courseId: string, orderedIds: string[]) => Promise<{ ok: boolean; error?: string }>;
  onDeleteModule: (moduleId: string) => Promise<{ ok: boolean; error?: string }>;
  onSaveLesson: (les: Partial<Lesson> & { moduleId: string; courseId: string }) => Promise<{ ok: boolean; error?: string; data?: Lesson }>;
  onReorderLessons: (moduleId: string, orderedIds: string[]) => Promise<{ ok: boolean; error?: string }>;
  onDeleteLesson: (lessonId: string) => Promise<{ ok: boolean; error?: string }>;
  onUploadMediaAsset: (input: {
    file: File;
    bucket: 'course-thumbnails' | 'course-videos' | 'course-documents' | 'lesson-images';
    courseId?: string;
    title?: string;
  }) => Promise<{ ok: boolean; error?: string; data?: MediaAsset }>;
  onOpenPreview: () => void;
  onFeedback: (msg: { ok: boolean; text: string }) => void;
}

export const InstructorCourseEditor: React.FC<InstructorCourseEditorProps> = ({
  courses,
  selectedCourseId,
  onSelectCourse,
  modules,
  lessons,
  mediaAssets,
  onSaveCourse,
  onSubmitForReview,
  onSaveModule,
  onReorderModules,
  onDeleteModule,
  onSaveLesson,
  onReorderLessons,
  onDeleteLesson,
  onUploadMediaAsset,
  onOpenPreview,
  onFeedback,
}) => {
  const activeCourse = courses.find((c) => c.id === selectedCourseId) || courses[0];
  const courseModules = useMemo(
    () =>
      modules
        .filter((m) => m.courseId === activeCourse?.id)
        .sort((a, b) => a.sortOrder - b.sortOrder),
    [modules, activeCourse?.id]
  );

  const [activeTab, setActiveTab] = useState<'curriculum' | 'metadata'>('curriculum');
  const [selectedModuleId, setSelectedModuleId] = useState<string>('');
  const [selectedLessonId, setSelectedLessonId] = useState<string>('');
  const [dragModuleId, setDragModuleId] = useState<string | null>(null);
  const [dragLessonId, setDragLessonId] = useState<string | null>(null);

  // Formulaire nouveau module
  const [newModTitle, setNewModTitle] = useState('');
  const [editingModTitle, setEditingModTitle] = useState('');
  const [editingModDesc, setEditingModDesc] = useState('');
  const [editingModPrereq, setEditingModPrereq] = useState('');
  const [editingModMinutes, setEditingModMinutes] = useState<number>(0);
  const [editingModPublished, setEditingModPublished] = useState(true);

  // Formulaire leçon active / nouvelle leçon + sauvegarde intelligente
  type SaveStatus = 'idle' | 'dirty' | 'saving' | 'saved' | 'error';
  const [saveStatus, setSaveStatus] = useState<SaveStatus>('idle');
  const [lastSavedAt, setLastSavedAt] = useState<string | null>(null);
  const [saveErrorMsg, setSaveErrorMsg] = useState<string>('');
  const [recoveryCandidate, setRecoveryCandidate] = useState<{
    savedAt: number;
    draft: Partial<Lesson>;
  } | null>(null);

  const saveSeqRef = useRef(0);
  const autosaveTimerRef = useRef<number | null>(null);

  const [lessonDraft, setLessonDraft] = useState<Partial<Lesson>>({
    title: '',
    description: '',
    contentType: 'text',
    htmlContent: '',
    textContent: '',
    videoUrl: '',
    videoStoragePath: '',
    captionsUrl: '',
    transcript: '',
    minWatchPercent: 80,
    durationMinutes: 20,
    isFreePreview: false,
    isPublished: true,
    resources: [],
    interactiveData: { instructions: '', questions: [] },
  });

  // Métadonnées cours
  const [courseMeta, setCourseMeta] = useState({
    title: '',
    shortDescription: '',
    fullDescription: '',
    objectivesText: '',
    skillsText: '',
    passingScore: 70,
    coverImageUrl: '',
  });
  const [reviewNotes, setReviewNotes] = useState('');
  const [uploadingAsset, setUploadingAsset] = useState(false);

  // Ajout ressource documentaire rapide
  const [newResourceTitle, setNewResourceTitle] = useState('');
  const [newResourceUrl, setNewResourceUrl] = useState('');
  const [newResourceType, setNewResourceType] = useState<LessonResource['fileType']>('pdf');

  useEffect(() => {
    if (!activeCourse) return;
    setCourseMeta({
      title: activeCourse.title,
      shortDescription: activeCourse.shortDescription,
      fullDescription: activeCourse.fullDescription,
      objectivesText: activeCourse.objectives.join('\n'),
      skillsText: activeCourse.skillsAcquired.join('\n'),
      passingScore: activeCourse.passingScore,
      coverImageUrl: activeCourse.coverImageUrl,
    });
  }, [activeCourse?.id, activeCourse?.updatedAt]);

  const activeModule =
    courseModules.find((m) => m.id === selectedModuleId) || courseModules[0];

  useEffect(() => {
    if (!activeModule) return;
    setSelectedModuleId(activeModule.id);
    setEditingModTitle(activeModule.title);
    setEditingModDesc(activeModule.description || '');
    setEditingModPrereq(activeModule.prerequisiteModuleId || '');
    setEditingModMinutes(activeModule.estimatedMinutes ?? 0);
    setEditingModPublished(activeModule.isPublished);
  }, [activeModule?.id]);

  const moduleLessons = useMemo(
    () =>
      lessons
        .filter((l) => l.moduleId === activeModule?.id)
        .sort((a, b) => a.sortOrder - b.sortOrder),
    [lessons, activeModule?.id]
  );

  const selectedLesson = moduleLessons.find((l) => l.id === selectedLessonId);
  const recoveryStorageKey = activeCourse
    ? `cpa_lesson_recovery_v1_${activeCourse.id}_${selectedLesson?.id || 'new'}`
    : '';

  const readRecoveryBackup = useCallback(
    (key: string): { savedAt: number; draft: Partial<Lesson> } | null => {
      if (!key || typeof localStorage === 'undefined') return null;
      try {
        const raw = localStorage.getItem(key);
        if (!raw) return null;
        const parsed = JSON.parse(raw) as { savedAt?: number; draft?: Partial<Lesson> };
        if (typeof parsed.savedAt === 'number' && parsed.draft && typeof parsed.draft === 'object') {
          return { savedAt: parsed.savedAt, draft: parsed.draft };
        }
      } catch {
        // ignore parse errors
      }
      return null;
    },
    []
  );

  const clearRecoveryBackup = useCallback((key: string) => {
    if (!key || typeof localStorage === 'undefined') return;
    try {
      localStorage.removeItem(key);
    } catch {
      // ignore
    }
  }, []);

  useEffect(() => {
    if (autosaveTimerRef.current !== null) {
      window.clearTimeout(autosaveTimerRef.current);
      autosaveTimerRef.current = null;
    }
    if (selectedLesson) {
      setLessonDraft({
        ...selectedLesson,
        htmlContent: selectedLesson.htmlContent || selectedLesson.textContent || '',
        resources: selectedLesson.resources || [],
        interactiveData: selectedLesson.interactiveData || { instructions: '', questions: [] },
      });
      setSaveStatus('idle');
      setSaveErrorMsg('');
      const backup = readRecoveryBackup(`cpa_lesson_recovery_v1_${activeCourse?.id}_${selectedLesson.id}`);
      if (backup) {
        const serverTs = selectedLesson.updatedAt ? Date.parse(selectedLesson.updatedAt) : 0;
        const backupHtml = backup.draft.htmlContent || '';
        const serverHtml = selectedLesson.htmlContent || selectedLesson.textContent || '';
        if (
          backup.savedAt > (Number.isFinite(serverTs) ? serverTs : 0) &&
          (backupHtml !== serverHtml || (backup.draft.title || '') !== selectedLesson.title)
        ) {
          setRecoveryCandidate(backup);
        } else {
          setRecoveryCandidate(null);
        }
      } else {
        setRecoveryCandidate(null);
      }
    } else {
      setRecoveryCandidate(null);
    }
  }, [selectedLesson?.id, activeCourse?.id, readRecoveryBackup]);

  // Protection contre la fermeture accidentelle si des modifications ne sont pas encore envoyées
  useEffect(() => {
    const handleBeforeUnload = (e: BeforeUnloadEvent) => {
      if (saveStatus === 'dirty' || saveStatus === 'saving') {
        e.preventDefault();
        e.returnValue = '';
      }
    };
    window.addEventListener('beforeunload', handleBeforeUnload);
    return () => window.removeEventListener('beforeunload', handleBeforeUnload);
  }, [saveStatus]);

  const updateLessonDraft = useCallback(
    (updater: (prev: Partial<Lesson>) => Partial<Lesson>) => {
      setLessonDraft((prev) => {
        const next = updater(prev);
        if (recoveryStorageKey && typeof localStorage !== 'undefined') {
          try {
            localStorage.setItem(
              recoveryStorageKey,
              JSON.stringify({ savedAt: Date.now(), draft: next })
            );
          } catch {
            // quota guard
          }
        }
        return next;
      });
      setSaveStatus('dirty');
      setSaveErrorMsg('');
    },
    [recoveryStorageKey]
  );

  const persistLesson = useCallback(
    async (options?: { silent?: boolean; forceDraft?: boolean; draftOverride?: Partial<Lesson> }) => {
      if (!activeCourse || !activeModule) {
        if (!options?.silent) {
          onFeedback({ ok: false, text: 'Créez ou sélectionnez un chapitre avant d’enregistrer une leçon.' });
        }
        return false;
      }
      const source = options?.draftOverride || lessonDraft;
      if (!source.title?.trim()) {
        if (!options?.silent) {
          onFeedback({ ok: false, text: 'Le titre de la leçon est obligatoire.' });
        }
        return false;
      }

      const seq = ++saveSeqRef.current;
      setSaveStatus('saving');
      setSaveErrorMsg('');

      const html = source.htmlContent || source.textContent || '';
      const publishFlag = options?.forceDraft ? false : source.isPublished !== false;
      const res = await onSaveLesson({
        ...source,
        id: selectedLesson?.id || source.id,
        courseId: activeCourse.id,
        moduleId: activeModule.id,
        title: source.title.trim(),
        contentType: (source.contentType as LessonContentType) || 'text',
        htmlContent: html,
        textContent: html,
        isPublished: publishFlag,
        status: publishFlag ? 'published' : 'draft',
        videoProvider:
          source.videoProvider || detectVideoProvider(source.videoUrl || source.videoStoragePath),
        sortOrder: selectedLesson?.sortOrder ?? moduleLessons.length + 1,
      });

      if (seq !== saveSeqRef.current) {
        return res.ok;
      }

      if (!res.ok) {
        const errText = res.error || 'Échec de la synchronisation Supabase.';
        setSaveStatus('error');
        setSaveErrorMsg(errText);
        if (!options?.silent) {
          onFeedback({ ok: false, text: errText });
        }
        return false;
      }

      if (res.data?.id) {
        setSelectedLessonId(res.data.id);
      }
      clearRecoveryBackup(recoveryStorageKey);
      setRecoveryCandidate(null);
      setSaveStatus('saved');
      setLastSavedAt(new Date().toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit', second: '2-digit' }));
      if (!options?.silent) {
        onFeedback({
          ok: true,
          text: options?.forceDraft
            ? 'Brouillon de leçon enregistré dans Supabase.'
            : 'Leçon enregistrée et synchronisée dans Supabase.',
        });
      }
      return true;
    },
    [
      activeCourse,
      activeModule,
      clearRecoveryBackup,
      lessonDraft,
      moduleLessons.length,
      onFeedback,
      onSaveLesson,
      recoveryStorageKey,
      selectedLesson?.id,
      selectedLesson?.sortOrder,
    ]
  );

  // Auto-sauvegarde intelligente après 1,8 s d'inactivité sur une leçon existante
  useEffect(() => {
    if (saveStatus !== 'dirty' || !selectedLesson?.id || !lessonDraft.title?.trim() || !activeModule) {
      return;
    }
    autosaveTimerRef.current = window.setTimeout(() => {
      autosaveTimerRef.current = null;
      void persistLesson({ silent: true });
    }, 1800);
    return () => {
      if (autosaveTimerRef.current !== null) {
        window.clearTimeout(autosaveTimerRef.current);
        autosaveTimerRef.current = null;
      }
    };
  }, [saveStatus, selectedLesson?.id, lessonDraft, activeModule, persistLesson]);

  if (!activeCourse) {
    return (
      <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-10 text-center text-sm text-slate-600 dark:text-slate-300">
        Aucune formation attribuée à votre profil pour le moment. Contactez le Super Administrateur.
      </div>
    );
  }

  const moveItemInList = (ids: string[], index: number, delta: -1 | 1): string[] => {
    const nextIdx = index + delta;
    if (nextIdx < 0 || nextIdx >= ids.length) return ids;
    const copy = [...ids];
    [copy[index], copy[nextIdx]] = [copy[nextIdx], copy[index]];
    return copy;
  };

  const handleResetNewLesson = () => {
    setSelectedLessonId('');
    setSaveStatus('idle');
    setSaveErrorMsg('');
    setRecoveryCandidate(null);
    setLessonDraft({
      title: '',
      description: '',
      contentType: 'text',
      htmlContent: '<h2>Introduction</h2><p>Rédigez votre contenu structuré ici…</p>',
      textContent: '',
      videoUrl: '',
      videoStoragePath: '',
      captionsUrl: '',
      transcript: '',
      minWatchPercent: 80,
      durationMinutes: 20,
      isFreePreview: false,
      isPublished: true,
      resources: [],
      interactiveData: { instructions: '', questions: [] },
    });
  };

  const handleSaveLessonSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    await persistLesson({ silent: false });
  };

  const handleUploadLessonFile = async (
    file: File,
    kind: 'video' | 'document' | 'captions' | 'cover'
  ) => {
    setUploadingAsset(true);
    const bucket =
      kind === 'video'
        ? 'course-videos'
        : kind === 'cover'
        ? 'course-thumbnails'
        : 'course-documents';

    const res = await onUploadMediaAsset({
      file,
      bucket,
      courseId: activeCourse.id,
      title: file.name,
    });
    setUploadingAsset(false);

    if (!res.ok || !res.data) {
      onFeedback({ ok: false, text: res.error || 'Échec du téléversement Storage.' });
      return;
    }

    if (kind === 'cover') {
      setCourseMeta((m) => ({ ...m, coverImageUrl: res.data?.publicUrl || m.coverImageUrl }));
    } else if (kind === 'video') {
      setLessonDraft((d) => ({
        ...d,
        videoStoragePath: res.data?.storagePath,
        videoUrl: res.data?.publicUrl || '',
        videoProvider: 'storage',
      }));
    } else if (kind === 'captions') {
      setLessonDraft((d) => ({ ...d, captionsUrl: res.data?.publicUrl || '' }));
    } else {
      const ext = file.name.split('.').pop()?.toLowerCase() ?? 'pdf';
      const fileType: LessonResource['fileType'] =
        ext === 'pdf' ? 'pdf' : ext.startsWith('ppt') ? 'ppt' : ext.startsWith('doc') ? 'doc' : 'archive';
      const nextRes: LessonResource = {
        id: `res-${Date.now()}`,
        title: file.name,
        fileType,
        fileUrl: res.data.publicUrl || '',
        storagePath: res.data.storagePath,
        mimeType: res.data.mimeType,
        fileSizeKb: res.data.fileSizeBytes ? Math.round(res.data.fileSizeBytes / 1024) : undefined,
        isDownloadable: true,
      };
      setLessonDraft((d) => ({ ...d, resources: [...(d.resources || []), nextRes] }));
    }

    onFeedback({ ok: true, text: `Fichier « ${file.name} » téléversé vers Supabase Storage.` });
  };

  const addInteractiveQuestion = () => {
    const current: InteractiveLessonExercise = lessonDraft.interactiveData || {
      instructions: '',
      questions: [],
    };
    const nextQ = {
      id: `iq-${Date.now()}`,
      prompt: 'Nouvelle question de compréhension',
      options: ['Réponse A', 'Réponse B', 'Réponse C'],
      correctAnswer: 'Réponse A',
      explanation: '',
    };
    setLessonDraft((d) => ({
      ...d,
      interactiveData: {
        ...current,
        questions: [...(current.questions || []), nextQ],
      },
    }));
  };

  return (
    <div className="space-y-6">
      {/* Barre supérieure de l'éditeur */}
      <div className="rounded-xl border border-slate-200 bg-white p-5 flex flex-wrap items-center justify-between gap-4">
        <div className="flex flex-wrap items-center gap-3">
          <div>
            <label className="block text-xs font-medium text-slate-500 mb-1">Formation en cours d’édition</label>
            <select
              value={activeCourse.id}
              onChange={(e) => {
                onSelectCourse(e.target.value);
                setSelectedModuleId('');
                setSelectedLessonId('');
              }}
              className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm font-medium text-slate-900"
            >
              {courses.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.code} · {c.title}
                </option>
              ))}
            </select>
          </div>
          <div className="pt-4">
            <StatusText
              status={COURSE_STATUS_LABELS[activeCourse.status] || activeCourse.status}
              tone={getStatusTone(activeCourse.status)}
            />
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="flex rounded-lg bg-slate-100 p-1 text-xs">
            <button
              type="button"
              onClick={() => setActiveTab('curriculum')}
              className={`rounded-md px-3 py-1.5 font-medium whitespace-nowrap ${
                activeTab === 'curriculum' ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600'
              }`}
            >
              Programme &amp; Leçons
            </button>
            <button
              type="button"
              onClick={() => setActiveTab('metadata')}
              className={`rounded-md px-3 py-1.5 font-medium whitespace-nowrap ${
                activeTab === 'metadata' ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600'
              }`}
            >
              Fiche &amp; Objectifs
            </button>
          </div>

          <button
            type="button"
            onClick={onOpenPreview}
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3.5 py-2 text-xs font-semibold text-slate-800 hover:bg-slate-50 whitespace-nowrap"
          >
            <Eye className="w-3.5 h-3.5" />
            Aperçu étudiant
          </button>

          <button
            type="button"
            onClick={async () => {
              const res = await onSubmitForReview(activeCourse.id, reviewNotes);
              onFeedback(
                res.ok
                  ? { ok: true, text: 'Formation soumise pour révision au Super Administrateur.' }
                  : { ok: false, text: res.error || 'Soumission impossible.' }
              );
            }}
            className="inline-flex items-center gap-1.5 rounded-lg bg-blue-700 px-3.5 py-2 text-xs font-semibold text-white hover:bg-blue-800 whitespace-nowrap"
          >
            <Send className="w-3.5 h-3.5" />
            Soumettre pour validation
          </button>
        </div>
      </div>

      {activeCourse.reviewFeedback && (
        <div className="rounded-xl border border-amber-200 bg-amber-50 p-4 text-xs text-amber-900">
          <strong>Retour de révision Super Admin :</strong> {activeCourse.reviewFeedback}
        </div>
      )}

      {activeTab === 'metadata' ? (
        <form
          onSubmit={async (e) => {
            e.preventDefault();
            const res = await onSaveCourse({
              id: activeCourse.id,
              title: courseMeta.title.trim(),
              shortDescription: courseMeta.shortDescription.trim(),
              fullDescription: courseMeta.fullDescription.trim(),
              objectives: courseMeta.objectivesText.split('\n').map((s) => s.trim()).filter(Boolean),
              skillsAcquired: courseMeta.skillsText.split('\n').map((s) => s.trim()).filter(Boolean),
              passingScore: courseMeta.passingScore,
              coverImageUrl: courseMeta.coverImageUrl,
            });
            onFeedback(
              res.ok
                ? { ok: true, text: 'Informations pédagogiques sauvegardées en brouillon.' }
                : { ok: false, text: res.error || 'Erreur de sauvegarde.' }
            );
          }}
          className="rounded-xl border border-slate-200 bg-white p-6 space-y-5"
        >
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Titre de la formation</label>
              <input
                required
                value={courseMeta.title}
                onChange={(e) => setCourseMeta((m) => ({ ...m, title: e.target.value }))}
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Note de passage examen (%)</label>
              <input
                type="number"
                min={30}
                max={100}
                value={courseMeta.passingScore}
                onChange={(e) => setCourseMeta((m) => ({ ...m, passingScore: Number(e.target.value) }))}
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm font-mono tabular-nums"
              />
            </div>
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">Résumé court</label>
            <input
              required
              value={courseMeta.shortDescription}
              onChange={(e) => setCourseMeta((m) => ({ ...m, shortDescription: e.target.value }))}
              className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
            />
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">Présentation complète</label>
            <textarea
              rows={4}
              value={courseMeta.fullDescription}
              onChange={(e) => setCourseMeta((m) => ({ ...m, fullDescription: e.target.value }))}
              className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
            />
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                Objectifs pédagogiques (1 par ligne)
              </label>
              <textarea
                rows={4}
                value={courseMeta.objectivesText}
                onChange={(e) => setCourseMeta((m) => ({ ...m, objectivesText: e.target.value }))}
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-xs"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                Compétences acquises (1 par ligne)
              </label>
              <textarea
                rows={4}
                value={courseMeta.skillsText}
                onChange={(e) => setCourseMeta((m) => ({ ...m, skillsText: e.target.value }))}
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-xs"
              />
            </div>
          </div>

          <div className="flex flex-wrap items-end gap-3">
            <div className="flex-1 min-w-[240px]">
              <label className="block text-xs font-medium text-slate-700 mb-1">Image de couverture</label>
              <input
                value={courseMeta.coverImageUrl}
                onChange={(e) => setCourseMeta((m) => ({ ...m, coverImageUrl: e.target.value }))}
                placeholder="https://... ou téléverser ci-contre"
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-xs"
              />
            </div>
            <label className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 px-3.5 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50 cursor-pointer">
              <Upload className="w-3.5 h-3.5" />
              Téléverser couverture
              <input
                type="file"
                accept="image/*"
                className="hidden"
                onChange={(e) => {
                  const file = e.target.files?.[0];
                  if (file) handleUploadLessonFile(file, 'cover');
                  e.target.value = '';
                }}
              />
            </label>
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">
              Note facultative pour l’équipe de validation (Super Admin)
            </label>
            <input
              value={reviewNotes}
              onChange={(e) => setReviewNotes(e.target.value)}
              placeholder="Ex: Tous les chapitres et quiz sont prêts pour publication..."
              className="w-full rounded-lg border border-slate-300 px-3 py-2 text-xs"
            />
          </div>

          <button
            type="submit"
            disabled={uploadingAsset}
            className="rounded-lg bg-slate-900 px-5 py-2.5 text-xs font-semibold text-white hover:bg-slate-800"
          >
            Enregistrer les modifications
          </button>
        </form>
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          {/* Colonne gauche : Arborescence Chapitres & Leçons */}
          <div className="lg:col-span-4 rounded-xl border border-slate-200 bg-white p-5 space-y-4">
            <div className="flex items-center justify-between">
              <h2 className="font-display text-base font-bold text-slate-900">Structure du cours</h2>
              <span className="text-xs text-slate-500 tabular-nums">
                {courseModules.length} chap. · {lessons.filter((l) => l.courseId === activeCourse.id).length} leçons
              </span>
            </div>

            <form
              onSubmit={async (e) => {
                e.preventDefault();
                if (!newModTitle.trim()) return;
                const res = await onSaveModule({
                  courseId: activeCourse.id,
                  title: newModTitle.trim(),
                  sortOrder: courseModules.length + 1,
                });
                if (!res.ok) {
                  onFeedback({ ok: false, text: res.error || 'Impossible de créer le chapitre.' });
                  return;
                }
                setNewModTitle('');
                if (res.data?.id) setSelectedModuleId(res.data.id);
                onFeedback({ ok: true, text: 'Chapitre ajouté.' });
              }}
              className="flex gap-2"
            >
              <input
                value={newModTitle}
                onChange={(e) => setNewModTitle(e.target.value)}
                placeholder="Nouveau chapitre..."
                className="flex-1 rounded-lg border border-slate-300 px-3 py-2 text-xs"
              />
              <button
                type="submit"
                className="inline-flex items-center gap-1 rounded-lg bg-slate-900 px-3 py-2 text-xs font-semibold text-white hover:bg-slate-800 whitespace-nowrap"
              >
                <Plus className="w-3.5 h-3.5" />
                Chapitre
              </button>
            </form>

            <div className="space-y-3">
              {courseModules.map((mod, mIdx) => {
                const isSelected = mod.id === activeModule?.id;
                const mLessons = lessons
                  .filter((l) => l.moduleId === mod.id)
                  .sort((a, b) => a.sortOrder - b.sortOrder);

                return (
                  <div
                    key={mod.id}
                    draggable
                    onDragStart={() => setDragModuleId(mod.id)}
                    onDragOver={(e) => e.preventDefault()}
                    onDrop={async () => {
                      if (!dragModuleId || dragModuleId === mod.id) return;
                      const ids = courseModules.map((m) => m.id);
                      const from = ids.indexOf(dragModuleId);
                      const to = ids.indexOf(mod.id);
                      if (from < 0 || to < 0) return;
                      const next = [...ids];
                      const [moved] = next.splice(from, 1);
                      next.splice(to, 0, moved);
                      setDragModuleId(null);
                      await onReorderModules(activeCourse.id, next);
                    }}
                    className={`rounded-lg border p-3 transition-colors ${
                      isSelected ? 'border-blue-600 bg-blue-50/40' : 'border-slate-200 bg-white'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <button
                        type="button"
                        onClick={() => {
                          setSelectedModuleId(mod.id);
                          setSelectedLessonId('');
                        }}
                        className="flex items-center gap-1.5 text-left text-xs font-bold text-slate-900 flex-1 min-w-0"
                      >
                        <GripVertical className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                        <span className="truncate">
                          {mIdx + 1}. {mod.title}
                        </span>
                      </button>

                      <div className="flex items-center gap-1 shrink-0">
                        <button
                          type="button"
                          title="Monter le chapitre"
                          disabled={mIdx === 0}
                          onClick={() =>
                            onReorderModules(
                              activeCourse.id,
                              moveItemInList(courseModules.map((m) => m.id), mIdx, -1)
                            )
                          }
                          className="p-1 text-slate-400 hover:text-slate-700 disabled:opacity-30"
                        >
                          <ArrowUp className="w-3 h-3" />
                        </button>
                        <button
                          type="button"
                          title="Descendre le chapitre"
                          disabled={mIdx === courseModules.length - 1}
                          onClick={() =>
                            onReorderModules(
                              activeCourse.id,
                              moveItemInList(courseModules.map((m) => m.id), mIdx, 1)
                            )
                          }
                          className="p-1 text-slate-400 hover:text-slate-700 disabled:opacity-30"
                        >
                          <ArrowDown className="w-3 h-3" />
                        </button>
                        <button
                          type="button"
                          title="Supprimer le chapitre"
                          onClick={async () => {
                            const res = await onDeleteModule(mod.id);
                            onFeedback(
                              res.ok
                                ? { ok: true, text: 'Chapitre supprimé.' }
                                : { ok: false, text: res.error || 'Suppression impossible.' }
                            );
                          }}
                          className="p-1 text-slate-400 hover:text-rose-600"
                        >
                          <Trash2 className="w-3 h-3" />
                        </button>
                      </div>
                    </div>

                    {/* Liste des leçons dans le chapitre */}
                    <div className="mt-2.5 space-y-1 pl-2 border-l border-slate-200">
                      {mLessons.map((les, lIdx) => (
                        <div
                          key={les.id}
                          draggable
                          onDragStart={() => setDragLessonId(les.id)}
                          onDragOver={(e) => e.preventDefault()}
                          onDrop={async () => {
                            if (!dragLessonId || dragLessonId === les.id) return;
                            const ids = mLessons.map((x) => x.id);
                            const from = ids.indexOf(dragLessonId);
                            const to = ids.indexOf(les.id);
                            if (from < 0 || to < 0) return;
                            const next = [...ids];
                            const [moved] = next.splice(from, 1);
                            next.splice(to, 0, moved);
                            setDragLessonId(null);
                            await onReorderLessons(mod.id, next);
                          }}
                          className={`flex items-center justify-between gap-1 rounded-md px-2 py-1.5 text-xs ${
                            selectedLessonId === les.id
                              ? 'bg-blue-700 text-white'
                              : 'text-slate-700 hover:bg-slate-100'
                          }`}
                        >
                          <button
                            type="button"
                            onClick={() => {
                              setSelectedModuleId(mod.id);
                              setSelectedLessonId(les.id);
                            }}
                            className="flex items-center gap-1.5 text-left truncate flex-1"
                          >
                            {les.contentType === 'video' ? (
                              <Video className="w-3 h-3 shrink-0" />
                            ) : (
                              <FileText className="w-3 h-3 shrink-0" />
                            )}
                            <span className="truncate">{les.title}</span>
                          </button>

                          <div className="flex items-center gap-0.5 shrink-0">
                            <button
                              type="button"
                              disabled={lIdx === 0}
                              onClick={() =>
                                onReorderLessons(
                                  mod.id,
                                  moveItemInList(mLessons.map((x) => x.id), lIdx, -1)
                                )
                              }
                              className="p-0.5 opacity-70 hover:opacity-100 disabled:opacity-25"
                            >
                              <ArrowUp className="w-3 h-3" />
                            </button>
                            <button
                              type="button"
                              disabled={lIdx === mLessons.length - 1}
                              onClick={() =>
                                onReorderLessons(
                                  mod.id,
                                  moveItemInList(mLessons.map((x) => x.id), lIdx, 1)
                                )
                              }
                              className="p-0.5 opacity-70 hover:opacity-100 disabled:opacity-25"
                            >
                              <ArrowDown className="w-3 h-3" />
                            </button>
                            <button
                              type="button"
                              onClick={async () => {
                                const res = await onDeleteLesson(les.id);
                                if (selectedLessonId === les.id) handleResetNewLesson();
                                onFeedback(
                                  res.ok
                                    ? { ok: true, text: 'Leçon supprimée.' }
                                    : { ok: false, text: res.error || 'Suppression impossible.' }
                                );
                              }}
                              className="p-0.5 opacity-70 hover:text-rose-400"
                            >
                              <Trash2 className="w-3 h-3" />
                            </button>
                          </div>
                        </div>
                      ))}

                      <button
                        type="button"
                        onClick={() => {
                          setSelectedModuleId(mod.id);
                          handleResetNewLesson();
                        }}
                        className="mt-1 inline-flex items-center gap-1 text-xs font-medium text-blue-700 hover:underline px-2 py-1"
                      >
                        <Plus className="w-3 h-3" />
                        Nouvelle leçon dans ce chapitre
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>

          {/* Colonne droite : Détail Chapitre + Éditeur complet de Leçon */}
          <div className="lg:col-span-8 space-y-6">
            {activeModule && (
              <div className="rounded-xl border border-slate-200 bg-white p-5 space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <h3 className="font-display text-sm font-bold text-slate-900">
                    Paramètres du chapitre : {activeModule.title}
                  </h3>
                  <button
                    type="button"
                    onClick={async () => {
                      const res = await onSaveModule({
                        ...activeModule,
                        title: editingModTitle.trim() || activeModule.title,
                        description: editingModDesc,
                        estimatedMinutes: Math.max(0, Number(editingModMinutes) || 0),
                        prerequisiteModuleId: editingModPrereq || undefined,
                        isPublished: editingModPublished,
                      });
                      onFeedback(
                        res.ok
                          ? { ok: true, text: 'Paramètres du chapitre mis à jour.' }
                          : { ok: false, text: res.error || 'Échec mise à jour chapitre.' }
                      );
                    }}
                    className="rounded-lg bg-slate-900 px-3 py-1.5 text-xs font-semibold text-white hover:bg-slate-800"
                  >
                    Mettre à jour le chapitre
                  </button>
                </div>

                <div className="grid grid-cols-1 md:grid-cols-4 gap-3 text-xs">
                  <div className="md:col-span-2">
                    <label className="block font-medium text-slate-600 mb-1">Titre du chapitre</label>
                    <input
                      value={editingModTitle}
                      onChange={(e) => setEditingModTitle(e.target.value)}
                      className="w-full rounded-lg border border-slate-300 px-2.5 py-1.5"
                    />
                  </div>
                  <div>
                    <label className="block font-medium text-slate-600 mb-1">Durée estimée (min)</label>
                    <input
                      type="number"
                      min={0}
                      value={editingModMinutes}
                      onChange={(e) => setEditingModMinutes(Number(e.target.value))}
                      className="w-full rounded-lg border border-slate-300 px-2.5 py-1.5 tabular-nums"
                    />
                  </div>
                  <div>
                    <label className="block font-medium text-slate-600 mb-1">Chapitre prérequis</label>
                    <select
                      value={editingModPrereq}
                      onChange={(e) => setEditingModPrereq(e.target.value)}
                      className="w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5"
                    >
                      <option value="">Aucun prérequis</option>
                      {courseModules
                        .filter((m) => m.id !== activeModule.id)
                        .map((m) => (
                          <option key={m.id} value={m.id}>
                            {m.title}
                          </option>
                        ))}
                    </select>
                  </div>
                </div>
                <div className="flex flex-wrap items-center gap-3">
                  <input
                    value={editingModDesc}
                    onChange={(e) => setEditingModDesc(e.target.value)}
                    placeholder="Résumé ou objectifs du chapitre..."
                    className="flex-1 min-w-[220px] rounded-lg border border-slate-300 px-2.5 py-1.5 text-xs"
                  />
                  <label className="inline-flex items-center gap-2 text-xs text-slate-700 cursor-pointer whitespace-nowrap">
                    <input
                      type="checkbox"
                      checked={editingModPublished}
                      onChange={(e) => setEditingModPublished(e.target.checked)}
                    />
                    Chapitre visible pour les étudiants
                  </label>
                </div>
              </div>
            )}

            {/* Formulaire complet de Leçon */}
            <form
              onSubmit={handleSaveLessonSubmit}
              className="rounded-xl border border-slate-200 bg-white p-6 space-y-5"
            >
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="space-y-1">
                  <h2 className="font-display text-lg font-bold text-slate-900">
                    {selectedLesson ? `Éditer la leçon : ${selectedLesson.title}` : 'Créer une nouvelle leçon'}
                  </h2>
                  <div className="flex flex-wrap items-center gap-2 text-xs" aria-live="polite">
                    {saveStatus === 'saving' && (
                      <span className="inline-flex items-center gap-1.5 text-blue-700 font-medium">
                        <Loader2 className="w-3.5 h-3.5 animate-spin" />
                        Enregistrement en cours…
                      </span>
                    )}
                    {saveStatus === 'saved' && (
                      <span className="inline-flex items-center gap-1.5 text-emerald-700 font-medium">
                        <CheckCircle2 className="w-3.5 h-3.5" />
                        Enregistré{lastSavedAt ? ` à ${lastSavedAt}` : ''}
                      </span>
                    )}
                    {saveStatus === 'dirty' && (
                      <span className="inline-flex items-center gap-1.5 text-amber-700 font-medium">
                        <Clock className="w-3.5 h-3.5" />
                        {selectedLesson
                          ? 'Modifications non enregistrées (sauvegarde auto imminente)…'
                          : 'Brouillon non encore enregistré dans Supabase'}
                      </span>
                    )}
                    {saveStatus === 'error' && (
                      <span className="inline-flex items-center gap-1.5 text-rose-700 font-medium">
                        <AlertCircle className="w-3.5 h-3.5" />
                        {saveErrorMsg || 'Erreur de synchronisation'}
                        <button
                          type="button"
                          onClick={() => void persistLesson({ silent: false })}
                          className="underline font-semibold ml-1"
                        >
                          Réessayer
                        </button>
                      </span>
                    )}
                  </div>
                </div>

                {selectedLesson && (
                  <button
                    type="button"
                    onClick={handleResetNewLesson}
                    className="rounded-lg border border-slate-300 px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 whitespace-nowrap"
                  >
                    + Nouvelle leçon
                  </button>
                )}
              </div>

              {recoveryCandidate && (
                <div className="rounded-lg border border-amber-300 bg-amber-50 p-3 flex flex-wrap items-center justify-between gap-2 text-xs text-amber-950">
                  <span>
                    Une copie locale de secours (
                    {new Date(recoveryCandidate.savedAt).toLocaleTimeString('fr-FR', {
                      hour: '2-digit',
                      minute: '2-digit',
                    })}
                    ) plus récente que la version serveur a été détectée.
                  </span>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => {
                        setLessonDraft(recoveryCandidate.draft);
                        setSaveStatus('dirty');
                        setRecoveryCandidate(null);
                      }}
                      className="inline-flex items-center gap-1 rounded-md bg-amber-700 px-2.5 py-1 font-semibold text-white hover:bg-amber-800"
                    >
                      <RotateCcw className="w-3 h-3" />
                      Restaurer
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        clearRecoveryBackup(recoveryStorageKey);
                        setRecoveryCandidate(null);
                      }}
                      className="rounded-md border border-amber-400 px-2.5 py-1 font-medium hover:bg-amber-100"
                    >
                      Ignorer
                    </button>
                  </div>
                </div>
              )}

              <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                <div className="md:col-span-2">
                  <label className="block text-xs font-medium text-slate-700 mb-1">Titre de la leçon</label>
                  <input
                    required
                    value={lessonDraft.title || ''}
                    onChange={(e) => updateLessonDraft((d) => ({ ...d, title: e.target.value }))}
                    placeholder="Ex: Maîtriser les tableaux de bord opérationnels"
                    className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">Format pédagogique</label>
                  <select
                    value={lessonDraft.contentType || 'text'}
                    onChange={(e) =>
                      updateLessonDraft((d) => ({ ...d, contentType: e.target.value as LessonContentType }))
                    }
                    className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm"
                  >
                    <option value="text">Leçon texte structurée</option>
                    <option value="video">Vidéo pédagogique</option>
                    <option value="pdf">Document PDF / Support</option>
                    <option value="presentation">Présentation / Slides</option>
                    <option value="exercise">Exercice pratique</option>
                    <option value="quiz">Quiz formatif intégré</option>
                    <option value="case_study">Étude de cas</option>
                    <option value="assignment">Travail à remettre</option>
                  </select>
                </div>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-3 gap-4 text-xs">
                <div>
                  <label className="block font-medium text-slate-700 mb-1">Durée estimée (minutes)</label>
                  <input
                    type="number"
                    min={1}
                    value={lessonDraft.durationMinutes ?? 20}
                    onChange={(e) =>
                      setLessonDraft((d) => ({ ...d, durationMinutes: Number(e.target.value) }))
                    }
                    className="w-full rounded-lg border border-slate-300 px-3 py-2 tabular-nums"
                  />
                </div>
                <div className="flex items-end pb-2">
                  <label className="inline-flex items-center gap-2 text-slate-700 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={Boolean(lessonDraft.isFreePreview)}
                      onChange={(e) =>
                        setLessonDraft((d) => ({ ...d, isFreePreview: e.target.checked }))
                      }
                    />
                    Aperçu gratuit catalogue
                  </label>
                </div>
                <div className="flex items-end pb-2">
                  <label className="inline-flex items-center gap-2 text-slate-700 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={lessonDraft.isPublished !== false}
                      onChange={(e) =>
                        setLessonDraft((d) => ({ ...d, isPublished: e.target.checked }))
                      }
                    />
                    Publiée dans le programme
                  </label>
                </div>
              </div>

              {/* Bloc Vidéo si format vidéo */}
              {lessonDraft.contentType === 'video' && (
                <div className="rounded-xl border border-slate-200 bg-slate-50 p-4 space-y-4">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <h3 className="text-xs font-bold text-slate-900">Source &amp; Configuration Vidéo</h3>
                    <label className="inline-flex items-center gap-1.5 rounded-lg bg-slate-900 px-3 py-1.5 text-xs font-semibold text-white cursor-pointer hover:bg-slate-800">
                      <Upload className="w-3.5 h-3.5" />
                      {uploadingAsset ? 'Téléversement...' : 'Téléverser MP4 / WebM'}
                      <input
                        type="file"
                        accept="video/*"
                        className="hidden"
                        onChange={(e) => {
                          const f = e.target.files?.[0];
                          if (f) handleUploadLessonFile(f, 'video');
                          e.target.value = '';
                        }}
                      />
                    </label>
                  </div>

                  <div className="grid grid-cols-1 md:grid-cols-2 gap-3 text-xs">
                    <div>
                      <label className="block font-medium text-slate-700 mb-1">
                        URL vidéo (YouTube, Vimeo ou lien Storage)
                      </label>
                      <input
                        value={lessonDraft.videoUrl || ''}
                        onChange={(e) =>
                          setLessonDraft((d) => ({
                            ...d,
                            videoUrl: e.target.value,
                            videoProvider: detectVideoProvider(e.target.value),
                          }))
                        }
                        placeholder="https://youtube.com/watch?v=... ou MP4"
                        className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2"
                      />
                    </div>
                    <div>
                      <label className="block font-medium text-slate-700 mb-1">
                        Seuil minimum de visionnage (%)
                      </label>
                      <input
                        type="number"
                        min={10}
                        max={100}
                        value={lessonDraft.minWatchPercent ?? 80}
                        onChange={(e) =>
                          setLessonDraft((d) => ({ ...d, minWatchPercent: Number(e.target.value) }))
                        }
                        className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 tabular-nums"
                      />
                    </div>
                  </div>

                  <div className="grid grid-cols-1 md:grid-cols-2 gap-3 text-xs">
                    <div>
                      <label className="block font-medium text-slate-700 mb-1">Sous-titres (.vtt URL)</label>
                      <div className="flex gap-2">
                        <input
                          value={lessonDraft.captionsUrl || ''}
                          onChange={(e) => setLessonDraft((d) => ({ ...d, captionsUrl: e.target.value }))}
                          placeholder="https://.../sous-titres.vtt"
                          className="flex-1 rounded-lg border border-slate-300 bg-white px-3 py-2"
                        />
                        <label className="inline-flex items-center rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 cursor-pointer hover:bg-slate-100">
                          VTT
                          <input
                            type="file"
                            accept=".vtt,.srt"
                            className="hidden"
                            onChange={(e) => {
                              const f = e.target.files?.[0];
                              if (f) handleUploadLessonFile(f, 'captions');
                              e.target.value = '';
                            }}
                          />
                        </label>
                      </div>
                    </div>
                    <div>
                      <label className="block font-medium text-slate-700 mb-1">Miniature vidéo (URL)</label>
                      <input
                        value={lessonDraft.thumbnailUrl || ''}
                        onChange={(e) => setLessonDraft((d) => ({ ...d, thumbnailUrl: e.target.value }))}
                        placeholder="https://..."
                        className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2"
                      />
                    </div>
                  </div>

                  <div>
                    <label className="block text-xs font-medium text-slate-700 mb-1">Transcription vidéo</label>
                    <textarea
                      rows={3}
                      value={lessonDraft.transcript || ''}
                      onChange={(e) => setLessonDraft((d) => ({ ...d, transcript: e.target.value }))}
                      placeholder="Texte complet ou points horodatés de la vidéo..."
                      className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs"
                    />
                  </div>

                  {(lessonDraft.videoUrl || lessonDraft.videoStoragePath) && (
                    <VideoLessonPlayer
                      lesson={{
                        id: lessonDraft.id || 'preview',
                        moduleId: activeModule?.id || 'm',
                        courseId: activeCourse.id,
                        title: lessonDraft.title || 'Aperçu vidéo',
                        contentType: 'video',
                        videoUrl: lessonDraft.videoUrl,
                        videoStoragePath: lessonDraft.videoStoragePath,
                        videoProvider: lessonDraft.videoProvider,
                        captionsUrl: lessonDraft.captionsUrl,
                        thumbnailUrl: lessonDraft.thumbnailUrl,
                        transcript: lessonDraft.transcript,
                        minWatchPercent: lessonDraft.minWatchPercent ?? 80,
                        textContent: '',
                        durationMinutes: lessonDraft.durationMinutes ?? 10,
                        sortOrder: 1,
                        isFreePreview: false,
                        isPublished: true,
                        resources: [],
                      }}
                    />
                  )}
                </div>
              )}

              {/* Éditeur texte structuré (pour toutes les leçons : cours, notes d'accompagnement vidéo, énoncé) */}
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1.5">
                  Contenu pédagogique structuré
                </label>
                <RichTextEditor
                  value={lessonDraft.htmlContent || lessonDraft.textContent || ''}
                  onChange={(html) => updateLessonDraft((d) => ({ ...d, htmlContent: html, textContent: html }))}
                  mediaAssets={mediaAssets}
                  courseId={activeCourse.id}
                  onForceSave={() => void persistLesson({ silent: false })}
                />
              </div>

              {/* Exercice interactif / Quiz formatif intégré */}
              {['exercise', 'quiz', 'interactive', 'case_study'].includes(lessonDraft.contentType || '') && (
                <div className="rounded-xl border border-slate-200 bg-slate-50 p-4 space-y-3">
                  <div className="flex items-center justify-between">
                    <h3 className="text-xs font-bold text-slate-900">Questions interactives &amp; auto-vérification</h3>
                    <button
                      type="button"
                      onClick={addInteractiveQuestion}
                      className="inline-flex items-center gap-1 rounded-lg bg-blue-700 px-3 py-1.5 text-xs font-semibold text-white"
                    >
                      <Plus className="w-3.5 h-3.5" />
                      Ajouter une question
                    </button>
                  </div>
                  <input
                    value={lessonDraft.interactiveData?.instructions || ''}
                    onChange={(e) =>
                      setLessonDraft((d) => ({
                        ...d,
                        interactiveData: { ...(d.interactiveData || {}), instructions: e.target.value },
                      }))
                    }
                    placeholder="Consigne générale de l'exercice ou étude de cas..."
                    className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs"
                  />
                  {(lessonDraft.interactiveData?.questions || []).map((iq, idx) => (
                    <div key={iq.id} className="rounded-lg border border-slate-200 bg-white p-3 space-y-2 text-xs">
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-semibold text-slate-800">Question #{idx + 1}</span>
                        <button
                          type="button"
                          onClick={() =>
                            setLessonDraft((d) => ({
                              ...d,
                              interactiveData: {
                                ...(d.interactiveData || {}),
                                questions: (d.interactiveData?.questions || []).filter((x) => x.id !== iq.id),
                              },
                            }))
                          }
                          className="text-rose-600 hover:underline"
                        >
                          Supprimer
                        </button>
                      </div>
                      <input
                        value={iq.prompt}
                        onChange={(e) =>
                          setLessonDraft((d) => ({
                            ...d,
                            interactiveData: {
                              ...(d.interactiveData || {}),
                              questions: (d.interactiveData?.questions || []).map((x) =>
                                x.id === iq.id ? { ...x, prompt: e.target.value } : x
                              ),
                            },
                          }))
                        }
                        className="w-full rounded border border-slate-300 px-2.5 py-1.5"
                      />
                      <div className="grid grid-cols-1 md:grid-cols-2 gap-2">
                        <input
                          value={iq.options.join(' | ')}
                          onChange={(e) =>
                            setLessonDraft((d) => ({
                              ...d,
                              interactiveData: {
                                ...(d.interactiveData || {}),
                                questions: (d.interactiveData?.questions || []).map((x) =>
                                  x.id === iq.id
                                    ? { ...x, options: e.target.value.split('|').map((o) => o.trim()).filter(Boolean) }
                                    : x
                                ),
                              },
                            }))
                          }
                          placeholder="Options séparées par |"
                          className="rounded border border-slate-300 px-2.5 py-1.5"
                        />
                        <input
                          value={iq.correctAnswer}
                          onChange={(e) =>
                            setLessonDraft((d) => ({
                              ...d,
                              interactiveData: {
                                ...(d.interactiveData || {}),
                                questions: (d.interactiveData?.questions || []).map((x) =>
                                  x.id === iq.id ? { ...x, correctAnswer: e.target.value } : x
                                ),
                              },
                            }))
                          }
                          placeholder="Bonne réponse exacte"
                          className="rounded border border-slate-300 px-2.5 py-1.5"
                        />
                      </div>
                    </div>
                  ))}
                </div>
              )}

              {/* Documents & supports téléchargeables */}
              <div className="rounded-xl border border-slate-200 bg-slate-50 p-4 space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <h3 className="text-xs font-bold text-slate-900">
                    Supports documentaires (PDF, Word, PowerPoint, Fiches)
                  </h3>
                  <label className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-medium text-slate-800 cursor-pointer hover:bg-slate-100">
                    <Upload className="w-3.5 h-3.5" />
                    Téléverser fichier (PDF/DOC/PPT)
                    <input
                      type="file"
                      accept=".pdf,.doc,.docx,.ppt,.pptx,.xls,.xlsx,.zip,.png,.jpg,.jpeg"
                      className="hidden"
                      onChange={(e) => {
                        const f = e.target.files?.[0];
                        if (f) handleUploadLessonFile(f, 'document');
                        e.target.value = '';
                      }}
                    />
                  </label>
                </div>

                {(lessonDraft.resources || []).length > 0 && (
                  <ul className="divide-y divide-slate-200 rounded-lg border border-slate-200 bg-white text-xs">
                    {(lessonDraft.resources || []).map((resItem) => (
                      <li key={resItem.id} className="flex items-center justify-between px-3 py-2">
                        <span className="font-medium text-slate-800">
                          [{resItem.fileType.toUpperCase()}] {resItem.title}
                        </span>
                        <button
                          type="button"
                          onClick={() =>
                            setLessonDraft((d) => ({
                              ...d,
                              resources: (d.resources || []).filter((r) => r.id !== resItem.id),
                            }))
                          }
                          className="text-rose-600 hover:underline"
                        >
                          Retirer
                        </button>
                      </li>
                    ))}
                  </ul>
                )}

                <div className="grid grid-cols-1 md:grid-cols-4 gap-2 text-xs">
                  <input
                    value={newResourceTitle}
                    onChange={(e) => setNewResourceTitle(e.target.value)}
                    placeholder="Titre du document externe"
                    className="rounded-lg border border-slate-300 bg-white px-2.5 py-1.5"
                  />
                  <select
                    value={newResourceType}
                    onChange={(e) => setNewResourceType(e.target.value as LessonResource['fileType'])}
                    className="rounded-lg border border-slate-300 bg-white px-2.5 py-1.5"
                  >
                    <option value="pdf">PDF</option>
                    <option value="slides">Présentation / Slides</option>
                    <option value="doc">Document Word</option>
                    <option value="link">Lien externe</option>
                  </select>
                  <input
                    value={newResourceUrl}
                    onChange={(e) => setNewResourceUrl(e.target.value)}
                    placeholder="https://..."
                    className="rounded-lg border border-slate-300 bg-white px-2.5 py-1.5"
                  />
                  <button
                    type="button"
                    onClick={() => {
                      if (!newResourceTitle.trim() || !newResourceUrl.trim()) return;
                      const item: LessonResource = {
                        id: `res-${Date.now()}`,
                        title: newResourceTitle.trim(),
                        fileType: newResourceType,
                        fileUrl: newResourceUrl.trim(),
                        isDownloadable: true,
                      };
                      setLessonDraft((d) => ({ ...d, resources: [...(d.resources || []), item] }));
                      setNewResourceTitle('');
                      setNewResourceUrl('');
                    }}
                    className="rounded-lg border border-slate-300 bg-white px-3 py-1.5 font-semibold text-slate-800 hover:bg-slate-100"
                  >
                    + Ajouter lien
                  </button>
                </div>
              </div>

              <div className="flex flex-wrap items-center justify-end gap-3 pt-2">
                <button
                  type="button"
                  disabled={uploadingAsset || saveStatus === 'saving'}
                  onClick={() => void persistLesson({ silent: false, forceDraft: true })}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-4 py-2.5 text-xs font-semibold text-slate-800 hover:bg-slate-50 disabled:opacity-50"
                >
                  <Save className="w-4 h-4" />
                  Enregistrer en brouillon
                </button>
                <button
                  type="submit"
                  disabled={uploadingAsset || saveStatus === 'saving'}
                  className="inline-flex items-center gap-1.5 rounded-lg bg-blue-700 px-5 py-2.5 text-xs font-semibold text-white hover:bg-blue-800 disabled:opacity-50"
                >
                  <CheckCircle2 className="w-4 h-4" />
                  {selectedLesson ? 'Enregistrer la leçon' : 'Créer et publier la leçon'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};
