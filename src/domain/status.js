export const JOB_STATUSES = [
  'uploading',
  'queued',
  'scheduled',
  'printing',
  'completed',
  'failed',
  'cancelled',
];

export const ACTIVE_STATUSES = ['uploading', 'queued', 'scheduled', 'printing'];

export const STATUS_TRANSITIONS = {
  uploading: ['queued', 'cancelled', 'failed'],
  queued: ['scheduled', 'printing', 'cancelled'],
  scheduled: ['printing', 'queued', 'cancelled'],
  printing: ['completed', 'failed', 'cancelled'],
  completed: [],
  failed: ['queued'],
  cancelled: [],
};

export function canTransition(fromStatus, toStatus) {
  const allowed = STATUS_TRANSITIONS[fromStatus] || [];
  return allowed.includes(toStatus);
}

export function isAdminRole(role) {
  return role === 'ta' || role === 'admin';
}

export function statusLabel(status) {
  const map = {
    uploading: 'Uploading',
    queued: 'In Queue',
    scheduled: 'Scheduled',
    printing: 'Printing',
    completed: 'Completed',
    failed: 'Failed',
    cancelled: 'Cancelled',
  };
  return map[status] || status;
}
