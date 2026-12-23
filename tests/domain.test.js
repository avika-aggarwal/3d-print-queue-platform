import test from 'node:test';
import assert from 'node:assert/strict';
import { intervalsOverlap, findNextAvailableSlot } from '../src/domain/booking.js';
import { isUniversityEmail, validatePrintFile, sanitizeFilename } from '../src/domain/fileRules.js';
import { canTransition } from '../src/domain/status.js';

const MIN = 60 * 1000;

test('isUniversityEmail enforces @utexas.edu domain', () => {
  assert.equal(isUniversityEmail('student@utexas.edu'), true);
  assert.equal(isUniversityEmail('STUDENT@UTEXAS.EDU'), true);
  assert.equal(isUniversityEmail('attacker@gmail.com'), false);
  assert.equal(isUniversityEmail('fake@notutexas.edu'), false);
  assert.equal(isUniversityEmail('@utexas.edu'), false);
});

test('intervalsOverlap detects direct overlap and buffer collision', () => {
  const base = 1_700_000_000_000;
  // Direct overlap
  assert.equal(intervalsOverlap(base, base + 60 * MIN, base + 30 * MIN, base + 90 * MIN, 15), true);
  // Within 15-minute cooldown buffer
  assert.equal(intervalsOverlap(base, base + 60 * MIN, base + 70 * MIN, base + 120 * MIN, 15), true);
  // Clear gap after buffer
  assert.equal(intervalsOverlap(base, base + 60 * MIN, base + 80 * MIN, base + 140 * MIN, 15), false);
});

test('findNextAvailableSlot shifts past conflicting bookings with buffer', () => {
  const base = 1_700_000_000_000;
  const existing = [
    { status: 'confirmed', startTimeMs: base, endTimeMs: base + 60 * MIN },
    { status: 'confirmed', startTimeMs: base + 75 * MIN, endTimeMs: base + 135 * MIN },
  ];
  const slot = findNextAvailableSlot(existing, base + 10 * MIN, 45, 15);
  assert.equal(slot.startTimeMs, base + 150 * MIN);
  assert.equal(slot.endTimeMs, base + 195 * MIN);
});

test('validatePrintFile accepts valid 3D files and rejects unsupported/oversized ones', () => {
  assert.equal(validatePrintFile({ name: 'gear.stl', size: 1024 }).valid, true);
  assert.equal(validatePrintFile({ name: 'bracket.3mf', size: 5000 }).valid, true);
  assert.equal(validatePrintFile({ name: 'virus.exe', size: 1024 }).valid, false);
  assert.equal(validatePrintFile({ name: 'huge.stl', size: 300 * 1024 * 1024 }).valid, false);
  assert.equal(sanitizeFilename('my gear (v2)!.stl'), 'my_gear__v2__.stl');
});

test('canTransition enforces valid queue state machine transitions', () => {
  assert.equal(canTransition('uploading', 'queued'), true);
  assert.equal(canTransition('queued', 'scheduled'), true);
  assert.equal(canTransition('scheduled', 'printing'), true);
  assert.equal(canTransition('printing', 'completed'), true);
  assert.equal(canTransition('completed', 'printing'), false);
});
