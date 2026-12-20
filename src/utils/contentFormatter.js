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
  if (trimmed.startsWith('/') || trimmed.startsWith('#')) return escapeHtml(trimmed);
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
  return String(html ?? '')
    .replace(/<(script|style|iframe|object|embed|svg|math)[\s\S]*?<\/\1>/gi, '')
    .replace(/<(script|style|iframe|object|embed)[^>]*\/?>/gi, '')
    .replace(/\s+on[a-z]+\s*=\s*(?:"[^"]*"|'[^']*'|[^\s>]+)/gi, '')
    .replace(/(href|src)\s*=\s*["']?\s*(?:javascript|vbscript|data)\s*:[^"'\s>]*["']?/gi, '$1="#"');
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
    // Escape raw HTML first, then convert safe markdown tokens
    return escapeHtml(text)
      .replace(/\*\*(.*?)\*\*/g, '<strong>$1</strong>')
      .replace(/\*(.*?)\*/g, '<em>$1</em>')
      .replace(/\[(.*?)\]\((.*?)\)/g, (_, label, url) => `<a href="${sanitizeUrl(url)}" target="_blank" rel="noopener noreferrer">${label}</a>`);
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
