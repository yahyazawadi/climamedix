import { createElement } from 'preact';
import { CustomVideoPlayer } from '../../learning-hub/components/player/CustomVideoPlayer';
import { CustomAudioPlayer } from './CustomAudioPlayer';

const ALLOWED_TAGS = new Set([
  'p', 'br', 'hr', 'div', 'span',
  'h1', 'h2', 'h3', 'h4', 'h5', 'h6',
  'strong', 'b', 'em', 'i', 'u', 's', 'mark', 'small', 'sub', 'sup', 'code', 'pre', 'blockquote',
  'ul', 'ol', 'li',
  'table', 'thead', 'tbody', 'tfoot', 'tr', 'th', 'td',
  'a', 'img', 'figure', 'figcaption',
]);

const URL_ATTRS = new Set(['href', 'src', 'xlink:href', 'srcset', 'poster', 'action', 'formaction']);

const ALLOWED_STYLE_PROPS = new Set([
  'color', 'backgroundColor', 'textAlign', 'fontSize', 'fontWeight', 'fontStyle',
  'textDecoration', 'lineHeight', 'letterSpacing',
  'margin', 'marginTop', 'marginBottom', 'marginLeft', 'marginRight',
  'padding', 'paddingTop', 'paddingBottom', 'paddingLeft', 'paddingRight',
  'width', 'maxWidth', 'height', 'borderRadius', 'border',
  'display', 'listStyleType',
]);

function isSafeUrl(rawUrl) {
  const s = String(rawUrl ?? '').trim();
  if (!s) return false;
  if (s.startsWith('/') && !s.startsWith('//')) return true;
  if (s.startsWith('#')) return true;
  try {
    const parsed = new URL(s);
    return parsed.protocol === 'https:' || parsed.protocol === 'http:' || parsed.protocol === 'mailto:';
  } catch {
    return false;
  }
}

export function RichTextRenderer({ html, lang = 'ar', userId, lessonId, courseId, onVideoCompleted }) {
  if (!html) return null;

  const parser = new DOMParser();
  const doc = parser.parseFromString(html, 'text/html');

  const renderNode = (node, index) => {
    if (node.nodeType === Node.TEXT_NODE) {
      return node.textContent;
    }

    if (node.nodeType === Node.ELEMENT_NODE) {
      const tagName = node.tagName.toLowerCase();

      // Intercept Media Tags
      if (tagName === 'video') {
        const src = node.getAttribute('src');
        if (!src || !isSafeUrl(src)) return null;
        const trackNodes = Array.from(node.querySelectorAll('track'));
        const embeddedTracks = trackNodes.map((tr, idx) => ({
          id: tr.getAttribute('srclang') || tr.getAttribute('id') || `track-${idx}`,
          label: tr.getAttribute('label') || tr.getAttribute('srclang') || 'Subtitle',
          srclang: tr.getAttribute('srclang') || 'ar',
          src: isSafeUrl(tr.getAttribute('src')) ? tr.getAttribute('src') : '',
        }));
        return (
          <div key={index} style={{ margin: '20px 0' }}>
            <CustomVideoPlayer
              videoUrl={src}
              lang={lang}
              userId={userId}
              lessonId={lessonId}
              courseId={courseId}
              tracks={embeddedTracks}
              onVideoCompleted={onVideoCompleted}
            />
          </div>
        );
      }

      if (tagName === 'audio') {
        const src = node.getAttribute('src');
        if (!src || !isSafeUrl(src)) return null;
        let title = 'Audio Track';
        const parts = src.split('/');
        title = parts[parts.length - 1] || 'Audio Track';
        try { title = decodeURIComponent(title).replace(/\.[^/.]+$/, ''); } catch {}
        return <div key={index} style={{ margin: '20px 0' }}><CustomAudioPlayer src={src} title={title} userId={userId} lessonId={lessonId} /></div>;
      }

      if (!ALLOWED_TAGS.has(tagName)) return null;

      const props = { key: index };

      for (const attr of node.attributes) {
        let name = attr.name.toLowerCase();
        if (name.startsWith('on')) continue;
        if (name === 'srcdoc' || name === 'formaction' || name === 'key' || name === 'ref') continue;
        if (URL_ATTRS.has(name) && !isSafeUrl(attr.value)) continue;
        if (name === 'class') name = 'className';
        if (name === 'for') name = 'htmlFor';

        if (name === 'style') {
          const styleObj = {};
          attr.value.split(';').forEach((style) => {
            if (!style.trim()) return;
            const splitIndex = style.indexOf(':');
            if (splitIndex > -1) {
              const key = style.substring(0, splitIndex).trim();
              const value = style.substring(splitIndex + 1).trim();
              const camelKey = key.replace(/-([a-z])/g, (g) => g[1].toUpperCase());
              if (ALLOWED_STYLE_PROPS.has(camelKey) && !/url\s*\(|expression\s*\(/i.test(value)) {
                styleObj[camelKey] = value;
              }
            }
          });
          if (Object.keys(styleObj).length > 0) {
            props.style = styleObj;
          }
          continue;
        }
        props[name] = attr.value;
      }

      if (tagName === 'a' && String(props.target || '').toLowerCase() === '_blank') {
        const relTokens = new Set(String(props.rel || '').toLowerCase().split(/\s+/).filter(Boolean));
        relTokens.add('noopener');
        relTokens.add('noreferrer');
        props.rel = Array.from(relTokens).join(' ');
      }

      const children = Array.from(node.childNodes).map((child, i) => renderNode(child, `${index}-${i}`));
      return createElement(tagName, props, children.length > 0 ? children : null);
    }

    return null;
  };

  return (
    <div className={`rich-text-renderer ${lang === 'ar' ? 'rtl' : 'ltr'}`}>
      {Array.from(doc.body.childNodes).map((child, i) => renderNode(child, i))}
    </div>
  );
}
