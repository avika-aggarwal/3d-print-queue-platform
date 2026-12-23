import {
  collection,
  doc,
  onSnapshot,
  query,
  orderBy,
  updateDoc,
  serverTimestamp,
} from 'firebase/firestore';
import { ENV } from '../config/env.js';
import { getFirebase } from '../config/firebase.js';
import { createDemoSeed } from '../data/demoSeed.js';
import { findNextAvailableSlot, BUFFER_MINUTES } from '../domain/booking.js';

const demoState = createDemoSeed();
const queueSubscribers = new Set();

function emitDemoSnapshot() {
  const payload = {
    printers: demoState.printers.map((p) => ({ ...p })),
    jobs: [...demoState.jobs].sort((a, b) => a.createdAtMs - b.createdAtMs),
    auditLogs: [...demoState.auditLogs].sort((a, b) => b.timestampMs - a.timestampMs),
  };
  queueSubscribers.forEach((cb) => cb(payload));
}

export function getDemoStateRef() {
  return demoState;
}

export function notifyDemoStateChanged() {
  emitDemoSnapshot();
}

/**
 * Subscribes to live printers, queue jobs, and audit logs.
 * Returns an unsubscribe function to prevent memory leaks and extra Firestore reads.
 */
export function subscribeQueueState(callback) {
  if (ENV.DEMO_MODE) {
    queueSubscribers.add(callback);
    emitDemoSnapshot();
    return () => queueSubscribers.delete(callback);
  }

  const { db } = getFirebase();
  const state = { printers: [], jobs: [], auditLogs: [] };

  const unsubPrinters = onSnapshot(collection(db, 'printers'), (snap) => {
    state.printers = snap.docs.map((d) => ({ id: d.id, ...d.data() }));
    callback({ ...state });
  });

  const jobsQuery = query(collection(db, 'jobs'), orderBy('createdAt', 'asc'));
  const unsubJobs = onSnapshot(jobsQuery, (snap) => {
    state.jobs = snap.docs.map((d) => {
      const data = d.data();
      return {
        id: d.id,
        ...data,
        booking: data.booking
          ? {
              startTimeMs: data.booking.startTime?.toMillis?.() ?? data.booking.startTimeMs,
              endTimeMs: data.booking.endTime?.toMillis?.() ?? data.booking.endTimeMs,
            }
          : null,
        createdAtMs: data.createdAt?.toMillis?.() ?? Date.now(),
      };
    });
    callback({ ...state });
  });

  return () => {
    unsubPrinters();
    unsubJobs();
  };
}

export async function updateJobStatus(jobId, nextStatus) {
  if (ENV.DEMO_MODE) {
    const job = demoState.jobs.find((j) => j.id === jobId);
    if (!job) return;
    job.status = nextStatus;
    emitDemoSnapshot();
    return;
  }

  const { db } = getFirebase();
  await updateDoc(doc(db, 'jobs', jobId), {
    status: nextStatus,
    updatedAt: serverTimestamp(),
  });
}

export async function setPrinterStatus(printerId, nextStatus) {
  if (ENV.DEMO_MODE) {
    const printer = demoState.printers.find((p) => p.id === printerId);
    if (!printer) return;
    printer.status = nextStatus;

    // Mirror Cloud Function onPrinterStatusChanged failover logic in Demo Mode.
    if (nextStatus === 'maintenance' || nextStatus === 'offline') {
      const backup = demoState.printers.find(
        (p) => p.id !== printerId && ['online', 'printing'].includes(p.status)
      );
      const affected = demoState.jobs.filter(
        (j) => j.printerId === printerId && j.status === 'scheduled'
      );

      for (const job of affected) {
        if (!backup || !backup.materialTypes.includes(job.material)) {
          job.conflictState = {
            hasConflict: true,
            resolvedBy: null,
            note: `${printer.name} entered ${nextStatus}. Needs manual reassignment.`,
          };
          continue;
        }
        const existing = demoState.jobs
          .filter((j) => j.printerId === backup.id && j.booking)
          .map((j) => ({
            status: j.status,
            startTimeMs: j.booking.startTimeMs,
            endTimeMs: j.booking.endTimeMs,
          }));
        const newSlot = findNextAvailableSlot(
          existing,
          job.booking.startTimeMs,
          job.estimatedMinutes,
          BUFFER_MINUTES
        );
        job.printerId = backup.id;
        job.booking = newSlot;
        job.conflictState = {
          hasConflict: true,
          resolvedBy: 'cloud_function_failover',
          note: `Auto-moved from ${printer.name} (${nextStatus}) to ${backup.name}.`,
        };
        demoState.auditLogs.push({
          id: `log-${Date.now()}-${Math.random().toString(16).slice(2, 6)}`,
          action: 'PRINTER_FAILOVER_REASSIGNED',
          actorId: 'system:onPrinterStatusChanged',
          summary: `Moved "${job.title}" from ${printer.name} to ${backup.name}.`,
          timestampMs: Date.now(),
        });
      }
    }

    emitDemoSnapshot();
    return;
  }

  const { db } = getFirebase();
  await updateDoc(doc(db, 'printers', printerId), {
    status: nextStatus,
    updatedAt: serverTimestamp(),
  });
}
