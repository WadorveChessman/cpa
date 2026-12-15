const ALLOWED_TAGS = new Set([
  'h1',
  'h2',
  'h3',
  'h4',
  'p',
  'br',
  'hr',
  'ul',
  'ol',
  'li',
  'strong',
  'b',
  'em',
  'i',
  'u',
  's',
  'del',
  'blockquote',
  'code',
  'pre',
  'table',
  'thead',
  'tbody',
  'tr',
  'th',
  'td',
  'a',
  'img',
  'div',
  'span',
  'figure',
  'figcaption',
]);

const VOID_TAGS = new Set(['br', 'hr', 'img']);

const DANGEROUS_CONTENT_TAGS = new Set([
  'script',
  'style',
  'iframe',
  'object',
  'embed',
  'svg',
  'math',
  'form',
  'input',
  'textarea',
  'select',
  'button',
  'meta',
  'link',
  'base',
]);

const ALLOWED_GLOBAL_ATTRS = new Set(['class', 'title']);
const ALLOWED_TAG_ATTRS: Record<string, Set<string>> = {
  a: new Set(['href', 'target', 'rel']),
  img: new Set(['src', 'alt', 'width', 'height']),
  td: new Set(['colspan', 'rowspan']),
  th: new Set(['colspan', 'rowspan']),
  div: new Set(['data-callout']),
};

function sanitizeHrefOrSrc(rawVal: string, attrName: 'href' | 'src'): string | null {
  const decoded = rawVal
    .replace(/&#(\d+);/g, (_, dec) => String.fromCharCode(Number(dec)))
    .replace(/&#x([0-9a-f]+);/gi, (_, hex) => String.fromCharCode(Number.parseInt(hex, 16)))
    .replace(/[\u0000-\u001f\u007f\s]+/g, '')
    .trim();

  if (!decoded) return null;

  const lower = decoded.toLowerCase();
  if (
    lower.startsWith('javascript:') ||
    lower.startsWith('vbscript:') ||
    lower.startsWith('data:text/html')
  ) {
    return null;
  }

  if (attrName === 'src') {
    if (
      /^https?:\/\//i.test(rawVal.trim()) ||
      rawVal.trim().startsWith('/') ||
      /^data:image\/(png|jpeg|jpg|webp|gif);base64,/i.test(rawVal.trim())
    ) {
      return rawVal.trim();
    }
    return null;
  }

  if (
    /^https?:\/\//i.test(rawVal.trim()) ||
    rawVal.trim().startsWith('/') ||
    rawVal.trim().startsWith('#') ||
    lower.startsWith('mailto:') ||
    lower.startsWith('tel:')
  ) {
    return rawVal.trim();
  }
  return null;
}

function sanitizeAttributeList(tagName: string, rawAttrs: string): string {
  const allowedForTag = ALLOWED_TAG_ATTRS[tagName];
  const attrs: string[] = [];
  const attrRegex = /([a-zA-Z0-9:-]+)(?:\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s"'=<>`]+)))?/g;
  let match: RegExpExecArray | null;
  let hasTargetBlank = false;

  while ((match = attrRegex.exec(rawAttrs)) !== null) {
    const name = match[1].toLowerCase();
    const val = (match[2] ?? match[3] ?? match[4] ?? '').trim();

    if (name.startsWith('on') || name === 'style' || name === 'srcdoc') {
      continue;
    }

    if (!ALLOWED_GLOBAL_ATTRS.has(name) && !(allowedForTag && allowedForTag.has(name))) {
      continue;
    }

    if (name === 'href' || name === 'src') {
      const safeUrl = sanitizeHrefOrSrc(val, name);
      if (!safeUrl) continue;
      const escaped = safeUrl.replace(/"/g, '&quot;');
      attrs.push(`${name}="${escaped}"`);
      continue;
    }

    if (name === 'target') {
      if (val === '_blank') {
        hasTargetBlank = true;
        attrs.push('target="_blank"');
      }
      continue;
    }

    if (name === 'rel') continue;

    if (name === 'class') {
      const safeClasses = val
        .split(/\s+/)
        .filter((cls) => /^[a-zA-Z0-9_-]+$/.test(cls))
        .join(' ');
      if (safeClasses) attrs.push(`class="${safeClasses}"`);
      continue;
    }

    const escaped = val.replace(/"/g, '&quot;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
    attrs.push(`${name}="${escaped}"`);
  }

  if (tagName === 'a' && hasTargetBlank) {
    attrs.push('rel="noopener noreferrer"');
  }

  return attrs.length > 0 ? ` ${attrs.join(' ')}` : '';
}

/**
 * Nettoie strictement un contenu HTML pédagogique avant affichage via dangerouslySetInnerHTML.
 * Fonctionne de façon identique côté navigateur et côté Node (tests unitaires).
 */
export function sanitizeRichHtml(input: string | null | undefined): string {
  if (!input || typeof input !== 'string') return '';

  // 1. Supprimer les commentaires HTML et les blocs dangereux avec leur contenu
  let cleaned = input.replace(/<!--[\s\S]*?-->/g, '');
  for (const dangerous of DANGEROUS_CONTENT_TAGS) {
    const pairRe = new RegExp(`<${dangerous}\\b[^>]*>[\\s\\S]*?<\\/${dangerous}>`, 'gi');
    cleaned = cleaned.replace(pairRe, '');
    const singleRe = new RegExp(`<${dangerous}\\b[^>]*\\/?>`, 'gi');
    cleaned = cleaned.replace(singleRe, '');
  }

  // 2. Filtrer balise par balise selon la liste blanche pédagogique
  return cleaned.replace(/<\/?([a-zA-Z0-9-]+)([^>]*)>/g, (full, rawTag: string, rawAttrs: string) => {
    const tag = rawTag.toLowerCase();
    if (!ALLOWED_TAGS.has(tag)) {
      return '';
    }
    const isClosing = full.startsWith('</');
    if (isClosing) {
      return VOID_TAGS.has(tag) ? '' : `</${tag}>`;
    }
    const safeAttrs = sanitizeAttributeList(tag, rawAttrs);
    if (VOID_TAGS.has(tag)) {
      return `<${tag}${safeAttrs} />`;
    }
    return `<${tag}${safeAttrs}>`;
  });
}

/**
 * Convertit du texte brut multi-lignes en paragraphes HTML propres si nécessaire.
 */
export function plainTextToHtml(text: string): string {
  if (!text.trim()) return '';
  if (/<[a-z][\s\S]*>/i.test(text)) {
    return sanitizeRichHtml(text);
  }
  return text
    .split(/\n{2,}/)
    .map((para) => `<p>${para.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/\n/g, '<br />')}</p>`)
    .join('\n');
}

/**
 * Extrait un texte brut propre d'un contenu HTML pour aperçu / recherche / comptage de mots.
 */
export function stripHtmlToText(html: string | null | undefined): string {
  if (!html) return '';
  return html
    .replace(/<[^>]+>/g, ' ')
    .replace(/&nbsp;/gi, ' ')
    .replace(/&amp;/gi, '&')
    .replace(/&lt;/gi, '<')
    .replace(/&gt;/gi, '>')
    .replace(/&quot;/gi, '"')
    .replace(/\s+/g, ' ')
    .trim();
}

export function estimateReadingMinutes(htmlOrText: string): { words: number; minutes: number } {
  const plain = stripHtmlToText(htmlOrText);
  if (!plain) return { words: 0, minutes: 0 };
  const words = plain.split(/\s+/).filter(Boolean).length;
  return {
    words,
    minutes: Math.max(1, Math.ceil(words / 180)),
  };
}
