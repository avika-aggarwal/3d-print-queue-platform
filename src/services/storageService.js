import { ref, uploadBytesResumable } from 'firebase/storage';
import { doc, setDoc, serverTimestamp } from 'firebase/firestore';
import { ENV } from '../config/env.js';
import { getFirebase } from '../config/firebase.js';
import { sanitizeFilename, validatePrintFile } from '../domain/fileRules.js';
import { getDemoStateRef, notifyDemoStateChanged } from './queueService.js';

/**
 * Uploads a large 3D file via resumable Cloud Storage upload and creates the job record.
 * In Demo Mode, simulates chunked upload progress cleanly in memory.
 */
export async function submitPrintJob({
  user,
  title,
  material,
  estimatedMinutes,
  file,
  onProgress,
}) {
  const check = validatePrintFile(file);
  if (!check.valid) throw new Error(check.error);

  const safeName = sanitizeFilename(file.name);
  const jobId = `job-${Date.now()}`;

  if (ENV.DEMO_MODE) {
    for (const pct of [15, 45, 78, 100]) {
      await new Promise((r) => setTimeout(r, 120));
      if (onProgress) onProgress(pct);
    }

    const state = getDemoStateRef();
    const newJob = {
      id: jobId,
      userId: user.uid,
      ownerName: user.displayName,
      ownerEmail: user.email,
      printerId: null,
      title: title.trim() || safeName,
      material,
      estimatedMinutes: Number(estimatedMinutes),
      status: 'queued',
      file: { name: safeName, sizeBytes: file.size },
      booking: null,
      conflictState: { hasConflict: false, resolvedBy: null, note: null },
      createdAtMs: Date.now(),
    };
    state.jobs.push(newJob);
    notifyDemoStateChanged();
    return newJob;
  }

  const { db, storage } = getFirebase();
  const storagePath = `uploads/${user.uid}/${jobId}/${safeName}`;

  await setDoc(doc(db, 'jobs', jobId), {
    userId: user.uid,
    ownerName: user.displayName,
    ownerEmail: user.email,
    printerId: null,
    title: title.trim() || safeName,
    material,
    estimatedMinutes: Number(estimatedMinutes),
    status: 'uploading',
    file: { name: safeName, storagePath, sizeBytes: file.size, uploadVerified: false },
    booking: null,
    conflictState: { hasConflict: false, resolvedBy: null, note: null },
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  });

  const storageRef = ref(storage, storagePath);
  const uploadTask = uploadBytesResumable(storageRef, file);

  await new Promise((resolve, reject) => {
    uploadTask.on(
      'state_changed',
      (snapshot) => {
        const pct = Math.round((snapshot.bytesTransferred / snapshot.totalBytes) * 100);
        if (onProgress) onProgress(pct);
      },
      reject,
      resolve
    );
  });

  return { id: jobId, storagePath };
}
