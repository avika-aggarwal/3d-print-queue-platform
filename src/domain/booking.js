export const BUFFER_MINUTES = 15;
export const MAX_PRINT_MINUTES = 720; // 12 hours
export const MIN_PRINT_MINUTES = 15;

export function intervalsOverlap(aStartMs, aEndMs, bStartMs, bEndMs, bufferMinutes = BUFFER_MINUTES) {
  const bufferMs = bufferMinutes * 60 * 1000;
  return aStartMs < bEndMs + bufferMs && aEndMs + bufferMs > bStartMs;
}

export function findNextAvailableSlot(bookings, desiredStartMs, durationMinutes, bufferMinutes = BUFFER_MINUTES) {
  const durationMs = durationMinutes * 60 * 1000;
  const bufferMs = bufferMinutes * 60 * 1000;

  const sorted = bookings
    .filter((b) => b.status === 'confirmed' || b.status === 'scheduled' || b.status === 'printing')
    .sort((a, b) => a.startTimeMs - b.startTimeMs);

  let candidateStart = desiredStartMs;
  for (const b of sorted) {
    const candidateEnd = candidateStart + durationMs;
    if (intervalsOverlap(candidateStart, candidateEnd, b.startTimeMs, b.endTimeMs, bufferMinutes)) {
      candidateStart = b.endTimeMs + bufferMs;
    }
  }

  return {
    startTimeMs: candidateStart,
    endTimeMs: candidateStart + durationMs,
  };
}

export function formatTimeRange(startMs, endMs) {
  const fmt = new Intl.DateTimeFormat('en-US', {
    month: 'short',
    day: 'numeric',
    hour: 'numeric',
    minute: '2-digit',
  });
  return `${fmt.format(new Date(startMs))} – ${new Intl.DateTimeFormat('en-US', {
    hour: 'numeric',
    minute: '2-digit',
  }).format(new Date(endMs))}`;
}
