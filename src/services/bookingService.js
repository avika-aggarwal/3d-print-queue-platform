import { httpsCallable } from 'firebase/functions';
import { ENV } from '../config/env.js';
import { getFirebase } from '../config/firebase.js';
import { BUFFER_MINUTES, intervalsOverlap, findNextAvailableSlot } from '../domain/booking.js';
import { getDemoStateRef, notifyDemoStateChanged } from './queueService.js';

/**
 * Calls the transactional `createBooking` Google Cloud Function (or mirrors it in Demo Mode).
 */
export async function requestBooking({ jobId, printerId, startTimeMs, durationMinutes, autoResolve = true }) {
  if (ENV.DEMO_MODE) {
    const state = getDemoStateRef();
    const job = state.jobs.find((j) => j.id === jobId);
    const printer = state.printers.find((p) => p.id === printerId);
    if (!job || !printer) throw new Error('Job or printer not found.');

    const existing = state.jobs
      .filter((j) => j.id !== jobId && j.printerId === printerId && j.booking && ['scheduled', 'printing'].includes(j.status))
      .map((j) => ({
        status: j.status,
        startTimeMs: j.booking.startTimeMs,
        endTimeMs: j.booking.endTimeMs,
      }));

    const requestedEndMs = startTimeMs + durationMinutes * 60 * 1000;
    const hasConflict = existing.some((b) =>
      intervalsOverlap(startTimeMs, requestedEndMs, b.startTimeMs, b.endTimeMs, BUFFER_MINUTES)
    );

    let finalSlot = { startTimeMs, endTimeMs: requestedEndMs };
    let note = null;

    if (hasConflict && autoResolve) {
      finalSlot = findNextAvailableSlot(existing, startTimeMs, durationMinutes, BUFFER_MINUTES);
      note = 'Auto-shifted to next open slot (+15 min cooldown buffer).';
      state.auditLogs.push({
        id: `log-${Date.now()}`,
        action: 'CONFLICT_AUTO_RESOLVED',
        actorId: 'system:createBooking',
        summary: `Auto-shifted "${job.title}" on ${printer.name} to avoid overlapping booking.`,
        timestampMs: Date.now(),
      });
    } else if (hasConflict) {
      const suggestedSlot = findNextAvailableSlot(existing, startTimeMs, durationMinutes, BUFFER_MINUTES);
      return { status: 'conflict', suggestedSlot };
    }

    job.printerId = printerId;
    job.status = 'scheduled';
    job.booking = finalSlot;
    job.conflictState = {
      hasConflict,
      resolvedBy: hasConflict ? 'cloud_function_auto_shift' : null,
      note,
    };

    notifyDemoStateChanged();
    return { status: hasConflict ? 'auto_resolved' : 'confirmed', slot: finalSlot, note };
  }

  const { functions } = getFirebase();
  const createBookingFn = httpsCallable(functions, 'createBooking');
  const result = await createBookingFn({ jobId, printerId, startTimeMs, durationMinutes, autoResolve });
  return result.data;
}

export async function cancelBooking(jobId) {
  if (ENV.DEMO_MODE) {
    const state = getDemoStateRef();
    const job = state.jobs.find((j) => j.id === jobId);
    if (!job) throw new Error('Job not found.');
    job.status = 'cancelled';
    notifyDemoStateChanged();
    return { status: 'cancelled', jobId };
  }

  const { functions } = getFirebase();
  const cancelBookingFn = httpsCallable(functions, 'cancelBooking');
  const result = await cancelBookingFn({ jobId });
  return result.data;
}
