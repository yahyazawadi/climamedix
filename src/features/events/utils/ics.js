// Build and download an iCalendar (.ics) file for one event (RFC 5545).
// Times are written as "floating" local times because event times are stored
// as free text without a timezone; calendar apps show them as entered.

const pad = (n) => String(n).padStart(2, '0');

/** Escape text per RFC 5545 §3.3.11. */
export function icsEscape(value) {
  return String(value ?? '')
    .replace(/\\/g, '\\\\')
    .replace(/\r?\n/g, '\\n')
    .replace(/,/g, '\\,')
    .replace(/;/g, '\\;');
}

/** Fold lines longer than 75 octets (RFC 5545 §3.1). */
export function foldLine(line) {
  const bytes = new TextEncoder().encode(line);
  if (bytes.length <= 75) return line;
  const out = [];
  let current = '';
  let currentBytes = 0;
  for (const ch of line) {
    const size = new TextEncoder().encode(ch).length;
    const limit = out.length === 0 ? 75 : 74; // continuation lines start with a space
    if (currentBytes + size > limit) {
      out.push(current);
      current = '';
      currentBytes = 0;
    }
    current += ch;
    currentBytes += size;
  }
  out.push(current);
  return out.join('\r\n ');
}

/** Parse "18:30", "6:30 PM", "18:30 - 20:00" etc. Returns {h, m} of the first time or null. */
export function parseStartTime(text) {
  if (!text) return null;
  const match = String(text).match(/(\d{1,2})[:.](\d{2})\s*(am|pm|ص|م)?/i);
  if (!match) return null;
  let h = Number(match[1]);
  const m = Number(match[2]);
  const suffix = (match[3] || '').toLowerCase();
  if ((suffix === 'pm' || suffix === 'م') && h < 12) h += 12;
  if ((suffix === 'am' || suffix === 'ص') && h === 12) h = 0;
  if (h > 23 || m > 59) return null;
  return { h, m };
}

/**
 * @param {{id?: string, title: string, date: string (YYYY-MM-DD), time?: string, desc?: string, link?: string}} event
 * @param {Date} [now]
 */
export function buildIcs(event, now = new Date()) {
  const [y, mo, d] = String(event.date || '').slice(0, 10).split('-').map(Number);
  if (!y || !mo || !d || mo < 1 || mo > 12 || d < 1 || d > 31) {
    throw new Error('Event has no valid date');
  }
  const check = new Date(y, mo - 1, d);
  if (check.getFullYear() !== y || check.getMonth() !== mo - 1 || check.getDate() !== d) {
    throw new Error('Event has no valid date');
  }

  const stamp = `${now.getUTCFullYear()}${pad(now.getUTCMonth() + 1)}${pad(now.getUTCDate())}T${pad(now.getUTCHours())}${pad(now.getUTCMinutes())}${pad(now.getUTCSeconds())}Z`;
  const start = parseStartTime(event.time);
  let dtStart;
  let dtEnd;
  if (start) {
    const begin = new Date(y, mo - 1, d, start.h, start.m);
    const end = new Date(begin.getTime() + 60 * 60 * 1000); // default 1 hour
    const fmt = (t) => `${t.getFullYear()}${pad(t.getMonth() + 1)}${pad(t.getDate())}T${pad(t.getHours())}${pad(t.getMinutes())}00`;
    dtStart = `DTSTART:${fmt(begin)}`;
    dtEnd = `DTEND:${fmt(end)}`;
  } else {
    const next = new Date(y, mo - 1, d + 1);
    dtStart = `DTSTART;VALUE=DATE:${y}${pad(mo)}${pad(d)}`;
    dtEnd = `DTEND;VALUE=DATE:${next.getFullYear()}${pad(next.getMonth() + 1)}${pad(next.getDate())}`;
  }

  const safeLink = typeof event.link === 'string' && /^https?:\/\//i.test(event.link.trim())
    ? event.link.replace(/[\r\n]+/g, '').trim()
    : '';
  const description = [event.desc, safeLink].filter(Boolean).join('\n\n');
  const lines = [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    'PRODID:-//ClimaMedix//Events//EN',
    'CALSCALE:GREGORIAN',
    'METHOD:PUBLISH',
    'BEGIN:VEVENT',
    `UID:${icsEscape(event.id || `${y}${mo}${d}-${Math.random().toString(36).slice(2)}`)}@climamedix.org`,
    `DTSTAMP:${stamp}`,
    dtStart,
    dtEnd,
    `SUMMARY:${icsEscape(event.title)}`,
    description ? `DESCRIPTION:${icsEscape(description)}` : null,
    safeLink ? `URL:${safeLink}` : null,
    'END:VEVENT',
    'END:VCALENDAR',
  ].filter(Boolean);
  return lines.map(foldLine).join('\r\n') + '\r\n';
}

export function safeFileName(title) {
  const base = String(title || 'event')
    .replace(/[^\p{L}\p{N}\s_-]/gu, '')
    .trim()
    .replace(/\s+/g, '-')
    .slice(0, 60);
  return `${base || 'event'}.ics`;
}

/** Trigger a browser download of the .ics file. */
export function downloadIcs(event) {
  const blob = new Blob([buildIcs(event)], { type: 'text/calendar;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = safeFileName(event.title);
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
