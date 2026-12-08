import { describe, it, expect, vi, afterEach } from 'vitest';
import { render, screen, fireEvent, cleanup } from '@testing-library/preact';
import { buildIcs, foldLine, icsEscape, parseStartTime, safeFileName } from '../features/events/utils/ics';
import { EventCard } from '../features/events/components/EventCard';

const NOW = new Date(Date.UTC(2026, 11, 8, 10, 0, 0));

describe('.ics export', () => {
  it('builds a timed event with a 1h default duration', () => {
    const ics = buildIcs({ id: 'e1', title: 'Heat & Health Webinar', date: '2026-12-20', time: '18:30', desc: 'Line one\nLine two', link: 'https://meet.example/x' }, NOW);
    expect(ics).toContain('BEGIN:VCALENDAR\r\n');
    expect(ics).toContain('DTSTART:20261220T183000');
    expect(ics).toContain('DTEND:20261220T193000');
    expect(ics).toContain('SUMMARY:Heat & Health Webinar');
    expect(ics).toContain('DESCRIPTION:Line one\\nLine two\\n\\nhttps://meet.example/x');
    expect(ics).toContain('URL:https://meet.example/x');
    expect(ics).toContain('UID:e1@climamedix.org');
    expect(ics).toContain('DTSTAMP:20261208T100000Z');
    expect(ics.endsWith('END:VCALENDAR\r\n')).toBe(true);
  });

  it('falls back to an all-day event without a parseable time', () => {
    const ics = buildIcs({ title: 'Campaign', date: '2026-12-31', time: 'TBA' }, NOW);
    expect(ics).toContain('DTSTART;VALUE=DATE:20261231');
    expect(ics).toContain('DTEND;VALUE=DATE:20270101');
  });

  it('parses 12h and Arabic suffixes', () => {
    expect(parseStartTime('6:30 PM')).toEqual({ h: 18, m: 30 });
    expect(parseStartTime('12:00 am')).toEqual({ h: 0, m: 0 });
    expect(parseStartTime('7:15 م')).toEqual({ h: 19, m: 15 });
    expect(parseStartTime('10:00 - 12:00')).toEqual({ h: 10, m: 0 });
    expect(parseStartTime('25:00')).toBeNull();
  });

  it('escapes special characters', () => {
    expect(icsEscape('a,b;c\\d')).toBe('a\\,b\\;c\\\\d');
  });

  it('folds long lines (including Arabic multi-byte text) at 75 octets', () => {
    const folded = foldLine(`SUMMARY:${'ورشة عمل '.repeat(20)}`);
    for (const line of folded.split('\r\n')) {
      expect(new TextEncoder().encode(line).length).toBeLessThanOrEqual(75);
    }
    expect(folded.split('\r\n').slice(1).every((l) => l.startsWith(' '))).toBe(true);
  });

  it('ignores non-http links for URL', () => {
    const ics = buildIcs({ title: 'X', date: '2026-12-20', link: 'javascript:alert(1)' }, NOW);
    expect(ics).not.toContain('URL:');
  });

  it('rejects events without a date', () => {
    expect(() => buildIcs({ title: 'X', date: '' })).toThrow();
  });

  it('makes safe file names', () => {
    expect(safeFileName('Heat/Health: "Webinar"')).toBe('HeatHealth-Webinar.ics');
    expect(safeFileName('ندوة المناخ')).toBe('ندوة-المناخ.ics');
    expect(safeFileName('')).toBe('event.ics');
  });
});

describe('EventCard Add to Calendar button', () => {
  afterEach(() => cleanup());

  it('downloads an .ics file', () => {
    URL.createObjectURL = vi.fn(() => 'blob:x');
    URL.revokeObjectURL = vi.fn();
    const clicks = [];
    const orig = HTMLAnchorElement.prototype.click;
    HTMLAnchorElement.prototype.click = function () { clicks.push(this.download); };
    render(<EventCard id="e1" title="Webinar" date="2026-12-20" time="18:00" type="Webinar" desc="d" isArabic={false} onRegister={vi.fn()} />);
    fireEvent.click(screen.getByRole('button', { name: 'Add to Calendar' }));
    HTMLAnchorElement.prototype.click = orig;
    expect(URL.createObjectURL).toHaveBeenCalled();
    expect(clicks).toEqual(['Webinar.ics']);
  });

  it('is labelled in Arabic', () => {
    render(<EventCard title="ندوة" date="2026-12-20" type="ندوة" desc="" onRegister={vi.fn()} />);
    expect(screen.getByRole('button', { name: 'أضف إلى التقويم' })).toBeInTheDocument();
  });
});
