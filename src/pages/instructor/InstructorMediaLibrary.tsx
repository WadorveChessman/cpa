import React, { useState } from 'react';
import { Copy, FileText, Film, Image as ImageIcon, Trash2, Upload } from 'lucide-react';
import type { StorageBucketName } from '../../lib/storageService';
import type { Course, MediaAsset, MediaAssetType } from '../../types/cpa';

interface InstructorMediaLibraryProps {
  courses: Course[];
  mediaAssets: MediaAsset[];
  onUpload: (input: {
    file: File;
    bucket: StorageBucketName;
    courseId?: string;
    title?: string;
  }) => Promise<{ ok: boolean; error?: string; data?: MediaAsset }>;
  onDelete: (assetId: string) => Promise<{ ok: boolean; error?: string }>;
  onFeedback: (msg: { ok: boolean; text: string }) => void;
}

export const InstructorMediaLibrary: React.FC<InstructorMediaLibraryProps> = ({
  courses,
  mediaAssets,
  onUpload,
  onDelete,
  onFeedback,
}) => {
  const [filterType, setFilterType] = useState<'all' | MediaAssetType>('all');
  const [targetCourseId, setTargetCourseId] = useState(courses[0]?.id || '');
  const [targetBucket, setTargetBucket] = useState<StorageBucketName>('course-documents');
  const [uploading, setUploading] = useState(false);

  const visibleAssets = mediaAssets.filter((m) => {
    if (filterType !== 'all' && m.assetType !== filterType) return false;
    return true;
  });

  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setUploading(true);
    const res = await onUpload({
      file,
      bucket: targetBucket,
      courseId: targetCourseId || undefined,
      title: file.name,
    });
    setUploading(false);
    e.target.value = '';
    onFeedback(
      res.ok
        ? { ok: true, text: `Média « ${file.name} » enregistré dans votre bibliothèque.` }
        : { ok: false, text: res.error || 'Téléversement impossible.' }
    );
  };

  return (
    <div className="space-y-6">
      <div className="rounded-xl border border-slate-200 bg-white p-6 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div>
            <h2 className="font-display text-lg font-bold text-slate-900">Bibliothèque multimédia pédagogique</h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Centralisez vidéos MP4, documents PDF/Word/PPT, schémas et fichiers de cours dans Supabase Storage.
            </p>
          </div>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-3 items-end rounded-lg border border-slate-200 bg-slate-50 p-4 text-xs">
          <div>
            <label className="block font-medium text-slate-700 mb-1">Formation associée</label>
            <select
              value={targetCourseId}
              onChange={(e) => setTargetCourseId(e.target.value)}
              className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2"
            >
              <option value="">Bibliothèque générale</option>
              {courses.map((c) => (
                <option key={c.id} value={c.id}>{c.title}</option>
              ))}
            </select>
          </div>
          <div>
            <label className="block font-medium text-slate-700 mb-1">Type de stockage cible</label>
            <select
              value={targetBucket}
              onChange={(e) => setTargetBucket(e.target.value as StorageBucketName)}
              className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2"
            >
              <option value="course-documents">Documents pédagogiques (PDF/DOC/PPT)</option>
              <option value="course-videos">Vidéos pédagogiques (MP4/WebM)</option>
              <option value="lesson-images">Images &amp; Schémas de leçons</option>
              <option value="course-thumbnails">Couvertures de formations</option>
            </select>
          </div>
          <div>
            <label className="inline-flex w-full items-center justify-center gap-2 rounded-lg bg-blue-700 px-4 py-2 font-semibold text-white hover:bg-blue-800 cursor-pointer">
              <Upload className="w-4 h-4" />
              {uploading ? 'Téléversement en cours...' : 'Téléverser un fichier'}
              <input type="file" className="hidden" onChange={handleFileChange} disabled={uploading} />
            </label>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          {(['all', 'video', 'document', 'image', 'subtitle'] as const).map((t) => (
            <button
              key={t}
              type="button"
              onClick={() => setFilterType(t)}
              className={`rounded-lg px-3 py-1.5 text-xs font-medium whitespace-nowrap ${
                filterType === t
                  ? 'bg-slate-900 text-white'
                  : 'border border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
              }`}
            >
              {t === 'all'
                ? `Tous (${mediaAssets.length})`
                : t === 'video'
                ? 'Vidéos'
                : t === 'document'
                ? 'Documents'
                : t === 'image'
                ? 'Images'
                : 'Sous-titres'}
            </button>
          ))}
        </div>
      </div>

      {visibleAssets.length === 0 ? (
        <div className="rounded-xl border border-slate-200 bg-white p-10 text-center text-sm text-slate-500">
          Aucun média dans cette catégorie. Téléversez votre premier fichier ci-dessus.
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
          {visibleAssets.map((asset) => {
            const Icon = asset.assetType === 'video' ? Film : asset.assetType === 'image' ? ImageIcon : FileText;
            const sizeKb = asset.fileSizeBytes ? Math.round(asset.fileSizeBytes / 1024) : null;
            return (
              <div key={asset.id} className="rounded-xl border border-slate-200 bg-white p-4 space-y-3">
                <div className="flex items-start justify-between gap-2">
                  <div className="flex items-center gap-2 min-w-0">
                    <Icon className="w-4 h-4 text-blue-700 shrink-0" />
                    <h3 className="text-sm font-semibold text-slate-900 truncate">{asset.title}</h3>
                  </div>
                  <span className="font-mono text-xs text-slate-500 shrink-0">
                    {asset.assetType}
                  </span>
                </div>
                <p className="text-xs text-slate-500 font-mono truncate">
                  {asset.bucketName} · {sizeKb ? `${sizeKb} Ko` : 'Fichier'}
                </p>
                <div className="flex items-center justify-between gap-2 pt-2 border-t border-slate-100 text-xs">
                  {asset.publicUrl ? (
                    <button
                      type="button"
                      onClick={() => {
                        navigator.clipboard?.writeText(asset.publicUrl || '');
                        onFeedback({ ok: true, text: 'Lien du média copié dans le presse-papiers.' });
                      }}
                      className="inline-flex items-center gap-1 text-blue-700 font-medium hover:underline"
                    >
                      <Copy className="w-3.5 h-3.5" />
                      Copier URL
                    </button>
                  ) : (
                    <span className="text-slate-400">Stockage privé</span>
                  )}
                  <button
                    type="button"
                    onClick={async () => {
                      const res = await onDelete(asset.id);
                      onFeedback(
                        res.ok
                          ? { ok: true, text: 'Média supprimé.' }
                          : { ok: false, text: res.error || 'Suppression impossible.' }
                      );
                    }}
                    className="inline-flex items-center gap-1 text-rose-600 hover:underline"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                    Supprimer
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
};
