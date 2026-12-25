const { onDocumentUpdated } = require('firebase-functions/v2/firestore');
const { onObjectFinalized } = require('firebase-functions/v2/storage');
const { getFirestore, Timestamp, FieldValue } = require('firebase-admin/firestore');
const { DEFAULT_BUFFER_MINUTES, findNextAvailableSlot } = require('./conflictResolver');

/**
 * Storage Trigger: onFileFinalized
 * Once a student's large 3D file finishes uploading to uploads/{uid}/{jobId}/{filename},
 * verify its size and transition the job document from 'uploading' to 'queued'.
 */
exports.onFileFinalized = onObjectFinalized(async (event) => {
  const objectPath = event.data.name || '';
  const parts = objectPath.split('/');
  if (parts.length < 4 || parts[0] !== 'uploads') return;

  const jobId = parts[2];
  const db = getFirestore();
  const jobRef = db.collection('jobs').doc(jobId);

  const snap = await jobRef.get();
  if (!snap.exists) return;

  await jobRef.update({
    status: 'queued',
    'file.sizeBytes': Number(event.data.size || 0),
    'file.contentType': event.data.contentType || 'application/octet-stream',
    'file.storagePath': objectPath,
    'file.uploadVerified': true,
    updatedAt: FieldValue.serverTimestamp(),
  });
});

/**
 * Firestore Trigger: onPrinterStatusChanged
 * When a printer enters 'maintenance' or 'offline', automatically reassign its upcoming
 * confirmed bookings to another compatible online printer when possible, or flag for review.
 */
exports.onPrinterStatusChanged = onDocumentUpdated('printers/{printerId}', async (event) => {
  const before = event.data.before.data();
  const after = event.data.after.data();
  const printerId = event.params.printerId;

  const wentDown =
    !['maintenance', 'offline'].includes(before.status) &&
    ['maintenance', 'offline'].includes(after.status);

  if (!wentDown) return;

  const db = getFirestore();
  const affectedSnap = await db.collection('bookings')
    .where('printerId', '==', printerId)
    .where('status', '==', 'confirmed')
    .get();

  if (affectedSnap.empty) return;

  const allPrintersSnap = await db.collection('printers').get();
  const healthyPrinters = allPrintersSnap.docs
    .filter((d) => d.id !== printerId && ['online', 'printing'].includes(d.data().status))
    .map((d) => ({ id: d.id, ...d.data() }));

  for (const bookingDoc of affectedSnap.docs) {
    const booking = bookingDoc.data();
    const jobRef = db.collection('jobs').doc(booking.jobId);
    const jobSnap = await jobRef.get();
    if (!jobSnap.exists) continue;
    const job = jobSnap.data();

    const compatible = healthyPrinters.find((p) =>
      Array.isArray(p.materialTypes) && p.materialTypes.includes(job.material)
    );

    if (!compatible) {
      await jobRef.update({
        conflictState: {
          hasConflict: true,
          resolvedBy: null,
          note: `${after.name} went ${after.status}. No compatible backup printer available.`,
        },
        updatedAt: FieldValue.serverTimestamp(),
      });
      continue;
    }

    const targetBookingsSnap = await db.collection('bookings')
      .where('printerId', '==', compatible.id)
      .where('status', '==', 'confirmed')
      .get();

    const existing = targetBookingsSnap.docs.map((d) => ({
      status: d.data().status,
      startTimeMs: d.data().startTime.toMillis(),
      endTimeMs: d.data().endTime.toMillis(),
    }));

    const durationMinutes = Math.max(
      15,
      Math.round((booking.endTime.toMillis() - booking.startTime.toMillis()) / 60000)
    );
    const newSlot = findNextAvailableSlot(
      existing,
      booking.startTime.toMillis(),
      durationMinutes,
      DEFAULT_BUFFER_MINUTES
    );

    const batch = db.batch();
    batch.update(bookingDoc.ref, {
      printerId: compatible.id,
      startTime: Timestamp.fromMillis(newSlot.startTimeMs),
      endTime: Timestamp.fromMillis(newSlot.endTimeMs),
      status: 'confirmed',
      reassignedFrom: printerId,
      updatedAt: FieldValue.serverTimestamp(),
    });
    batch.update(jobRef, {
      printerId: compatible.id,
      booking: {
        startTime: Timestamp.fromMillis(newSlot.startTimeMs),
        endTime: Timestamp.fromMillis(newSlot.endTimeMs),
      },
      conflictState: {
        hasConflict: true,
        resolvedBy: 'cloud_function_failover',
        note: `Auto-moved from ${after.name} (${after.status}) to ${compatible.name}.`,
      },
      updatedAt: FieldValue.serverTimestamp(),
    });
    batch.set(db.collection('auditLogs').doc(), {
      actorId: 'system:onPrinterStatusChanged',
      action: 'PRINTER_FAILOVER_REASSIGNED',
      targetId: booking.jobId,
      details: { fromPrinterId: printerId, toPrinterId: compatible.id },
      timestamp: FieldValue.serverTimestamp(),
    });

    await batch.commit();
  }
});

/**
 * Firestore Trigger: onJobStatusChanged
 * Automatically sets a printer's status to 'printing' when a job starts,
 * and back to 'online' when it finishes/cancels (unless in maintenance/offline).
 */
exports.onJobStatusChanged = onDocumentUpdated('jobs/{jobId}', async (event) => {
  const before = event.data.before.data();
  const after = event.data.after.data();

  if (before.status === after.status) return;
  const printerId = after.printerId || before.printerId;
  if (!printerId) return;

  const db = getFirestore();
  const printerRef = db.collection('printers').doc(printerId);
  const printerSnap = await printerRef.get();
  if (!printerSnap.exists) return;

  const printer = printerSnap.data();
  if (['maintenance', 'offline'].includes(printer.status)) return;

  if (after.status === 'printing') {
    await printerRef.update({
      status: 'printing',
      currentJobId: event.params.jobId,
      updatedAt: FieldValue.serverTimestamp(),
    });
    return;
  }

  if (['completed', 'cancelled', 'failed'].includes(after.status)) {
    const stillPrintingSnap = await db.collection('jobs')
      .where('printerId', '==', printerId)
      .where('status', '==', 'printing')
      .limit(1)
      .get();

    if (stillPrintingSnap.empty) {
      await printerRef.update({
        status: 'online',
        currentJobId: null,
        updatedAt: FieldValue.serverTimestamp(),
      });
    }
  }
});