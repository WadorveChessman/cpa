import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  Bold,
  BookMarked,
  Code2,
  Eye,
  Heading2,
  Heading3,
  HelpCircle,
  Image as ImageIcon,
  Italic,
  Lightbulb,
  Link as LinkIcon,
  List,
  ListOrdered,
  Sparkles,
  Table,
  Underline,
  Upload,
} from 'lucide-react';
import { estimateReadingMinutes, plainTextToHtml, sanitizeRichHtml } from '../lib/htmlSanitizer';
import { uploadAssetToBucket } from '../lib/storageService';
import type { MediaAsset } from '../types/cpa';

interface RichTextEditorProps {
  value: string;
  onChange: (nextHtml: string) => void;
  mediaAssets?: MediaAsset[];
  courseId?: string;
  onRegisterMediaAsset?: (asset: MediaAsset) => Promise<void> | void;
  minHeightClass?: string;
}

export const RichTextEditor: React.FC<RichTextEditorProps> = ({
  value,
  onChange,
  mediaAssets = [],
  courseId,
  onRegisterMediaAsset,
  minHeightClass = 'min-h-[300px]',
}) => {
  const editorRef = useRef<HTMLDivElement | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [viewMode, setViewMode] = useState<'split' | 'edit' | 'preview'>('edit');
  const [linkPromptOpen, setLinkPromptOpen] = useState(false);
  const [linkUrl, setLinkUrl] = useState('');
  const [linkLabel, setLinkLabel] = useState('');
  const [imagePromptOpen, setImagePromptOpen] = useState(false);
  const [imageUrl, setImageUrl] = useState('');
  const [imageAlt, setImageAlt] = useState('');
  const [uploadingImage, setUploadingImage] = useState(false);
  const [uploadError, setUploadError] = useState('');

  const normalizedHtml = useMemo(() => plainTextToHtml(value || ''), [value]);
  const sanitizedPreview = useMemo(() => sanitizeRichHtml(normalizedHtml), [normalizedHtml]);
  const stats = useMemo(() => estimateReadingMinutes(sanitizedPreview), [sanitizedPreview]);

  useEffect(() => {
    const el = editorRef.current;
    if (!el) return;
    if (document.activeElement !== el && el.innerHTML !== normalizedHtml) {
      el.innerHTML = normalizedHtml;
    }
  }, [normalizedHtml, viewMode]);

  const syncFromDom = () => {
    const el = editorRef.current;
    if (!el) return;
    onChange(sanitizeRichHtml(el.innerHTML));
  };

  const execCommand = (command: string, commandValue?: string) => {
    const el = editorRef.current;
    if (!el) return;
    el.focus();
    try {
      document.execCommand(command, false, commandValue);
    } catch {
      // Ignorer si le navigateur bloque execCommand
    }
    syncFromDom();
  };

  const insertHtmlSnippet = (snippet: string) => {
    const el = editorRef.current;
    if (!el) {
      onChange(sanitizeRichHtml(`${normalizedHtml}\n${snippet}`));
      return;
    }
    el.focus();
    const sel = window.getSelection();
    if (sel && sel.rangeCount > 0 && el.contains(sel.anchorNode)) {
      const range = sel.getRangeAt(0);
      range.deleteContents();
      const fragment = range.createContextualFragment(snippet);
      range.insertNode(fragment);
      range.collapse(false);
      sel.removeAllRanges();
      sel.addRange(range);
    } else {
      el.innerHTML = `${el.innerHTML}${snippet}`;
    }
    syncFromDom();
  };

  const handleInsertLink = () => {
    const cleanUrl = linkUrl.trim();
    if (!cleanUrl || !/^https?:\/\//i.test(cleanUrl)) {
      setUploadError('Entrez une URL valide commençant par https://');
      return;
    }
    const label = (linkLabel.trim() || cleanUrl).replace(/[<>]/g, '');
    insertHtmlSnippet(`<p><a href="${cleanUrl}" target="_blank">${label}</a></p>`);
    setLinkUrl('');
    setLinkLabel('');
    setLinkPromptOpen(false);
    setUploadError('');
  };

  const handleInsertImageUrl = (urlToInsert: string, altText: string) => {
    const cleanUrl = urlToInsert.trim();
    if (!cleanUrl) return;
    const cleanAlt = (altText || 'Illustration pédagogique').replace(/"/g, '&quot;');
    insertHtmlSnippet(`<figure><img src="${cleanUrl}" alt="${cleanAlt}" /></figure><p></p>`);
    setImageUrl('');
    setImageAlt('');
    setImagePromptOpen(false);
    setUploadError('');
  };

  const handleUploadImageFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setUploadingImage(true);
    setUploadError('');
    const uploaded = await uploadAssetToBucket({
      bucket: 'lesson-images',
      file,
      folder: courseId || 'lessons',
    });
    setUploadingImage(false);
    if (!uploaded.ok || !uploaded.publicUrl) {
      setUploadError(uploaded.error || 'Échec du téléversement.');
      return;
    }
    if (onRegisterMediaAsset && uploaded.storagePath) {
      await onRegisterMediaAsset({
        id: `media-${Date.now()}`,
        courseId,
        bucketName: 'lesson-images',
        storagePath: uploaded.storagePath,
        publicUrl: uploaded.publicUrl,
        title: file.name,
        assetType: 'image',
        mimeType: uploaded.mimeType,
        fileSizeBytes: uploaded.fileSizeBytes,
        createdAt: new Date().toISOString(),
      });
    }
    handleInsertImageUrl(uploaded.publicUrl, file.name);
    e.target.value = '';
  };

  const imageLibrary = mediaAssets.filter((m) => m.assetType === 'image' && m.publicUrl);

  return (
    <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 overflow-hidden">
      {/* Barre d'outils */}
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950/70 px-3 py-2">
        <div className="flex flex-wrap items-center gap-1">
          <button
            type="button"
            title="Titre H2"
            onClick={() => execCommand('formatBlock', 'h2')}
            className="rounded-md p-1.5 text-slate-700 dark:text-slate-200 hover:bg-slate-200 dark:hover:bg-slate-800"
          >
            <Heading2 className="w-4 h-4" />
          </button>
          <button
            type="button"
            title="Sous-titre H3"
            onClick={() => execCommand('formatBlock', 'h3')}
            className="rounded-md p-1.5 text-slate-700 dark:text-slate-200 hover:bg-slate-200 dark:hover:bg-slate-800"
          >
            <Heading3 className="w-4 h-4" />
          </button>
          <button
            type="button"
            title="Gras"
            onClick={() => execCommand('bold')}
            className="rounded-md p-1.5 text-slate-700 dark:text-slate-200 hover:bg-slate-200 dark:hover:bg-slate-800"
          >
            <Bold className="w-4 h-4" />
          </button>
          <button
            type="button"
            title="Italique"
            onClick={() => execCommand('italic')}
            className="rounded-md p-1.5 text-slate-700 dark:text-slate-200 hover:bg-slate-200 dark:hover:bg-slate-800"
          >
            <Italic className="w-4 h-4" />
          </button>
          <button
            type="button"
            title="Souligné"
            onClick={() => execCommand('underline')}
            className="rounded-md p-1.5 text-slate-700 dark:text-slate-200 hover:bg-slate-200 dark:hover:bg-slate-800"
          >
            <Underline className="w-4 h-4" />
          </button>
          <span className="mx-1 h-4 w-px bg-slate-300 dark:bg-slate-700" aria-hidden="true" />
          <button
            type="button"
            title="Liste à puces"
            onClick={() => execCommand('insertUnorderedList')}
            className="rounded-md p-1.5 text-slate-700 dark:text-slate-200 hover:bg-slate-200 dark:hover:bg-slate-800"
          >
            <List className="w-4 h-4" />
          </button>
          <button
            type="button"
            title="Liste numérotée"
            onClick={() => execCommand('insertOrderedList')}
            className="rounded-md p-1.5 text-slate-700 dark:text-slate-200 hover:bg-slate-200 dark:hover:bg-slate-800"
          >
            <ListOrdered className="w-4 h-4" />
          </button>
          <button
            type="button"
            title="Insérer un tableau"
            onClick={() =>
              insertHtmlSnippet(
                '<table><thead><tr><th>Concept</th><th>Application</th></tr></thead><tbody><tr><td>Point clé</td><td>Exemple pratique</td></tr></tbody></table><p></p>'
              )
            }
            className="rounded-md p-1.5 text-slate-700 dark:text-slate-200 hover:bg-slate-200 dark:hover:bg-slate-800"
          >
            <Table className="w-4 h-4" />
          </button>
          <button
            type="button"
            title="Bloc code / formule"
            onClick={() => insertHtmlSnippet('<pre><code>Formule ou commande technique ici</code></pre><p></p>')}
            className="rounded-md p-1.5 text-slate-700 dark:text-slate-200 hover:bg-slate-200 dark:hover:bg-slate-800"
          >
            <Code2 className="w-4 h-4" />
          </button>
          <span className="mx-1 h-4 w-px bg-slate-300 dark:bg-slate-700" aria-hidden="true" />
          <button
            type="button"
            title="Encadré Astuce"
            onClick={() =>
              insertHtmlSnippet(
                '<div data-callout="tip"><p><strong>Astuce pratique :</strong> Expliquez ici un conseil métier important.</p></div><p></p>'
              )
            }
            className="inline-flex items-center gap-1 rounded-md px-2 py-1 text-xs font-medium text-blue-700 dark:text-blue-300 hover:bg-blue-50 dark:hover:bg-blue-950/50"
          >
            <Lightbulb className="w-3.5 h-3.5" />
            Astuce
          </button>
          <button
            type="button"
            title="Encadré Attention"
            onClick={() =>
              insertHtmlSnippet(
                '<div data-callout="warning"><p><strong>Attention :</strong> Point de vigilance à retenir.</p></div><p></p>'
              )
            }
            className="inline-flex items-center gap-1 rounded-md px-2 py-1 text-xs font-medium text-amber-700 dark:text-amber-300 hover:bg-amber-50 dark:hover:bg-amber-950/50"
          >
            <AlertTriangle className="w-3.5 h-3.5" />
            Attention
          </button>
          <button
            type="button"
            title="Encadré Exemple"
            onClick={() =>
              insertHtmlSnippet(
                '<div data-callout="example"><p><strong>Exemple concret :</strong> Cas réel illustrant la notion.</p></div><p></p>'
              )
            }
            className="inline-flex items-center gap-1 rounded-md px-2 py-1 text-xs font-medium text-emerald-700 dark:text-emerald-300 hover:bg-emerald-50 dark:hover:bg-emerald-950/50"
          >
            <Sparkles className="w-3.5 h-3.5" />
            Exemple
          </button>
          <button
            type="button"
            title="Encadré Synthèse"
            onClick={() =>
              insertHtmlSnippet(
                '<div data-callout="summary"><p><strong>À retenir :</strong><ul><li>Point clé 1</li><li>Point clé 2</li></ul></p></div><p></p>'
              )
            }
            className="inline-flex items-center gap-1 rounded-md px-2 py-1 text-xs font-medium text-slate-700 dark:text-slate-300 hover:bg-slate-200 dark:hover:bg-slate-800"
          >
            <BookMarked className="w-3.5 h-3.5" />
            Synthèse
          </button>
          <button
            type="button"
            title="Question de compréhension"
            onClick={() =>
              insertHtmlSnippet(
                '<div data-callout="tip"><p><strong>Question de réflexion :</strong> Comment appliqueriez-vous cette méthode dans un contexte réel ?</p></div><p></p>'
              )
            }
            className="inline-flex items-center gap-1 rounded-md px-2 py-1 text-xs font-medium text-slate-700 dark:text-slate-300 hover:bg-slate-200 dark:hover:bg-slate-800"
          >
            <HelpCircle className="w-3.5 h-3.5" />
            Question
          </button>
          <button
            type="button"
            title="Insérer un lien"
            onClick={() => {
              setLinkPromptOpen((v) => !v);
              setImagePromptOpen(false);
            }}
            className="rounded-md p-1.5 text-slate-700 dark:text-slate-200 hover:bg-slate-200 dark:hover:bg-slate-800"
          >
            <LinkIcon className="w-4 h-4" />
          </button>
          <button
            type="button"
            title="Insérer ou téléverser une image"
            onClick={() => {
              setImagePromptOpen((v) => !v);
              setLinkPromptOpen(false);
            }}
            className="rounded-md p-1.5 text-slate-700 dark:text-slate-200 hover:bg-slate-200 dark:hover:bg-slate-800"
          >
            <ImageIcon className="w-4 h-4" />
          </button>
        </div>

        <div className="flex items-center gap-1 rounded-lg bg-slate-200/70 dark:bg-slate-800 p-0.5 text-xs">
          <button
            type="button"
            onClick={() => setViewMode('edit')}
            className={`rounded-md px-2.5 py-1 font-medium whitespace-nowrap ${
              viewMode === 'edit' ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-xs' : 'text-slate-600 dark:text-slate-300'
            }`}
          >
            Éditeur
          </button>
          <button
            type="button"
            onClick={() => setViewMode('split')}
            className={`hidden md:inline-flex rounded-md px-2.5 py-1 font-medium whitespace-nowrap ${
              viewMode === 'split' ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-xs' : 'text-slate-600 dark:text-slate-300'
            }`}
          >
            Côte à côte
          </button>
          <button
            type="button"
            onClick={() => setViewMode('preview')}
            className={`inline-flex items-center gap-1 rounded-md px-2.5 py-1 font-medium whitespace-nowrap ${
              viewMode === 'preview' ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-xs' : 'text-slate-600 dark:text-slate-300'
            }`}
          >
            <Eye className="w-3.5 h-3.5" />
            Aperçu
          </button>
        </div>
      </div>

      {/* Panneau d'insertion de lien */}
      {linkPromptOpen && (
        <div className="flex flex-wrap items-end gap-2 border-b border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-900 px-3 py-2.5 text-xs">
          <div className="flex-1 min-w-[180px]">
            <label className="block font-medium text-slate-600 dark:text-slate-300 mb-1">URL (https://...)</label>
            <input
              type="url"
              value={linkUrl}
              onChange={(e) => setLinkUrl(e.target.value)}
              placeholder="https://..."
              className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-2.5 py-1.5 text-xs"
            />
          </div>
          <div className="flex-1 min-w-[140px]">
            <label className="block font-medium text-slate-600 dark:text-slate-300 mb-1">Libellé du lien</label>
            <input
              type="text"
              value={linkLabel}
              onChange={(e) => setLinkLabel(e.target.value)}
              placeholder="Consulter la ressource"
              className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-2.5 py-1.5 text-xs"
            />
          </div>
          <button
            type="button"
            onClick={handleInsertLink}
            className="rounded-lg bg-blue-700 px-3 py-1.5 font-semibold text-white hover:bg-blue-800"
          >
            Insérer
          </button>
          <button
            type="button"
            onClick={() => setLinkPromptOpen(false)}
            className="rounded-lg border border-slate-300 dark:border-slate-700 px-2.5 py-1.5 text-slate-600 dark:text-slate-300"
          >
            Annuler
          </button>
        </div>
      )}

      {/* Panneau d'insertion d'image */}
      {imagePromptOpen && (
        <div className="space-y-2.5 border-b border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-900 px-3 py-3 text-xs">
          <div className="flex flex-wrap items-end gap-2">
            <div className="flex-1 min-w-[200px]">
              <label className="block font-medium text-slate-600 dark:text-slate-300 mb-1">URL de l’image</label>
              <input
                type="url"
                value={imageUrl}
                onChange={(e) => setImageUrl(e.target.value)}
                placeholder="https://..."
                className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-2.5 py-1.5 text-xs"
              />
            </div>
            <div className="flex-1 min-w-[140px]">
              <label className="block font-medium text-slate-600 dark:text-slate-300 mb-1">Description (alt)</label>
              <input
                type="text"
                value={imageAlt}
                onChange={(e) => setImageAlt(e.target.value)}
                placeholder="Schéma explicatif"
                className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-2.5 py-1.5 text-xs"
              />
            </div>
            <button
              type="button"
              onClick={() => handleInsertImageUrl(imageUrl, imageAlt)}
              className="rounded-lg bg-blue-700 px-3 py-1.5 font-semibold text-white hover:bg-blue-800"
            >
              Insérer URL
            </button>
            <input
              ref={fileInputRef}
              type="file"
              accept="image/*"
              className="hidden"
              onChange={handleUploadImageFile}
            />
            <button
              type="button"
              disabled={uploadingImage}
              onClick={() => fileInputRef.current?.click()}
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-1.5 font-medium text-slate-800 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800"
            >
              <Upload className="w-3.5 h-3.5" />
              {uploadingImage ? 'Téléversement...' : 'Téléverser'}
            </button>
          </div>
          {imageLibrary.length > 0 && (
            <div className="flex flex-wrap items-center gap-1.5">
              <span className="text-slate-500">Bibliothèque :</span>
              {imageLibrary.slice(0, 6).map((asset) => (
                <button
                  key={asset.id}
                  type="button"
                  onClick={() => asset.publicUrl && handleInsertImageUrl(asset.publicUrl, asset.title)}
                  className="rounded-md border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 px-2 py-1 text-slate-700 dark:text-slate-200 hover:border-blue-500"
                >
                  {asset.title}
                </button>
              ))}
            </div>
          )}
        </div>
      )}

      {uploadError && (
        <div className="border-b border-rose-200 bg-rose-50 px-3 py-1.5 text-xs text-rose-700">
          {uploadError}
        </div>
      )}

      {/* Zone édition / aperçu */}
      <div className={viewMode === 'split' ? 'grid md:grid-cols-2 divide-y md:divide-y-0 md:divide-x divide-slate-200 dark:divide-slate-800' : ''}>
        {viewMode !== 'preview' && (
          <div className="p-4">
            <div
              ref={editorRef}
              contentEditable
              suppressContentEditableWarning
              onInput={syncFromDom}
              onBlur={syncFromDom}
              aria-label="Éditeur pédagogique structuré"
              className={`cpa-prose ${minHeightClass} max-h-[560px] overflow-y-auto outline-none focus:ring-0`}
            />
          </div>
        )}

        {(viewMode === 'split' || viewMode === 'preview') && (
          <div className="bg-slate-50/50 dark:bg-slate-950/40 p-4">
            <p className="mb-2 text-xs font-medium text-slate-500">Aperçu étudiant (HTML nettoyé)</p>
            <div
              className={`cpa-prose ${minHeightClass} max-h-[560px] overflow-y-auto`}
              dangerouslySetInnerHTML={{
                __html: sanitizedPreview || '<p>Le contenu rédigé apparaîtra ici…</p>',
              }}
            />
          </div>
        )}
      </div>

      {/* Pied d'éditeur */}
      <div className="flex items-center justify-between border-t border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950/60 px-3 py-1.5 text-xs text-slate-500 tabular-nums">
        <span>HTML sécurisé · Titres, tableaux, callouts et médias pris en charge</span>
        <span>
          {stats.words} mot(s) · {stats.minutes} min de lecture
        </span>
      </div>
    </div>
  );
};
