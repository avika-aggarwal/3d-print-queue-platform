const DEFAULT_BUFFER_MINUTES = 15;

/**
 * Checks whether two time intervals overlap, including an optional cooldown buffer.
 * Interval A: [aStart, aEnd + buffer], Interval B: [bStart, bEnd + buffer]
 */
function intervalsOverlap(aStartMs, aEndMs, bStartMs, bEndMs, bufferMinutes = DEFAULT_BUFFER_MINUTES) {
  const bufferMs = bufferMinutes * 60 * 1000;
  return aStartMs < bEndMs + bufferMs && aEndMs + bufferMs > bStartMs;
}

/**
 * Finds the earliest conflict-free start time on a printer given its confirmed bookings.
 */
function findNextAvailableSlot(existingBookings, desiredStartMs, durationMinutes, bufferMinutes = DEFAULT_BUFFER_MINUTES) {
  const durationMs = durationMinutes * 60 * 1000;
  const bufferMs = bufferMinutes * 60 * 1000;

  const sorted = existingBookings
    .filter((b) => b.status === 'confirmed')
    .sort((a, b) => a.startTimeMs - b.startTimeMs);

  let candidateStart = desiredStartMs;

  for (const booking of sorted) {
    const candidateEnd = candidateStart + durationMs;
    if (intervalsOverlap(candidateStart, candidateEnd, booking.startTimeMs, booking.endTimeMs, bufferMinutes)) {
      candidateStart = booking.endTimeMs + bufferMs;
    }
  }

  return {
    startTimeMs: candidateStart,
    endTimeMs: candidateStart + durationMs,
  };
}

function isUniversityEmail(email, allowedDomain = 'utexas.edu') {
  if (typeof email !== 'string') return false;
  return email.trim().toLowerCase().endsWith(`@${allowedDomain.toLowerCase()}`);
}

module.exports = {
  DEFAULT_BUFFER_MINUTES,
  intervalsOverlap,
  findNextAvailableSlot,
  isUniversityEmail,
};
