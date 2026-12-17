import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  AlignCenter,
  AlignJustify,
  AlignLeft,
  AlignRight,
  Bold,
  BookMarked,
  ClipboardPaste,
  Code2,
  Eraser,
  Eye,
  HelpCircle,
  Highlighter,
  Image as ImageIcon,
  Indent,
  Italic,
  Lightbulb,
  Link as LinkIcon,
  List,
  ListOrdered,
  Maximize2,
  Minimize2,
  Minus,
  Outdent,
  Palette,
  Quote,
  Redo2,
  Sparkles,
  Strikethrough,
  Table as TableIcon,
  Underline,
  Undo2,
  Upload,
} from 'lucide-react';
import {
  cleanPastedHtml,
  estimateReadingMinutes,
  plainTextToHtml,
  sanitizeRichHtml,
} from '../lib/htmlSanitizer';
import { uploadAssetToBucket } from '../lib/storageService';
import type { MediaAsset } from '../types/cpa';

interface RichTextEditorProps {
  value: string;
  onChange: (nextHtml: string) => void;
  mediaAssets?: MediaAsset[];
  courseId?: string;
  onRegisterMediaAsset?: (asset: MediaAsset) => Promise<void> | void;
  minHeightClass?: string;
  onForceSave?: () => void;
}

interface ActiveFormatState {
  bold: boolean;
  italic: boolean;
  underline: boolean;
  strikeThrough: boolean;
  unorderedList: boolean;
  orderedList: boolean;
  align: 'left' | 'center' | 'right' | 'justify';
  blockTag: 'p' | 'h1' | 'h2' | 'h3' | 'h4' | 'blockquote' | 'pre';
  fontFamily: string;
  fontSize: string;
  lineHeight: string;
  inTable: boolean;
}

const DEFAULT_FORMAT_STATE: ActiveFormatState = {
  bold: false,
  italic: false,
  underline: false,
  strikeThrough: false,
  unorderedList: false,
  orderedList: false,
  align: 'left',
  blockTag: 'p',
  fontFamily: '',
  fontSize: '16px',
  lineHeight: '1.75',
  inTable: false,
};

const FONT_OPTIONS = [
  { label: 'Police par défaut', value: '' },
  { label: 'DM Sans', value: "'DM Sans', sans-serif" },
  { label: 'Plus Jakarta Sans', value: "'Plus Jakarta Sans', sans-serif" },
  { label: 'Georgia (Sérif)', value: 'Georgia, serif' },
  { label: 'Arial', value: 'Arial, sans-serif' },
  { label: 'Verdana', value: 'Verdana, sans-serif' },
  { label: 'Courier New', value: "'Courier New', monospace" },
];

const FONT_SIZE_OPTIONS = ['12px', '14px', '16px', '18px', '20px', '24px', '28px', '32px'];
const LINE_HEIGHT_OPTIONS = [
  { label: '1.15 (Compact)', value: '1.15' },
  { label: '1.35', value: '1.35' },
  { label: '1.50 (Standard)', value: '1.5' },
  { label: '1.75 (Confort)', value: '1.75' },
  { label: '2.00 (Aéré)', value: '2' },
];

const TEXT_COLORS = [
  { label: 'Noir encre', hex: '#0f172a' },
  { label: 'Gris ardoise', hex: '#475569' },
  { label: 'Bleu CPA', hex: '#1d4ed8' },
  { label: 'Vert émeraude', hex: '#047857' },
  { label: 'Ambre foncé', hex: '#b45309' },
  { label: 'Rouge carmin', hex: '#be123c' },
  { label: 'Indigo', hex: '#4338ca' },
];

const HIGHLIGHT_COLORS = [
  { label: 'Sans surlignage', hex: 'transparent' },
  { label: 'Jaune doux', hex: '#fef08a' },
  { label: 'Bleu ciel', hex: '#dbeafe' },
  { label: 'Vert menthe', hex: '#dcfce7' },
  { label: 'Rose poudré', hex: '#ffe4e6' },
  { label: 'Lavande', hex: '#ede9fe' },
];

const BLOCK_LABELS: Record<ActiveFormatState['blockTag'], string> = {
  p: 'Paragraphe',
  h1: 'Titre 1',
  h2: 'Titre 2',
  h3: 'Titre 3',
  h4: 'Sous-titre',
  blockquote: 'Citation',
  pre: 'Code',
};

export const RichTextEditor: React.FC<RichTextEditorProps> = ({
  value,
  onChange,
  mediaAssets = [],
  courseId,
  onRegisterMediaAsset,
  minHeightClass = 'min-h-[440px]',
  onForceSave,
}) => {
  const editorRef = useRef<HTMLDivElement | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const lastEmittedRef = useRef<string>('');
  const savedRangeRef = useRef<Range | null>(null);

  const [viewMode, setViewMode] = useState<'split' | 'edit' | 'preview'>('edit');
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [pasteMode, setPasteMode] = useState<'clean' | 'plain'>('clean');
  const [formatState, setFormatState] = useState<ActiveFormatState>(DEFAULT_FORMAT_STATE);

  // Popovers / modales inline
  const [linkPromptOpen, setLinkPromptOpen] = useState(false);
  const [linkUrl, setLinkUrl] = useState('');
  const [linkLabel, setLinkLabel] = useState('');
  const [imagePromptOpen, setImagePromptOpen] = useState(false);
  const [imageUrl, setImageUrl] = useState('');
  const [imageAlt, setImageAlt] = useState('');
  const [colorPopover, setColorPopover] = useState<'text' | 'highlight' | null>(null);
  const [tablePopoverOpen, setTablePopoverOpen] = useState(false);
  const [tableHover, setTableHover] = useState<{ rows: number; cols: number }>({ rows: 3, cols: 3 });

  const [uploadingImage, setUploadingImage] = useState(false);
  const [uploadError, setUploadError] = useState('');

  const normalizedHtml = useMemo(() => plainTextToHtml(value || ''), [value]);
  const sanitizedPreview = useMemo(() => sanitizeRichHtml(normalizedHtml), [normalizedHtml]);
  const stats = useMemo(() => estimateReadingMinutes(sanitizedPreview), [sanitizedPreview]);

  // Synchronise le DOM seulement quand la source externe change réellement (jamais pendant la frappe)
  useEffect(() => {
    const el = editorRef.current;
    if (!el || viewMode === 'preview') return;
    if (normalizedHtml !== lastEmittedRef.current && el.innerHTML !== normalizedHtml) {
      el.innerHTML = normalizedHtml;
      lastEmittedRef.current = normalizedHtml;
    }
  }, [normalizedHtml, viewMode]);

  useEffect(() => {
    if (!isFullscreen) return;
    const handleEsc = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setIsFullscreen(false);
    };
    window.addEventListener('keydown', handleEsc);
    return () => window.removeEventListener('keydown', handleEsc);
  }, [isFullscreen]);

  const configureBrowserParagraphs = () => {
    try {
      document.execCommand('defaultParagraphSeparator', false, 'p');
      document.execCommand('styleWithCSS', false, 'false');
    } catch {
      // Certaines plateformes ignorent ces commandes sans erreur fatale
    }
  };

  const getAnchorBlock = (el: HTMLDivElement): HTMLElement | null => {
    const sel = window.getSelection();
    if (!sel || sel.rangeCount === 0) return null;
    let node: Node | null = sel.anchorNode;
    while (node && node !== el) {
      if (
        node instanceof HTMLElement &&
        /^(P|H1|H2|H3|H4|LI|BLOCKQUOTE|PRE|DIV|TD|TH)$/.test(node.tagName)
      ) {
        return node;
      }
      node = node.parentNode;
    }
    return null;
  };

  const refreshFormatState = useCallback(() => {
    const el = editorRef.current;
    if (!el) return;
    const sel = window.getSelection();
    if (!sel || sel.rangeCount === 0 || !el.contains(sel.anchorNode)) {
      return;
    }
    savedRangeRef.current = sel.getRangeAt(0).cloneRange();

    let bold = false;
    let italic = false;
    let underline = false;
    let strikeThrough = false;
    let unorderedList = false;
    let orderedList = false;
    let align: ActiveFormatState['align'] = 'left';

    try {
      bold = document.queryCommandState('bold');
      italic = document.queryCommandState('italic');
      underline = document.queryCommandState('underline');
      strikeThrough = document.queryCommandState('strikeThrough');
      unorderedList = document.queryCommandState('insertUnorderedList');
      orderedList = document.queryCommandState('insertOrderedList');
      if (document.queryCommandState('justifyCenter')) align = 'center';
      else if (document.queryCommandState('justifyRight')) align = 'right';
      else if (document.queryCommandState('justifyFull')) align = 'justify';
    } catch {
      // fallback
    }

    const block = getAnchorBlock(el);
    const tagLower = block?.tagName.toLowerCase();
    const blockTag: ActiveFormatState['blockTag'] =
      tagLower === 'h1' ||
      tagLower === 'h2' ||
      tagLower === 'h3' ||
      tagLower === 'h4' ||
      tagLower === 'blockquote' ||
      tagLower === 'pre'
        ? tagLower
        : 'p';

    // Ne jamais allumer le bouton Gras uniquement parce qu'on est dans un Titre H1..H4
    if (blockTag === 'h1' || blockTag === 'h2' || blockTag === 'h3' || blockTag === 'h4') {
      bold = false;
    }

    const anchorEl =
      sel.anchorNode instanceof HTMLElement ? sel.anchorNode : sel.anchorNode?.parentElement;
    const inTable = Boolean(anchorEl?.closest('table'));
    const computedFontSize = anchorEl ? window.getComputedStyle(anchorEl).fontSize : '16px';
    const fontSizeMatch = FONT_SIZE_OPTIONS.find((s) => s === computedFontSize) || '16px';
    const inlineLineHeight = block?.style.lineHeight || '';

    setFormatState({
      bold,
      italic,
      underline,
      strikeThrough,
      unorderedList,
      orderedList,
      align,
      blockTag,
      fontFamily: anchorEl?.style.fontFamily || '',
      fontSize: fontSizeMatch,
      lineHeight: inlineLineHeight || '1.75',
      inTable,
    });
  }, []);

  useEffect(() => {
    const handleSelectionChange = () => {
      refreshFormatState();
    };
    document.addEventListener('selectionchange', handleSelectionChange);
    return () => document.removeEventListener('selectionchange', handleSelectionChange);
  }, [refreshFormatState]);

  const restoreSelectionIfInside = (el: HTMLDivElement) => {
    const sel = window.getSelection();
    if (!sel) return;
    if (sel.rangeCount > 0 && el.contains(sel.anchorNode)) return;
    if (savedRangeRef.current && el.contains(savedRangeRef.current.startContainer)) {
      sel.removeAllRanges();
      sel.addRange(savedRangeRef.current);
    }
  };

  const syncFromDom = () => {
    const el = editorRef.current;
    if (!el) return;
    const rawHtml = el.innerHTML;
    // Nettoie l'état vide résiduel (<br> ou <b> vide) pour éviter le gras persistant
    if (rawHtml === '<br>' || rawHtml === '<div><br></div>' || rawHtml === '<p><br></p>') {
      lastEmittedRef.current = '';
      onChange('');
      refreshFormatState();
      return;
    }
    const clean = sanitizeRichHtml(rawHtml);
    lastEmittedRef.current = clean;
    onChange(clean);
    refreshFormatState();
  };

  const execCommand = (command: string, commandValue?: string, useCss = false) => {
    const el = editorRef.current;
    if (!el) return;
    el.focus();
    restoreSelectionIfInside(el);
    configureBrowserParagraphs();
    try {
      if (useCss) {
        document.execCommand('styleWithCSS', false, 'true');
      }
      document.execCommand(command, false, commandValue);
    } catch {
      // ignore unsupported command
    } finally {
      if (useCss) {
        try {
          document.execCommand('styleWithCSS', false, 'false');
        } catch {
          // ignore
        }
      }
    }
    syncFromDom();
  };

  const applyInlineStyleToSelection = (styleProp: 'fontSize' | 'fontFamily', styleVal: string) => {
    const el = editorRef.current;
    if (!el) return;
    el.focus();
    restoreSelectionIfInside(el);
    const sel = window.getSelection();
    if (!sel || sel.rangeCount === 0) return;

    const range = sel.getRangeAt(0);
    if (!el.contains(range.commonAncestorContainer)) return;

    if (range.collapsed) {
      const block = getAnchorBlock(el);
      if (block) {
        block.style[styleProp] = styleVal;
        syncFromDom();
      }
      return;
    }

    const span = document.createElement('span');
    span.style[styleProp] = styleVal;
    try {
      const extracted = range.extractContents();
      span.appendChild(extracted);
      range.insertNode(span);
      const nextRange = document.createRange();
      nextRange.selectNodeContents(span);
      sel.removeAllRanges();
      sel.addRange(nextRange);
    } catch {
      // repli sûr
    }
    syncFromDom();
  };

  const applyLineHeight = (lh: string) => {
    const el = editorRef.current;
    if (!el) return;
    el.focus();
    restoreSelectionIfInside(el);
    const block = getAnchorBlock(el);
    if (block) {
      block.style.lineHeight = lh;
      syncFromDom();
    }
  };

  const toggleParagraphSpacing = () => {
    const el = editorRef.current;
    if (!el) return;
    el.focus();
    restoreSelectionIfInside(el);
    const block = getAnchorBlock(el);
    if (!block) return;
    const hasExtra = Boolean(block.style.marginTop || block.style.marginBottom);
    block.style.marginTop = hasExtra ? '' : '14px';
    block.style.marginBottom = hasExtra ? '' : '18px';
    syncFromDom();
  };

  const handleClearFormatting = () => {
    const el = editorRef.current;
    if (!el) return;
    el.focus();
    restoreSelectionIfInside(el);
    try {
      if (document.queryCommandState('bold')) document.execCommand('bold', false);
      if (document.queryCommandState('italic')) document.execCommand('italic', false);
      if (document.queryCommandState('underline')) document.execCommand('underline', false);
      if (document.queryCommandState('strikeThrough')) document.execCommand('strikeThrough', false);
      document.execCommand('removeFormat', false);
      document.execCommand('formatBlock', false, 'p');
    } catch {
      // ignore
    }
    const block = getAnchorBlock(el);
    if (block) {
      block.removeAttribute('style');
    }
    syncFromDom();
  };

  const insertHtmlSnippet = (snippet: string) => {
    const el = editorRef.current;
    if (!el) {
      const next = sanitizeRichHtml(`${normalizedHtml}\n${snippet}`);
      lastEmittedRef.current = next;
      onChange(next);
      return;
    }
    el.focus();
    restoreSelectionIfInside(el);
    configureBrowserParagraphs();

    const sel = window.getSelection();
    if (sel && sel.rangeCount > 0 && el.contains(sel.anchorNode)) {
      const range = sel.getRangeAt(0);
      range.deleteContents();
      const fragment = range.createContextualFragment(snippet);
      const lastInserted = fragment.lastChild;
      range.insertNode(fragment);
      if (lastInserted) {
        const afterRange = document.createRange();
        afterRange.setStartAfter(lastInserted);
        afterRange.collapse(true);
        sel.removeAllRanges();
        sel.addRange(afterRange);
      }
    } else {
      el.innerHTML = `${el.innerHTML}${snippet}`;
    }
    syncFromDom();
  };

  const handleInsertTable = (rows: number, cols: number) => {
    const headers = Array.from({ length: cols }, (_, i) => `<th>Colonne ${i + 1}</th>`).join('');
    const bodyRows = Array.from({ length: Math.max(1, rows - 1) }, () => {
      const cells = Array.from({ length: cols }, () => '<td>Contenu</td>').join('');
      return `<tr>${cells}</tr>`;
    }).join('');
    insertHtmlSnippet(
      `<table><thead><tr>${headers}</tr></thead><tbody>${bodyRows}</tbody></table><p><br /></p>`
    );
    setTablePopoverOpen(false);
  };

  const modifyActiveTable = (action: 'add_row' | 'del_row' | 'add_col' | 'del_col') => {
    const el = editorRef.current;
    if (!el) return;
    const sel = window.getSelection();
    const node = sel?.anchorNode;
    const cell =
      (node instanceof HTMLElement ? node : node?.parentElement)?.closest('td, th') as
        | HTMLTableCellElement
        | null;
    const row = cell?.closest('tr') as HTMLTableRowElement | null;
    const table = row?.closest('table') as HTMLTableElement | null;
    if (!table || !row || !cell) return;

    const colCount = row.cells.length;
    if (action === 'add_row') {
      const targetBody = table.tBodies[0] || table;
      const newRow = targetBody.insertRow(row.sectionRowIndex + 1);
      for (let i = 0; i < colCount; i += 1) {
        const td = newRow.insertCell();
        td.textContent = 'Cellule';
      }
    } else if (action === 'del_row') {
      if (table.rows.length > 1) {
        row.remove();
      }
    } else if (action === 'add_col') {
      const insertIdx = cell.cellIndex + 1;
      Array.from(table.rows).forEach((r) => {
        const isHeader = r.parentElement?.tagName === 'THEAD';
        const newCell = document.createElement(isHeader ? 'th' : 'td');
        newCell.textContent = isHeader ? 'Titre' : 'Cellule';
        r.insertBefore(newCell, r.cells[insertIdx] ?? null);
      });
    } else if (action === 'del_col') {
      if (colCount > 1) {
        const idx = cell.cellIndex;
        Array.from(table.rows).forEach((r) => {
          if (r.cells[idx]) r.deleteCell(idx);
        });
      }
    }
    syncFromDom();
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLDivElement>) => {
    const isMod = e.ctrlKey || e.metaKey;
    if (isMod && e.key.toLowerCase() === 's') {
      if (onForceSave) {
        e.preventDefault();
        onForceSave();
      }
      return;
    }

    if (isMod && e.key.toLowerCase() === 'b') {
      e.preventDefault();
      execCommand('bold');
      return;
    }
    if (isMod && e.key.toLowerCase() === 'i') {
      e.preventDefault();
      execCommand('italic');
      return;
    }
    if (isMod && e.key.toLowerCase() === 'u') {
      e.preventDefault();
      execCommand('underline');
      return;
    }

    if (e.key === 'Tab') {
      e.preventDefault();
      execCommand(e.shiftKey ? 'outdent' : 'indent');
      return;
    }

    // Empêcher l'héritage gras après un titre (H1..H4) sur Entrée
    if (e.key === 'Enter' && !e.shiftKey) {
      const el = editorRef.current;
      if (!el) return;
      const block = getAnchorBlock(el);
      const isHeading = block && /^H[1-4]$/.test(block.tagName);
      if (isHeading) {
        window.requestAnimationFrame(() => {
          configureBrowserParagraphs();
          const newBlock = getAnchorBlock(el);
          if (newBlock && /^H[1-4]$/.test(newBlock.tagName)) {
            try {
              document.execCommand('formatBlock', false, 'p');
            } catch {
              // ignore
            }
          }
          try {
            if (document.queryCommandState('bold')) {
              document.execCommand('bold', false);
            }
          } catch {
            // ignore
          }
          syncFromDom();
        });
      }
    }
  };

  const handlePaste = (e: React.ClipboardEvent<HTMLDivElement>) => {
    e.preventDefault();
    const htmlData = e.clipboardData.getData('text/html');
    const plainData = e.clipboardData.getData('text/plain');

    let cleanedToInsert = '';
    if (pasteMode === 'plain' || !htmlData) {
      cleanedToInsert = cleanPastedHtml(htmlData || plainTextToHtml(plainData), 'plain');
    } else {
      cleanedToInsert = cleanPastedHtml(htmlData, 'clean');
    }

    if (!cleanedToInsert && plainData) {
      cleanedToInsert = plainTextToHtml(plainData);
    }
    if (!cleanedToInsert) return;

    const el = editorRef.current;
    if (el) {
      el.focus();
      try {
        if (document.queryCommandState('bold')) {
          document.execCommand('bold', false);
        }
      } catch {
        // ignore
      }
    }
    insertHtmlSnippet(cleanedToInsert);
  };

  const handleInsertLink = () => {
    const cleanUrl = linkUrl.trim();
    if (!cleanUrl || !/^https?:\/\//i.test(cleanUrl)) {
      setUploadError('Entrez une URL valide commençant par https://');
      return;
    }
    const label = (linkLabel.trim() || cleanUrl).replace(/[<>]/g, '');
    insertHtmlSnippet(`<a href="${cleanUrl}" target="_blank">${label}</a>&nbsp;`);
    setLinkUrl('');
    setLinkLabel('');
    setLinkPromptOpen(false);
    setUploadError('');
  };

  const handleInsertImageUrl = (urlToInsert: string, altText: string) => {
    const cleanUrl = urlToInsert.trim();
    if (!cleanUrl) return;
    const cleanAlt = (altText || 'Illustration pédagogique').replace(/"/g, '&quot;');
    insertHtmlSnippet(`<figure><img src="${cleanUrl}" alt="${cleanAlt}" /></figure><p><br /></p>`);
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

  const btnCls = (active = false) =>
    `rounded-md p-1.5 transition-colors whitespace-nowrap ${
      active
        ? 'bg-blue-700 text-white'
        : 'text-slate-700 dark:text-slate-200 hover:bg-slate-200 dark:hover:bg-slate-800'
    }`;

  return (
    <div
      className={
        isFullscreen
          ? 'fixed inset-0 z-50 flex flex-col bg-white dark:bg-slate-900'
          : 'rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 overflow-hidden'
      }
    >
      {/* Ruban supérieur Word — Ligne 1 : Historique, Titres, Police, Taille, Styles, Couleurs */}
      <div className="border-b border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950/80 px-3 py-2 space-y-2">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap items-center gap-1">
            <button
              type="button"
              title="Annuler (Ctrl+Z)"
              onClick={() => execCommand('undo')}
              className={btnCls(false)}
            >
              <Undo2 className="w-4 h-4" />
            </button>
            <button
              type="button"
              title="Rétablir (Ctrl+Y)"
              onClick={() => execCommand('redo')}
              className={btnCls(false)}
            >
              <Redo2 className="w-4 h-4" />
            </button>

            <span className="mx-1 h-4 w-px bg-slate-300 dark:bg-slate-700" aria-hidden="true" />

            {/* Style de bloc */}
            <select
              aria-label="Style de bloc"
              value={formatState.blockTag}
              onChange={(e) => {
                const tag = e.target.value;
                execCommand('formatBlock', tag);
              }}
              className="rounded-md border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-2 py-1 text-xs font-medium text-slate-800 dark:text-slate-100"
            >
              <option value="p">Paragraphe normal</option>
              <option value="h1">Titre 1 (Chapitre)</option>
              <option value="h2">Titre 2 (Section)</option>
              <option value="h3">Titre 3 (Sous-section)</option>
              <option value="h4">Titre 4</option>
              <option value="blockquote">Citation</option>
            </select>

            {/* Police */}
            <select
              aria-label="Famille de police"
              value={formatState.fontFamily}
              onChange={(e) => applyInlineStyleToSelection('fontFamily', e.target.value)}
              className="hidden sm:inline-block rounded-md border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-2 py-1 text-xs text-slate-800 dark:text-slate-100 max-w-[140px]"
            >
              {FONT_OPTIONS.map((f) => (
                <option key={f.label} value={f.value}>
                  {f.label}
                </option>
              ))}
            </select>

            {/* Taille */}
            <select
              aria-label="Taille de police"
              value={formatState.fontSize}
              onChange={(e) => applyInlineStyleToSelection('fontSize', e.target.value)}
              className="rounded-md border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-2 py-1 text-xs font-mono text-slate-800 dark:text-slate-100"
            >
              {FONT_SIZE_OPTIONS.map((s) => (
                <option key={s} value={s}>
                  {s}
                </option>
              ))}
            </select>

            <span className="mx-1 h-4 w-px bg-slate-300 dark:bg-slate-700" aria-hidden="true" />

            {/* Gras, Italique, Souligné, Barré */}
            <button
              type="button"
              title="Gras (Ctrl+B)"
              aria-pressed={formatState.bold}
              onClick={() => execCommand('bold')}
              className={btnCls(formatState.bold)}
            >
              <Bold className="w-4 h-4" />
            </button>
            <button
              type="button"
              title="Italique (Ctrl+I)"
              aria-pressed={formatState.italic}
              onClick={() => execCommand('italic')}
              className={btnCls(formatState.italic)}
            >
              <Italic className="w-4 h-4" />
            </button>
            <button
              type="button"
              title="Souligné (Ctrl+U)"
              aria-pressed={formatState.underline}
              onClick={() => execCommand('underline')}
              className={btnCls(formatState.underline)}
            >
              <Underline className="w-4 h-4" />
            </button>
            <button
              type="button"
              title="Barré"
              aria-pressed={formatState.strikeThrough}
              onClick={() => execCommand('strikeThrough')}
              className={btnCls(formatState.strikeThrough)}
            >
              <Strikethrough className="w-4 h-4" />
            </button>

            {/* Couleur du texte & Surlignage */}
            <div className="relative">
              <button
                type="button"
                title="Couleur du texte"
                onClick={() => {
                  setColorPopover((c) => (c === 'text' ? null : 'text'));
                  setTablePopoverOpen(false);
                }}
                className={btnCls(colorPopover === 'text')}
              >
                <Palette className="w-4 h-4" />
              </button>
              {colorPopover === 'text' && (
                <div className="absolute left-0 top-9 z-30 w-44 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 p-2 shadow-lg space-y-1.5">
                  <p className="text-[11px] font-semibold text-slate-500">Couleur du texte</p>
                  <div className="grid grid-cols-4 gap-1.5">
                    {TEXT_COLORS.map((c) => (
                      <button
                        key={c.hex}
                        type="button"
                        title={c.label}
                        onClick={() => {
                          execCommand('foreColor', c.hex, true);
                          setColorPopover(null);
                        }}
                        className="h-6 w-full rounded border border-slate-200 dark:border-slate-700"
                        style={{ backgroundColor: c.hex }}
                      />
                    ))}
                  </div>
                </div>
              )}
            </div>

            <div className="relative">
              <button
                type="button"
                title="Surlignage"
                onClick={() => {
                  setColorPopover((c) => (c === 'highlight' ? null : 'highlight'));
                  setTablePopoverOpen(false);
                }}
                className={btnCls(colorPopover === 'highlight')}
              >
                <Highlighter className="w-4 h-4" />
              </button>
              {colorPopover === 'highlight' && (
                <div className="absolute left-0 top-9 z-30 w-44 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 p-2 shadow-lg space-y-1.5">
                  <p className="text-[11px] font-semibold text-slate-500">Surligner</p>
                  <div className="grid grid-cols-3 gap-1.5">
                    {HIGHLIGHT_COLORS.map((c) => (
                      <button
                        key={c.label}
                        type="button"
                        title={c.label}
                        onClick={() => {
                          execCommand('hiliteColor', c.hex, true);
                          setColorPopover(null);
                        }}
                        className="h-6 w-full rounded border border-slate-300 dark:border-slate-700 text-[10px]"
                        style={{ backgroundColor: c.hex === 'transparent' ? '#ffffff' : c.hex }}
                      >
                        {c.hex === 'transparent' ? 'Aucun' : ''}
                      </button>
                    ))}
                  </div>
                </div>
              )}
            </div>

            <button
              type="button"
              title="Effacer la mise en forme"
              onClick={handleClearFormatting}
              className={btnCls(false)}
            >
              <Eraser className="w-4 h-4" />
            </button>
          </div>

          {/* Modes d'affichage + Plein écran */}
          <div className="flex flex-wrap items-center gap-1.5">
            <button
              type="button"
              title="Mode de collage Word / Google Docs"
              onClick={() => setPasteMode((m) => (m === 'clean' ? 'plain' : 'clean'))}
              className="inline-flex items-center gap-1 rounded-md border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-2 py-1 text-[11px] font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 whitespace-nowrap"
            >
              <ClipboardPaste className="w-3.5 h-3.5 text-blue-700 dark:text-blue-400" />
              {pasteMode === 'clean' ? 'Collage propre' : 'Texte brut'}
            </button>

            <div className="flex items-center gap-0.5 rounded-lg bg-slate-200/80 dark:bg-slate-800 p-0.5 text-xs">
              <button
                type="button"
                onClick={() => setViewMode('edit')}
                className={`rounded-md px-2.5 py-1 font-medium whitespace-nowrap ${
                  viewMode === 'edit'
                    ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-xs'
                    : 'text-slate-600 dark:text-slate-300'
                }`}
              >
                Éditeur
              </button>
              <button
                type="button"
                onClick={() => setViewMode('split')}
                className={`hidden md:inline-flex rounded-md px-2.5 py-1 font-medium whitespace-nowrap ${
                  viewMode === 'split'
                    ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-xs'
                    : 'text-slate-600 dark:text-slate-300'
                }`}
              >
                Côte à côte
              </button>
              <button
                type="button"
                onClick={() => setViewMode('preview')}
                className={`inline-flex items-center gap-1 rounded-md px-2.5 py-1 font-medium whitespace-nowrap ${
                  viewMode === 'preview'
                    ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-xs'
                    : 'text-slate-600 dark:text-slate-300'
                }`}
              >
                <Eye className="w-3.5 h-3.5" />
                Aperçu
              </button>
            </div>

            <button
              type="button"
              title={isFullscreen ? 'Quitter plein écran (Échap)' : 'Mode plein écran'}
              onClick={() => setIsFullscreen((v) => !v)}
              className="rounded-md border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 p-1.5 text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800"
            >
              {isFullscreen ? <Minimize2 className="w-4 h-4" /> : <Maximize2 className="w-4 h-4" />}
            </button>
          </div>
        </div>

        {/* Ligne 2 : Alignement, Listes, Interligne, Tableau, Médias & Blocs pédagogiques */}
        <div className="flex flex-wrap items-center gap-1 pt-1 border-t border-slate-200/80 dark:border-slate-800/80">
          <button
            type="button"
            title="Aligner à gauche"
            aria-pressed={formatState.align === 'left'}
            onClick={() => execCommand('justifyLeft')}
            className={btnCls(formatState.align === 'left')}
          >
            <AlignLeft className="w-4 h-4" />
          </button>
          <button
            type="button"
            title="Centrer"
            aria-pressed={formatState.align === 'center'}
            onClick={() => execCommand('justifyCenter')}
            className={btnCls(formatState.align === 'center')}
          >
            <AlignCenter className="w-4 h-4" />
          </button>
          <button
            type="button"
            title="Aligner à droite"
            aria-pressed={formatState.align === 'right'}
            onClick={() => execCommand('justifyRight')}
            className={btnCls(formatState.align === 'right')}
          >
            <AlignRight className="w-4 h-4" />
          </button>
          <button
            type="button"
            title="Justifier"
            aria-pressed={formatState.align === 'justify'}
            onClick={() => execCommand('justifyFull')}
            className={btnCls(formatState.align === 'justify')}
          >
            <AlignJustify className="w-4 h-4" />
          </button>

          <span className="mx-1 h-4 w-px bg-slate-300 dark:bg-slate-700" aria-hidden="true" />

          <button
            type="button"
            title="Liste à puces"
            aria-pressed={formatState.unorderedList}
            onClick={() => execCommand('insertUnorderedList')}
            className={btnCls(formatState.unorderedList)}
          >
            <List className="w-4 h-4" />
          </button>
          <button
            type="button"
            title="Liste numérotée"
            aria-pressed={formatState.orderedList}
            onClick={() => execCommand('insertOrderedList')}
            className={btnCls(formatState.orderedList)}
          >
            <ListOrdered className="w-4 h-4" />
          </button>
          <button
            type="button"
            title="Diminuer le retrait"
            onClick={() => execCommand('outdent')}
            className={btnCls(false)}
          >
            <Outdent className="w-4 h-4" />
          </button>
          <button
            type="button"
            title="Augmenter le retrait (Tab)"
            onClick={() => execCommand('indent')}
            className={btnCls(false)}
          >
            <Indent className="w-4 h-4" />
          </button>

          <select
            aria-label="Interligne"
            value={formatState.lineHeight}
            onChange={(e) => applyLineHeight(e.target.value)}
            className="rounded-md border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-2 py-1 text-[11px] text-slate-800 dark:text-slate-100"
          >
            {LINE_HEIGHT_OPTIONS.map((lh) => (
              <option key={lh.value} value={lh.value}>
                Interligne {lh.label}
              </option>
            ))}
          </select>

          <button
            type="button"
            title="Espacement avant/après paragraphe"
            onClick={toggleParagraphSpacing}
            className="rounded-md border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-2 py-1 text-[11px] font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 whitespace-nowrap"
          >
            Espacement ¶
          </button>

          <span className="mx-1 h-4 w-px bg-slate-300 dark:bg-slate-700" aria-hidden="true" />

          {/* Tableau Word interactif */}
          <div className="relative">
            <button
              type="button"
              title="Insérer un tableau"
              onClick={() => {
                setTablePopoverOpen((v) => !v);
                setColorPopover(null);
              }}
              className={btnCls(tablePopoverOpen || formatState.inTable)}
            >
              <TableIcon className="w-4 h-4" />
            </button>
            {tablePopoverOpen && (
              <div className="absolute left-0 top-9 z-30 w-52 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 p-3 shadow-lg space-y-2">
                <p className="text-[11px] font-semibold text-slate-700 dark:text-slate-200">
                  Tableau {tableHover.rows} × {tableHover.cols}
                </p>
                <div className="grid grid-cols-5 gap-1">
                  {Array.from({ length: 25 }, (_, idx) => {
                    const r = Math.floor(idx / 5) + 1;
                    const c = (idx % 5) + 1;
                    const active = r <= tableHover.rows && c <= tableHover.cols;
                    return (
                      <button
                        key={idx}
                        type="button"
                        onMouseEnter={() => setTableHover({ rows: r, cols: c })}
                        onClick={() => handleInsertTable(r, c)}
                        className={`h-5 w-full rounded border transition-colors ${
                          active
                            ? 'border-blue-600 bg-blue-100 dark:bg-blue-900/60'
                            : 'border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800'
                        }`}
                        aria-label={`Insérer tableau ${r} lignes sur ${c} colonnes`}
                      />
                    );
                  })}
                </div>
              </div>
            )}
          </div>

          {formatState.inTable && (
            <div className="inline-flex items-center gap-1 rounded-md border border-blue-200 dark:border-blue-800 bg-blue-50 dark:bg-blue-950/40 px-1.5 py-0.5 text-[11px]">
              <button
                type="button"
                onClick={() => modifyActiveTable('add_row')}
                className="px-1.5 py-0.5 font-medium text-blue-800 dark:text-blue-200 hover:underline whitespace-nowrap"
              >
                + Ligne
              </button>
              <button
                type="button"
                onClick={() => modifyActiveTable('add_col')}
                className="px-1.5 py-0.5 font-medium text-blue-800 dark:text-blue-200 hover:underline whitespace-nowrap"
              >
                + Col.
              </button>
              <button
                type="button"
                onClick={() => modifyActiveTable('del_row')}
                className="px-1.5 py-0.5 font-medium text-rose-700 dark:text-rose-300 hover:underline whitespace-nowrap"
              >
                - Ligne
              </button>
              <button
                type="button"
                onClick={() => modifyActiveTable('del_col')}
                className="px-1.5 py-0.5 font-medium text-rose-700 dark:text-rose-300 hover:underline whitespace-nowrap"
              >
                - Col.
              </button>
            </div>
          )}

          <button
            type="button"
            title="Citation"
            onClick={() => execCommand('formatBlock', 'blockquote')}
            className={btnCls(formatState.blockTag === 'blockquote')}
          >
            <Quote className="w-4 h-4" />
          </button>
          <button
            type="button"
            title="Ligne de séparation"
            onClick={() => insertHtmlSnippet('<hr /><p><br /></p>')}
            className={btnCls(false)}
          >
            <Minus className="w-4 h-4" />
          </button>
          <button
            type="button"
            title="Bloc code / formule"
            onClick={() => insertHtmlSnippet('<pre><code>Formule ou commande technique ici</code></pre><p><br /></p>')}
            className={btnCls(false)}
          >
            <Code2 className="w-4 h-4" />
          </button>

          <button
            type="button"
            title="Insérer un lien"
            onClick={() => {
              setLinkPromptOpen((v) => !v);
              setImagePromptOpen(false);
            }}
            className={btnCls(linkPromptOpen)}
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
            className={btnCls(imagePromptOpen)}
          >
            <ImageIcon className="w-4 h-4" />
          </button>

          <span className="mx-1 h-4 w-px bg-slate-300 dark:bg-slate-700" aria-hidden="true" />

          {/* Encadrés pédagogiques CPA */}
          <button
            type="button"
            title="Encadré Astuce"
            onClick={() =>
              insertHtmlSnippet(
                '<div data-callout="tip"><p><strong>Astuce pratique :</strong> Expliquez ici un conseil métier important.</p></div><p><br /></p>'
              )
            }
            className="inline-flex items-center gap-1 rounded-md px-2 py-1 text-xs font-medium text-blue-700 dark:text-blue-300 hover:bg-blue-50 dark:hover:bg-blue-950/50 whitespace-nowrap"
          >
            <Lightbulb className="w-3.5 h-3.5" />
            Astuce
          </button>
          <button
            type="button"
            title="Encadré Attention"
            onClick={() =>
              insertHtmlSnippet(
                '<div data-callout="warning"><p><strong>Attention :</strong> Point de vigilance à retenir.</p></div><p><br /></p>'
              )
            }
            className="inline-flex items-center gap-1 rounded-md px-2 py-1 text-xs font-medium text-amber-700 dark:text-amber-300 hover:bg-amber-50 dark:hover:bg-amber-950/50 whitespace-nowrap"
          >
            <AlertTriangle className="w-3.5 h-3.5" />
            Attention
          </button>
          <button
            type="button"
            title="Encadré Exemple"
            onClick={() =>
              insertHtmlSnippet(
                '<div data-callout="example"><p><strong>Exemple concret :</strong> Cas réel illustrant la notion.</p></div><p><br /></p>'
              )
            }
            className="inline-flex items-center gap-1 rounded-md px-2 py-1 text-xs font-medium text-emerald-700 dark:text-emerald-300 hover:bg-emerald-50 dark:hover:bg-emerald-950/50 whitespace-nowrap"
          >
            <Sparkles className="w-3.5 h-3.5" />
            Exemple
          </button>
          <button
            type="button"
            title="Encadré Synthèse"
            onClick={() =>
              insertHtmlSnippet(
                '<div data-callout="summary"><p><strong>À retenir :</strong></p><ul><li>Point clé 1</li><li>Point clé 2</li></ul></div><p><br /></p>'
              )
            }
            className="inline-flex items-center gap-1 rounded-md px-2 py-1 text-xs font-medium text-slate-700 dark:text-slate-300 hover:bg-slate-200 dark:hover:bg-slate-800 whitespace-nowrap"
          >
            <BookMarked className="w-3.5 h-3.5" />
            Synthèse
          </button>
          <button
            type="button"
            title="Question de compréhension"
            onClick={() =>
              insertHtmlSnippet(
                '<div data-callout="question"><p><strong>Question de réflexion :</strong> Comment appliqueriez-vous cette méthode dans un contexte réel ?</p></div><p><br /></p>'
              )
            }
            className="inline-flex items-center gap-1 rounded-md px-2 py-1 text-xs font-medium text-indigo-700 dark:text-indigo-300 hover:bg-indigo-50 dark:hover:bg-indigo-950/50 whitespace-nowrap"
          >
            <HelpCircle className="w-3.5 h-3.5" />
            Question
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

      {/* Espace feuille Word / Aperçu */}
      <div
        className={`${isFullscreen ? 'flex-1 overflow-y-auto' : ''} ${
          viewMode === 'split'
            ? 'grid md:grid-cols-2 divide-y md:divide-y-0 md:divide-x divide-slate-200 dark:divide-slate-800'
            : ''
        }`}
      >
        {viewMode !== 'preview' && (
          <div className="bg-slate-100/80 dark:bg-slate-950 p-3 sm:p-6 overflow-y-auto">
            <div
              ref={editorRef}
              contentEditable
              suppressContentEditableWarning
              onFocus={() => {
                configureBrowserParagraphs();
                refreshFormatState();
              }}
              onKeyDown={handleKeyDown}
              onKeyUp={refreshFormatState}
              onMouseUp={refreshFormatState}
              onPaste={handlePaste}
              onInput={syncFromDom}
              onBlur={syncFromDom}
              aria-label="Éditeur pédagogique structuré"
              className={`cpa-prose cpa-prose-paper mx-auto w-full max-w-[820px] rounded-lg border border-slate-200 bg-white px-6 py-7 sm:px-12 sm:py-10 shadow-sm ${
                isFullscreen ? 'min-h-[75vh]' : `${minHeightClass} max-h-[620px] overflow-y-auto`
              } outline-none focus:ring-2 focus:ring-blue-500/20`}
            />
          </div>
        )}

        {(viewMode === 'split' || viewMode === 'preview') && (
          <div className="bg-slate-50/70 dark:bg-slate-950/50 p-4 sm:p-6 overflow-y-auto">
            <p className="mb-3 text-xs font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">
              Aperçu réel étudiant (HTML nettoyé)
            </p>
            <div
              className={`cpa-prose mx-auto max-w-[820px] rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 px-6 py-7 sm:px-10 sm:py-9 ${
                isFullscreen ? 'min-h-[75vh]' : `${minHeightClass} max-h-[620px] overflow-y-auto`
              }`}
              dangerouslySetInnerHTML={{
                __html: sanitizedPreview || '<p>Le contenu rédigé apparaîtra ici…</p>',
              }}
            />
          </div>
        )}
      </div>

      {/* Barre d'état inférieure façon traitement de texte */}
      <div className="flex flex-wrap items-center justify-between gap-2 border-t border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950/70 px-3 py-1.5 text-xs text-slate-500 dark:text-slate-400 tabular-nums">
        <div className="flex flex-wrap items-center gap-2">
          <span className="font-medium text-slate-700 dark:text-slate-300">
            Style : {BLOCK_LABELS[formatState.blockTag]}
          </span>
          <span aria-hidden="true">·</span>
          <span>Raccourcis : Ctrl+B, Ctrl+I, Ctrl+U{onForceSave ? ', Ctrl+S' : ''}</span>
        </div>
        <span>
          {stats.words} mot(s) · {stats.minutes} min de lecture
        </span>
      </div>
    </div>
  );
};
