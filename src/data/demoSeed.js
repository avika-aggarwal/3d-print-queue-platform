const now = Date.now();
const hour = 60 * 60 * 1000;
const day = 24 * hour;
const min = 60 * 1000;

export function createDemoSeed() {
  const printers = [
    {
      id: 'prusa-mk4-1',
      name: 'Prusa MK4 #1',
      location: 'EER Makerspace · Bay A',
      materialTypes: ['PLA', 'PETG'],
      buildVolume: '250 × 210 × 220 mm',
      status: 'printing',
    },
    {
      id: 'prusa-mk4-2',
      name: 'Prusa MK4 #2',
      location: 'EER Makerspace · Bay A',
      materialTypes: ['PLA', 'PETG', 'TPU'],
      buildVolume: '250 × 210 × 220 mm',
      status: 'online',
    },
    {
      id: 'bambu-x1c-1',
      name: 'Bambu X1-Carbon #1',
      location: 'EER Makerspace · Bay B',
      materialTypes: ['PLA', 'PETG', 'ABS', 'ASA'],
      buildVolume: '256 × 256 × 256 mm',
      status: 'printing',
    },
  ];

  const jobs = [
    {
      id: 'job-101',
      userId: 'demo-student-2',
      ownerName: 'Maya Patel',
      ownerEmail: 'maya.patel@utexas.edu',
      printerId: 'prusa-mk4-1',
      title: 'Planetary Gearbox Housing',
      material: 'PETG',
      estimatedMinutes: 120,
      status: 'printing',
      file: { name: 'planetary_gearbox_v4.stl', sizeBytes: 18_420_000 },
      booking: { startTimeMs: now - 45 * min, endTimeMs: now + 75 * min },
      conflictState: { hasConflict: false, resolvedBy: null, note: null },
      createdAtMs: now - 2 * hour,
    },
    {
      id: 'job-102',
      userId: 'demo-student-3',
      ownerName: 'Jordan Kim',
      ownerEmail: 'jordan.kim@utexas.edu',
      printerId: 'bambu-x1c-1',
      title: 'Drone Gimbal Bracket',
      material: 'ABS',
      estimatedMinutes: 90,
      status: 'printing',
      file: { name: 'gimbal_bracket_rev2.3mf', sizeBytes: 34_100_000 },
      booking: { startTimeMs: now - 20 * min, endTimeMs: now + 70 * min },
      conflictState: { hasConflict: false, resolvedBy: null, note: null },
      createdAtMs: now - 90 * min,
    },
    {
      id: 'job-103',
      userId: 'demo-student-4',
      ownerName: 'Elena Rodriguez',
      ownerEmail: 'elena.r@utexas.edu',
      printerId: 'prusa-mk4-1',
      title: 'Prosthetic Finger Joint Test',
      material: 'PLA',
      estimatedMinutes: 60,
      status: 'scheduled',
      file: { name: 'finger_joint_test.stl', sizeBytes: 11_750_000 },
      booking: { startTimeMs: now + 90 * min, endTimeMs: now + 150 * min },
      conflictState: {
        hasConflict: true,
        resolvedBy: 'cloud_function_auto_shift',
        note: 'Auto-shifted to next open slot (+15 min cooldown buffer).',
      },
      createdAtMs: now - 40 * min,
    },
    {
      id: 'job-104',
      userId: 'demo-student-5',
      ownerName: 'Noah Brooks',
      ownerEmail: 'n.brooks@utexas.edu',
      printerId: null,
      title: 'Sensor Enclosure Lid',
      material: 'PLA',
      estimatedMinutes: 45,
      status: 'queued',
      file: { name: 'sensor_lid_v2.obj', sizeBytes: 7_890_000 },
      booking: null,
      conflictState: { hasConflict: false, resolvedBy: null, note: null },
      createdAtMs: now - 15 * min,
    },
    // Sample past prints for the default demo student (alex.rivera@utexas.edu)
    {
      id: 'job-098',
      userId: 'student-alexrivera',
      ownerName: 'alex rivera',
      ownerEmail: 'alex.rivera@utexas.edu',
      printerId: 'prusa-mk4-2',
      title: 'Robot Arm Wrist Mount',
      material: 'PLA',
      estimatedMinutes: 95,
      status: 'completed',
      file: { name: 'wrist_mount_v3.stl', sizeBytes: 14_200_000 },
      booking: { startTimeMs: now - 3 * day, endTimeMs: now - 3 * day + 95 * min },
      conflictState: { hasConflict: false, resolvedBy: null, note: null },
      createdAtMs: now - 3 * day - 30 * min,
    },
    {
      id: 'job-099',
      userId: 'student-alexrivera',
      ownerName: 'alex rivera',
      ownerEmail: 'alex.rivera@utexas.edu',
      printerId: 'bambu-x1c-1',
      title: 'Camera Tripod Plate (Draft)',
      material: 'PETG',
      estimatedMinutes: 40,
      status: 'cancelled',
      file: { name: 'tripod_plate_draft.3mf', sizeBytes: 6_540_000 },
      booking: null,
      conflictState: { hasConflict: false, resolvedBy: null, note: null },
      createdAtMs: now - 6 * day,
    },
  ];

  const auditLogs = [
    {
      id: 'log-1',
      action: 'CONFLICT_AUTO_RESOLVED',
      actorId: 'system:createBooking',
      summary: 'Shifted "Prosthetic Finger Joint Test" past existing Prusa MK4 #1 booking (+15 min buffer).',
      timestampMs: now - 38 * min,
    },
  ];

  return { printers, jobs, auditLogs };
}