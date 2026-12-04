import { parseZeitenRanges, type Weekday, type ZeitRange } from '../domain/zeiten';

const germanClock = new Intl.DateTimeFormat('de-DE', {
  timeZone: 'Europe/Berlin',
  weekday: 'long',
  hour: '2-digit',
  minute: '2-digit',
  hourCycle: 'h23',
});

export function currentAvailabilityTime(date = new Date()) {
  const parts = germanClock.formatToParts(date);
  const part = (type: Intl.DateTimeFormatPartTypes) => parts.find((item) => item.type === type)?.value;
  return { weekday: part('weekday'), minute: Number(part('hour')) * 60 + Number(part('minute')) };
}

export type AvailabilityTime = ReturnType<typeof currentAvailabilityTime>;
type RangeStatus = 'past' | 'current' | 'upcoming';
type TimedRange = Pick<ZeitRange, 'offset' | 'length'> & { status: RangeStatus };

function rangeStatus(entry: ZeitRange, now: AvailabilityTime): RangeStatus {
  return now.minute >= entry.end ? 'past' : now.minute >= entry.start ? 'current' : 'upcoming';
}

export function hasCurrentZeit(
  entries: readonly ZeitRange[],
  now: AvailabilityTime,
  weekday: Weekday | null,
): boolean {
  if (weekday && weekday !== now.weekday) return false;
  return entries.some(
    (entry) => entry.weekday === now.weekday && rangeStatus(entry, now) === 'current',
  );
}

export function availabilityLayer(
  content: HTMLElement,
  lines: readonly string[],
  entries: readonly ZeitRange[],
  weekday: Weekday | null,
): { wrapper: HTMLElement; update: (now: AvailabilityTime) => void } {
  const wrapper = document.createElement('div');
  wrapper.className = 'times-content';
  const layer = document.createElement('div');
  layer.className = 'times-availability';
  layer.setAttribute('aria-hidden', 'true');
  layer.hidden = true;
  wrapper.append(content, layer);

  const editor = content instanceof HTMLTextAreaElement ? content : null;
  const syncScroll = () => {
    if (!editor) return;
    layer.scrollLeft = editor.scrollLeft;
    layer.scrollTop = editor.scrollTop;
  };
  editor?.addEventListener('scroll', syncScroll);

  let lastValue = editor?.value;
  let lastRendering = '';
  function update(now: AvailabilityTime): void {
    if (editor && editor.value !== lastValue) {
      lastValue = editor.value;
      entries = parseZeitenRanges(lastValue);
      lines = lastValue.split('\n');
    }

    const today = new Map<string, TimedRange[]>();
    let hasMarks = false;
    if (!weekday || weekday === now.weekday) {
      for (const entry of entries) {
        if (entry.weekday !== now.weekday) continue;
        const { raw, offset, length } = entry;
        const status = rangeStatus(entry, now);
        if (status !== 'upcoming') hasMarks = true;
        const ranges = today.get(raw);
        const range: TimedRange = { offset, length, status };
        if (!ranges) today.set(raw, [range]);
        else if (!ranges.some((item) => item.offset === offset)) ranges.push(range);
      }
    }

    const rendering = hasMarks || editor ? JSON.stringify([lines, Array.from(today)]) : '';
    if (rendering === lastRendering) return;
    lastRendering = rendering;
    layer.hidden = !hasMarks;
    layer.replaceChildren();
    let hasCurrent = false;
    let hasPast = false;
    if (hasMarks || editor) {
      for (const line of lines) {
        const row = document.createElement('span');
        row.className = 'times-line';
        let lineActive = false;
        let linePast = false;
        let lineUpcoming = false;
        const segments = editor ? line.split(';') : [line];
        segments.forEach((segment, index) => {
          if (index) row.append(';');
          const raw = segment.trim();
          const start = segment.length - segment.trimStart().length;
          let from = 0;
          for (const range of today.get(raw) ?? []) {
            if (range.status === 'upcoming') {
              lineUpcoming = true;
              continue;
            }
            const offset = start + range.offset;
            row.append(segment.slice(from, offset));
            const current = range.status === 'current';
            const mark = document.createElement(current ? 'mark' : 'span');
            mark.className = current ? 'times-current' : 'times-past';
            mark.textContent = segment.slice(offset, offset + range.length);
            row.append(mark);
            if (current) lineActive = true;
            else linePast = true;
            from = offset + range.length;
          }
          row.append(segment.slice(from));
        });
        const lineElapsed = linePast && !lineActive && !lineUpcoming;
        if (lineElapsed) row.classList.add('times-line--past');
        if (lineActive || lineElapsed) {
          const label = document.createElement('span');
          label.className = lineActive ? 'times-now-label' : 'times-past-label';
          label.textContent = lineActive ? '(jetzt)' : '(vorbei)';
          row.append(label);
        }
        hasCurrent ||= lineActive;
        hasPast ||= linePast;
        layer.append(row);
      }
    }
    wrapper.title = [
      hasCurrent ? 'Jetzt erreichbar (laut Zeiten)' : '',
      hasPast ? 'Heutige Zeitfenster bereits beendet' : '',
    ].filter(Boolean).join(' · ');
    if (editor) {
      if (wrapper.title) editor.setAttribute('aria-description', wrapper.title);
      else editor.removeAttribute('aria-description');
    }
    syncScroll();
  }

  return { wrapper, update };
}
