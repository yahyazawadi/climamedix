import DOMPurify from 'dompurify';

/**
 * Content Formatter Utility
 * Handles unescaping raw newline strings, converting Markdown syntax (headings,
 * lists, bold, italics) into semantic HTML, and stripping formatting for card previews.
 */

function escapeHtml(text) {
  return String(text ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function sanitizeUrl(rawUrl) {
  const trimmed = String(rawUrl ?? '').trim();
  if (!trimmed) return '#';
  // Reject protocol-relative URLs (//evil.com)
  if ((trimmed.startsWith('/') && !trimmed.startsWith('//')) || trimmed.startsWith('#')) {
    return escapeHtml(trimmed);
  }
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol === 'http:' || parsed.protocol === 'https:' || parsed.protocol === 'mailto:') {
      return escapeHtml(trimmed);
    }
  } catch {
    return '#';
  }
  return '#';
}

function sanitizeHtml(html) {
  const input = String(html ?? '');
  if (typeof window !== 'undefined' && typeof DOMPurify?.sanitize === 'function') {
    return DOMPurify.sanitize(input, {
      ALLOWED_TAGS: [
        'p', 'br', 'hr', 'div', 'span',
        'h1', 'h2', 'h3', 'h4', 'h5', 'h6',
        'strong', 'b', 'em', 'i', 'u', 's', 'mark', 'small', 'sub', 'sup', 'code', 'pre', 'blockquote',
        'ul', 'ol', 'li',
        'table', 'thead', 'tbody', 'tfoot', 'tr', 'th', 'td',
        'a', 'img', 'figure', 'figcaption',
      ],
      ALLOWED_ATTR: ['href', 'src', 'alt', 'title', 'target', 'rel', 'class', 'dir', 'lang', 'colspan', 'rowspan'],
      ALLOW_DATA_ATTR: false,
      FORBID_TAGS: ['script', 'style', 'iframe', 'object', 'embed', 'svg', 'math', 'form', 'input', 'button', 'textarea', 'select', 'meta', 'link', 'base'],
      FORBID_ATTR: ['srcdoc', 'formaction', 'xlink:href', 'style'],
      ALLOWED_URI_REGEXP: /^(?:(?:https?|mailto):|\/(?!\/)|#)/i,
    });
  }
  // Non-DOM fallback: escape everything rather than trusting regex HTML filtering
  return escapeHtml(input);
}

export function formatArticleContent(raw) {
  if (!raw) return '';
  let str = String(raw).replace(/\\n/g, '\n');

  // If already structured with HTML block tags, sanitize before returning
  if (/<(p|h[1-6]|ul|ol|div|blockquote|table|section|article)[\s>]/i.test(str)) {
    return sanitizeHtml(str);
  }

  const lines = str.split('\n');
  const result = [];
  let inUl = false;
  let inOl = false;

  const inlineFormat = (text) => {
    // Convert markdown links with a unique non-colliding marker before escaping
    const tokens = [];
    const marker = `CMXLINK_${Math.random().toString(36).slice(2, 10)}_`;
    const formatEmphasis = (s) => escapeHtml(s).replace(/\*\*(.*?)\*\*/g, '<strong>$1</strong>').replace(/\*(.*?)\*/g, '<em>$1</em>');
    const withPlaceholders = String(text ?? '').replace(/\[(.*?)\]\((.*?)\)/g, (_, label, url) => {
      const idx = tokens.length;
      tokens.push(`<a href="${sanitizeUrl(url)}" target="_blank" rel="noopener noreferrer">${formatEmphasis(label)}</a>`);
      return `${marker}${idx}END`;
    });
    const markerRe = new RegExp(`${marker}(\\d+)END`, 'g');
    return formatEmphasis(withPlaceholders).replace(markerRe, (_, idx) => tokens[Number(idx)] || '');
  };

  for (let i = 0; i < lines.length; i++) {
    const line = lines[i].trim();
    if (!line) {
      if (inUl) { result.push('</ul>'); inUl = false; }
      if (inOl) { result.push('</ol>'); inOl = false; }
      continue;
    }

    if (line.startsWith('#### ')) {
      if (inUl) { result.push('</ul>'); inUl = false; }
      if (inOl) { result.push('</ol>'); inOl = false; }
      result.push('<h4>' + inlineFormat(line.slice(5)) + '</h4>');
    } else if (line.startsWith('### ')) {
      if (inUl) { result.push('</ul>'); inUl = false; }
      if (inOl) { result.push('</ol>'); inOl = false; }
      result.push('<h3>' + inlineFormat(line.slice(4)) + '</h3>');
    } else if (line.startsWith('## ')) {
      if (inUl) { result.push('</ul>'); inUl = false; }
      if (inOl) { result.push('</ol>'); inOl = false; }
      result.push('<h2>' + inlineFormat(line.slice(3)) + '</h2>');
    } else if (line.startsWith('# ')) {
      if (inUl) { result.push('</ul>'); inUl = false; }
      if (inOl) { result.push('</ol>'); inOl = false; }
      result.push('<h1>' + inlineFormat(line.slice(2)) + '</h1>');
    } else if (line.startsWith('* ') || line.startsWith('- ')) {
      if (inOl) { result.push('</ol>'); inOl = false; }
      if (!inUl) { result.push('<ul>'); inUl = true; }
      result.push('<li>' + inlineFormat(line.slice(2)) + '</li>');
    } else if (/^\d+\.\s/.test(line)) {
      if (inUl) { result.push('</ul>'); inUl = false; }
      if (!inOl) { result.push('<ol>'); inOl = true; }
      result.push('<li>' + inlineFormat(line.replace(/^\d+\.\s/, '')) + '</li>');
    } else {
      if (inUl) { result.push('</ul>'); inUl = false; }
      if (inOl) { result.push('</ol>'); inOl = false; }
      result.push('<p>' + inlineFormat(line) + '</p>');
    }
  }

  if (inUl) result.push('</ul>');
  if (inOl) result.push('</ol>');

  return result.join('');
}

export function extractSnippet(raw, maxLength = 120) {
  if (!raw) return '';
  const cleaned = String(raw)
    .replace(/<(script|style)[\s\S]*?<\/\1>/gi, ' ')
    .replace(/\\n/g, ' ')
    .replace(/\n+/g, ' ')
    .replace(/<[^>]+>/g, '')
    .replace(/[#*_`>~]+/g, '')
    .replace(/\s+/g, ' ')
    .trim();
  if (cleaned.length <= maxLength) return cleaned;
  return cleaned.substring(0, maxLength) + '...';
}
