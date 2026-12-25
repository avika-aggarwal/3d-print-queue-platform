const { initializeApp } = require('firebase-admin/app');
const { onCall, HttpsError } = require('firebase-functions/v2/https');
const { getAuth } = require('firebase-admin/auth');
const { getFirestore } = require('firebase-admin/firestore');

initializeApp();

const { createBooking, cancelBooking } = require('./bookings');
const { onFileFinalized, onPrinterStatusChanged, onJobStatusChanged } = require('./triggers');
const { cleanupExpiredFiles } = require('./cleanup');

/**
 * Admin-only callable to assign 'student', 'ta', or 'admin' custom claims.
 */
const setUserRole = onCall(async (request) => {
  if (!request.auth || request.auth.token.role !== 'admin') {
    throw new HttpsError('permission-denied', 'Only admins can update user roles.');
  }
  const { uid, role } = request.data || {};
  if (!uid || !['student', 'ta', 'admin'].includes(role)) {
    throw new HttpsError('invalid-argument', 'Valid uid and role are required.');
  }
  await getAuth().setCustomUserClaims(uid, { role });
  await getFirestore().collection('users').doc(uid).set({ role }, { merge: true });
  return { status: 'updated', uid, role };
});

module.exports = {
  createBooking,
  cancelBooking,
  onFileFinalized,
  onPrinterStatusChanged,
  onJobStatusChanged,
  cleanupExpiredFiles,
  setUserRole,
};
