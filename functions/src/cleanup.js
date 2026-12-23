const { onSchedule } = require('firebase-functions/v2/scheduler');
const { getFirestore, Timestamp } = require('firebase-admin/firestore');
const { getStorage } = require('firebase-admin/storage');

const RETENTION_DAYS = 30;

/**
 * Scheduled Cloud Function: cleanupExpiredFiles
 * Runs daily to delete large 3D model files from completed/cancelled/failed jobs
 * older than RETENTION_DAYS to stay well within the Cloud Storage free tier.
 */
exports.cleanupExpiredFiles = onSchedule('every 24 hours', async () => {
  const db = getFirestore();
  const bucket = getStorage().bucket();
  const cutoff = Timestamp.fromMillis(Date.now() - RETENTION_DAYS * 24 * 60 * 60 * 1000);

  const staleJobsSnap = await db.collection('jobs')
    .where('status', 'in', ['completed', 'cancelled', 'failed'])
    .where('updatedAt', '<', cutoff)
    .get();

  for (const doc of staleJobsSnap.docs) {
    const storagePath = doc.data().file?.storagePath;
    if (!storagePath) continue;

    try {
      await bucket.file(storagePath).delete({ ignoreNotFound: true });
      await doc.ref.update({ 'file.storagePath': null, 'file.purged': true });
    } catch (err) {
      console.error(`Failed to delete expired file ${storagePath}:`, err);
    }
  }
});
