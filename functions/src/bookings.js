const { onCall, HttpsError } = require('firebase-functions/v2/https');
const { getFirestore, Timestamp, FieldValue } = require('firebase-admin/firestore');
const {
  DEFAULT_BUFFER_MINUTES,
  intervalsOverlap,
  findNextAvailableSlot,
  isUniversityEmail,
} = require('./conflictResolver');

const MAX_PRINT_MINUTES = 12 * 60; // 12-hour single print cap

/**
 * Callable Cloud Function: createBooking
 * Uses a Firestore Transaction so two students booking the same slot simultaneously
 * cannot double-book a printer. On conflict, automatically resolves to the next open slot
 * when autoResolve=true, or returns conflict details with a suggested slot.
 */
exports.createBooking = onCall(async (request) => {
  if (!request.auth) {
    throw new HttpsError('unauthenticated', 'Please sign in with your @utexas.edu account.');
  }

  const email = request.auth.token.email || '';
  if (!isUniversityEmail(email, 'utexas.edu')) {
    throw new HttpsError('permission-denied', 'Only @utexas.edu accounts can book printers.');
  }

  const { jobId, printerId, startTimeMs, durationMinutes, autoResolve = true } = request.data || {};
  if (!jobId || !printerId || typeof startTimeMs !== 'number' || typeof durationMinutes !== 'number') {
    throw new HttpsError('invalid-argument', 'Missing required booking fields.');
  }
  if (durationMinutes < 15 || durationMinutes > MAX_PRINT_MINUTES) {
    throw new HttpsError('invalid-argument', `Print duration must be between 15 and ${MAX_PRINT_MINUTES} minutes.`);
  }

  const db = getFirestore();
  const printerRef = db.collection('printers').doc(printerId);
  const jobRef = db.collection('jobs').doc(jobId);

  return db.runTransaction(async (tx) => {
    const [printerSnap, jobSnap] = await Promise.all([tx.get(printerRef), tx.get(jobRef)]);
    if (!printerSnap.exists) throw new HttpsError('not-found', 'Selected printer not found.');
    if (!jobSnap.exists) throw new HttpsError('not-found', 'Print job not found.');

    const job = jobSnap.data();
    const isAdmin = ['ta', 'admin'].includes(request.auth.token.role);
    if (job.userId !== request.auth.uid && !isAdmin) {
      throw new HttpsError('permission-denied', 'You can only schedule your own print jobs.');
    }

    const printer = printerSnap.data();
    if (printer.status === 'maintenance' || printer.status === 'offline') {
      throw new HttpsError('failed-precondition', `${printer.name} is currently ${printer.status}.`);
    }

    const bookingsSnap = await tx.get(
      db.collection('bookings')
        .where('printerId', '==', printerId)
        .where('status', '==', 'confirmed')
    );

    const existing = bookingsSnap.docs.map((d) => ({
      id: d.id,
      status: d.data().status,
      startTimeMs: d.data().startTime.toMillis(),
      endTimeMs: d.data().endTime.toMillis(),
    }));

    const requestedEndMs = startTimeMs + durationMinutes * 60 * 1000;
    const hasConflict = existing.some((b) =>
      intervalsOverlap(startTimeMs, requestedEndMs, b.startTimeMs, b.endTimeMs, DEFAULT_BUFFER_MINUTES)
    );

    let finalSlot = { startTimeMs, endTimeMs: requestedEndMs };
    let conflictNote = null;

    if (hasConflict) {
      const nextSlot = findNextAvailableSlot(existing, startTimeMs, durationMinutes, DEFAULT_BUFFER_MINUTES);
      if (!autoResolve) {
        return {
          status: 'conflict',
          suggestedSlot: nextSlot,
          message: 'Requested slot conflicts with an existing booking.',
        };
      }
      finalSlot = nextSlot;
      conflictNote = 'Auto-shifted to next open slot due to overlapping booking.';
    }

    const bookingRef = db.collection('bookings').doc();
    tx.set(bookingRef, {
      jobId,
      printerId,
      userId: job.userId,
      startTime: Timestamp.fromMillis(finalSlot.startTimeMs),
      endTime: Timestamp.fromMillis(finalSlot.endTimeMs),
      status: 'confirmed',
      createdAt: FieldValue.serverTimestamp(),
    });

    tx.update(jobRef, {
      printerId,
      status: 'scheduled',
      bookingId: bookingRef.id,
      booking: {
        startTime: Timestamp.fromMillis(finalSlot.startTimeMs),
        endTime: Timestamp.fromMillis(finalSlot.endTimeMs),
      },
      conflictState: {
        hasConflict,
        resolvedBy: hasConflict ? 'cloud_function_auto_shift' : null,
        note: conflictNote,
      },
      updatedAt: FieldValue.serverTimestamp(),
    });

    if (hasConflict) {
      const logRef = db.collection('auditLogs').doc();
      tx.set(logRef, {
        actorId: 'system:createBooking',
        action: 'CONFLICT_AUTO_RESOLVED',
        targetId: jobId,
        details: {
          printerId,
          requestedStartMs: startTimeMs,
          resolvedStartMs: finalSlot.startTimeMs,
        },
        timestamp: FieldValue.serverTimestamp(),
      });
    }

    return {
      status: hasConflict ? 'auto_resolved' : 'confirmed',
      bookingId: bookingRef.id,
      slot: finalSlot,
      note: conflictNote,
    };
  });
});

/**
 * Callable Cloud Function: cancelBooking
 * Frees a confirmed booking slot so other students can use it immediately.
 */
exports.cancelBooking = onCall(async (request) => {
  if (!request.auth) {
    throw new HttpsError('unauthenticated', 'Authentication required.');
  }

  const { jobId } = request.data || {};
  if (!jobId) {
    throw new HttpsError('invalid-argument', 'jobId is required.');
  }

  const db = getFirestore();
  const jobRef = db.collection('jobs').doc(jobId);

  return db.runTransaction(async (tx) => {
    const jobSnap = await tx.get(jobRef);
    if (!jobSnap.exists) throw new HttpsError('not-found', 'Job not found.');

    const job = jobSnap.data();
    const isAdmin = ['ta', 'admin'].includes(request.auth.token.role);
    if (job.userId !== request.auth.uid && !isAdmin) {
      throw new HttpsError('permission-denied', 'Cannot cancel another user job.');
    }

    if (job.bookingId) {
      tx.update(db.collection('bookings').doc(job.bookingId), {
        status: 'cancelled',
        updatedAt: FieldValue.serverTimestamp(),
      });
    }

    tx.update(jobRef, {
      status: 'cancelled',
      updatedAt: FieldValue.serverTimestamp(),
    });

    return { status: 'cancelled', jobId };
  });
});
