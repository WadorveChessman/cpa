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
  'sub',
  'sup',
  'blockquote',
  'code',
  'pre',
  'table',
  'colgroup',
  'col',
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

const VOID_TAGS = new Set(['br', 'hr', 'img', 'col']);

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
  'xml',
]);

const STYLE_ALLOWED_TAGS = new Set([
  'p',
  'h1',
  'h2',
  'h3',
  'h4',
  'span',
  'div',
  'li',
  'ul',
  'ol',
  'td',
  'th',
  'table',
  'col',
  'blockquote',
  'strong',
  'b',
  'em',
  'i',
  'u',
  's',
  'del',
]);

const ALLOWED_GLOBAL_ATTRS = new Set(['class', 'title']);
const ALLOWED_TAG_ATTRS: Record<string, Set<string>> = {
  a: new Set(['href', 'target', 'rel']),
  img: new Set(['src', 'alt', 'width', 'height']),
  td: new Set(['colspan', 'rowspan', 'style']),
  th: new Set(['colspan', 'rowspan', 'style']),
  col: new Set(['span', 'style']),
  div: new Set(['data-callout', 'style']),
  p: new Set(['style']),
  h1: new Set(['style']),
  h2: new Set(['style']),
  h3: new Set(['style']),
  h4: new Set(['style']),
  span: new Set(['style']),
  li: new Set(['style']),
  ul: new Set(['style']),
  ol: new Set(['style']),
  table: new Set(['style']),
  blockquote: new Set(['style']),
  strong: new Set(['style']),
  b: new Set(['style']),
  em: new Set(['style']),
  i: new Set(['style']),
  u: new Set(['style']),
  s: new Set(['style']),
  del: new Set(['style']),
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

const SAFE_COLOR_RE =
  /^(#[0-9a-f]{3,8}|rgb\(\s*\d{1,3}\s*,\s*\d{1,3}\s*,\s*\d{1,3}\s*\)|rgba\(\s*\d{1,3}\s*,\s*\d{1,3}\s*,\s*\d{1,3}\s*,\s*(0|1|0?\.\d+)\s*\)|transparent|inherit|black|white|red|blue|green|navy|slate|gray|orange|amber|emerald|rose|purple|indigo|teal)$/i;
const SAFE_LENGTH_RE = /^(0|(\d{1,3}(\.\d{1,2})?)(px|rem|em|pt|%))$/i;
const SAFE_FONT_FAMILY_RE = /^[a-zA-Z0-9\s,'"-]{1,120}$/;

/**
 * Filtre strictement les déclarations CSS inline autorisées (Word / mise en page pédagogique)
 * tout en bloquant toute tentative d'injection (url, expression, javascript, import, position, etc.).
 */
export function sanitizeCssStyle(rawStyle: string | null | undefined): string {
  if (!rawStyle || typeof rawStyle !== 'string') return '';
  const lowerAll = rawStyle.toLowerCase();
  if (
    lowerAll.includes('url(') ||
    lowerAll.includes('expression(') ||
    lowerAll.includes('javascript:') ||
    lowerAll.includes('vbscript:') ||
    lowerAll.includes('@import') ||
    lowerAll.includes('behavior:') ||
    lowerAll.includes('-moz-binding')
  ) {
    return '';
  }

  const kept: string[] = [];
  const declarations = rawStyle.split(';');
  for (const decl of declarations) {
    const colonIdx = decl.indexOf(':');
    if (colonIdx <= 0) continue;
    const prop = decl.slice(0, colonIdx).trim().toLowerCase();
    const rawVal = decl.slice(colonIdx + 1).trim();
    if (!prop || !rawVal || prop.startsWith('mso-')) continue;

    if (prop === 'color' || prop === 'background-color' || prop === 'border-color') {
      if (SAFE_COLOR_RE.test(rawVal)) {
        kept.push(`${prop}: ${rawVal}`);
      }
      continue;
    }

    if (prop === 'font-family') {
      const cleanFont = rawVal.replace(/["']/g, (m) => (m === '"' ? "'" : m)).trim();
      if (SAFE_FONT_FAMILY_RE.test(cleanFont)) {
        kept.push(`font-family: ${cleanFont}`);
      }
      continue;
    }

    if (prop === 'font-size') {
      if (SAFE_LENGTH_RE.test(rawVal)) {
        kept.push(`font-size: ${rawVal}`);
      }
      continue;
    }

    if (prop === 'font-style') {
      if (/^(normal|italic)$/i.test(rawVal)) {
        kept.push(`font-style: ${rawVal.toLowerCase()}`);
      }
      continue;
    }

    if (prop === 'text-decoration' || prop === 'text-decoration-line') {
      if (/^(none|underline|line-through)$/i.test(rawVal)) {
        kept.push(`text-decoration: ${rawVal.toLowerCase()}`);
      }
      continue;
    }

    if (prop === 'text-align') {
      if (/^(left|center|right|justify|start|end)$/i.test(rawVal)) {
        const normalized = rawVal.toLowerCase() === 'start' ? 'left' : rawVal.toLowerCase() === 'end' ? 'right' : rawVal.toLowerCase();
        kept.push(`text-align: ${normalized}`);
      }
      continue;
    }

    if (prop === 'line-height') {
      if (/^(\d(\.\d{1,2})?|\d{1,3}(\.\d{1,2})?(px|em|rem|%))$/i.test(rawVal)) {
        kept.push(`line-height: ${rawVal}`);
      }
      continue;
    }

    if (
      prop === 'margin-top' ||
      prop === 'margin-bottom' ||
      prop === 'margin-left' ||
      prop === 'padding-left' ||
      prop === 'width'
    ) {
      if (SAFE_LENGTH_RE.test(rawVal)) {
        kept.push(`${prop}: ${rawVal}`);
      }
    }
  }

  return kept.join('; ');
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

    if (name.startsWith('on') || name === 'srcdoc') {
      continue;
    }

    if (name === 'style') {
      if (!STYLE_ALLOWED_TAGS.has(tagName)) continue;
      const safeStyle = sanitizeCssStyle(val);
      if (safeStyle) {
        attrs.push(`style="${safeStyle.replace(/"/g, '&quot;')}"`);
      }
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
        .filter((cls) => /^[a-zA-Z0-9_-]+$/.test(cls) && !/^Mso/i.test(cls))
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

  // 1. Supprimer les commentaires HTML (y compris conditionnels Word) et les blocs dangereux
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
 * Nettoie un collage provenant de Word, Google Docs, PDF ou du Web :
 * - Supprime les enveloppes `<b id="docs-internal-guid-..." style="font-weight:normal">` qui rendent tout le texte gras
 * - Nettoie les balises Office (<o:p>, classes MsoNormal, styles mso-*)
 * - Supporte le mode "texte brut" ('plain') ou "mise en forme propre" ('clean')
 */
export function cleanPastedHtml(rawInput: string | null | undefined, mode: 'clean' | 'plain' = 'clean'): string {
  if (!rawInput || typeof rawInput !== 'string') return '';

  if (mode === 'plain') {
    const textOnly = rawInput
      .replace(/<!--[\s\S]*?-->/g, '')
      .replace(/<style\b[^>]*>[\s\S]*?<\/style>/gi, '')
      .replace(/<script\b[^>]*>[\s\S]*?<\/script>/gi, '')
      .replace(/<br\s*\/?>/gi, '\n')
      .replace(/<\/(p|div|h1|h2|h3|h4|li|tr|blockquote)>/gi, '\n')
      .replace(/<[^>]+>/g, '')
      .replace(/&nbsp;/gi, ' ')
      .replace(/&amp;/gi, '&')
      .replace(/&lt;/gi, '<')
      .replace(/&gt;/gi, '>')
      .replace(/&quot;/gi, '"')
      .replace(/\r\n/g, '\n')
      .replace(/\n{3,}/g, '\n\n')
      .trim();
    return plainTextToHtml(textOnly);
  }

  let working = rawInput
    .replace(/<!--\[if[\s\S]*?<!\[endif\]-->/gi, '')
    .replace(/<!--[\s\S]*?-->/g, '')
    .replace(/<\/?o:[a-z0-9-]+[^>]*>/gi, '')
    .replace(/<\/?w:[a-z0-9-]+[^>]*>/gi, '')
    .replace(/<\/?v:[a-z0-9-]+[^>]*>/gi, '');

  // Déballer les conteneurs <b> / <strong> factices injectés par Google Docs (`font-weight:normal` / `docs-internal-guid`)
  const unwrapFakeBoldTags = (html: string): string => {
    const tokenRe = /<(\/?)(b|strong)\b([^>]*)>/gi;
    const stack: Array<{ unwrap: boolean }> = [];
    let out = '';
    let lastIndex = 0;
    let m: RegExpExecArray | null;

    while ((m = tokenRe.exec(html)) !== null) {
      out += html.slice(lastIndex, m.index);
      lastIndex = tokenRe.lastIndex;
      const isClosing = m[1] === '/';
      const tag = m[2].toLowerCase();
      const attrs = m[3] || '';

      if (!isClosing) {
        const isGoogleWrapper =
          /docs-internal-guid/i.test(attrs) ||
          /font-weight\s*:\s*(normal|400)\b/i.test(attrs);
        stack.push({ unwrap: isGoogleWrapper });
        if (!isGoogleWrapper) {
          out += `<${tag}${attrs}>`;
        }
      } else {
        const top = stack.pop();
        if (!top || !top.unwrap) {
          out += `</${tag}>`;
        }
      }
    }
    out += html.slice(lastIndex);
    return out;
  };

  working = unwrapFakeBoldTags(working);

  // Convertir <font color="..." face="..."> en <span style="...">
  working = working
    .replace(/<font\b([^>]*)>/gi, (_, attrs: string) => {
      const styleParts: string[] = [];
      const colorM = /\bcolor\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s>]+))/i.exec(attrs);
      const faceM = /\bface\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s>]+))/i.exec(attrs);
      const colorVal = colorM?.[1] ?? colorM?.[2] ?? colorM?.[3];
      const faceVal = faceM?.[1] ?? faceM?.[2] ?? faceM?.[3];
      if (colorVal) styleParts.push(`color: ${colorVal}`);
      if (faceVal) styleParts.push(`font-family: ${faceVal}`);
      return styleParts.length > 0 ? `<span style="${styleParts.join('; ')}">` : '<span>';
    })
    .replace(/<\/font>/gi, '</span>');

  // Nettoyer puis supprimer les <span> totalement vides
  working = sanitizeRichHtml(working)
    .replace(/<span>([\s\S]*?)<\/span>/gi, '$1')
    .replace(/<p>\s*<\/p>/gi, '')
    .trim();

  if (!working) return '';
  if (!/<(p|h1|h2|h3|h4|ul|ol|table|blockquote|pre|div)\b/i.test(working)) {
    return `<p>${working}</p>`;
  }
  return working;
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
