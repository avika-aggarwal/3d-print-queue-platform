import { ENV } from '../config/env.js';
import { formatTimeRange } from '../domain/booking.js';
import { formatBytes } from '../domain/fileRules.js';
import { isAdminRole, statusLabel } from '../domain/status.js';
import {
  subscribeAuth,
  signInStudent,
  enterDemoAdminSession,
  signOut,
} from '../services/authService.js';
import {
  subscribeQueueState,
  updateJobStatus,
  setPrinterStatus,
} from '../services/queueService.js';
import { requestBooking, cancelBooking } from '../services/bookingService.js';
import { submitPrintJob } from '../services/storageService.js';

function escapeHtml(str) {
  return String(str ?? '')
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#39;');
}

function defaultSlotInputValue() {
  const d = new Date(Date.now() + 30 * 60 * 1000);
  d.setMinutes(Math.ceil(d.getMinutes() / 15) * 15, 0, 0);
  const pad = (n) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

function formatDate(ms) {
  return new Intl.DateTimeFormat('en-US', {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
    hour: 'numeric',
    minute: '2-digit',
  }).format(new Date(ms));
}

export function mountApp(root) {
  let currentUser = null;
  let queueState = { printers: [], jobs: [], auditLogs: [] };
  let activeTab = 'queue'; // 'queue' | 'history'
  let banner = null; // { type: 'ok' | 'error' | 'info', text: string }
  let uploadProgress = 0;
  let isUploading = false;
  let unsubQueue = null;

  function setBanner(type, text) {
    banner = { type, text };
    render();
  }

  function renderAuthView() {
    root.innerHTML = `
      <div class="auth-wrap">
        <div class="card">
          <div class="brand" style="margin-bottom: 14px;">
            <div class="brand-mark">3D</div>
            <div>
              <h1>Print Queue &amp; Scheduler</h1>
              <small>Campus Makerspace · Real-Time Queue</small>
            </div>
          </div>

          ${ENV.DEMO_MODE ? `<div class="alert alert-info"><strong>Demo Mode active:</strong> Runs locally with seeded data. Configure <code>.env</code> to connect live Firebase Auth, Firestore, Storage, and Cloud Functions.</div>` : ''}
          ${banner ? `<div class="alert alert-${banner.type}">${escapeHtml(banner.text)}</div>` : ''}

          <form id="auth-form">
            <label for="auth-name">Name (for new accounts)</label>
            <input id="auth-name" type="text" placeholder="Alex Rivera" />

            <label for="auth-email">University Email (@${escapeHtml(ENV.ALLOWED_EMAIL_DOMAIN)})</label>
            <input id="auth-email" type="email" required placeholder="you@${escapeHtml(ENV.ALLOWED_EMAIL_DOMAIN)}" value="${ENV.DEMO_MODE ? 'alex.rivera@utexas.edu' : ''}" />

            <label for="auth-password">Password</label>
            <input id="auth-password" type="password" required minlength="6" placeholder="At least 6 characters" value="${ENV.DEMO_MODE ? 'demo1234' : ''}" />

            <div class="row" style="margin-top: 14px;">
              <button type="submit" class="btn-primary" data-mode="signin">Sign In</button>
              <button type="button" id="btn-signup" class="btn-secondary">Create Student Account</button>
            </div>
          </form>

          ${ENV.DEMO_MODE ? `
            <div style="margin-top: 16px; padding-top: 14px; border-top: 1px solid var(--border);">
              <p class="muted" style="margin: 0 0 8px;">Recruiter / Interview Preview</p>
              <button type="button" id="btn-demo-admin" class="btn-secondary btn-sm">Sign in as Lab TA (Admin View)</button>
            </div>
          ` : ''}
        </div>
      </div>
    `;

    const form = root.querySelector('#auth-form');
    const runAuth = async (mode) => {
      try {
        const email = root.querySelector('#auth-email').value;
        const password = root.querySelector('#auth-password').value;
        const displayName = root.querySelector('#auth-name').value;
        banner = null;
        await signInStudent({ email, password, displayName, mode });
      } catch (err) {
        setBanner('error', err.message);
      }
    };

    form.addEventListener('submit', (e) => {
      e.preventDefault();
      runAuth('signin');
    });
    root.querySelector('#btn-signup').addEventListener('click', () => runAuth('signup'));
    const adminBtn = root.querySelector('#btn-demo-admin');
    if (adminBtn) {
      adminBtn.addEventListener('click', () => {
        banner = null;
        enterDemoAdminSession();
      });
    }
  }

  function renderJobRows(jobs, printerMap, admin) {
    if (jobs.length === 0) {
      return activeTab === 'history'
        ? '<tr><td colspan="6" class="muted">No previous uploads found for your account yet.</td></tr>'
        : '<tr><td colspan="6" class="muted">No active print jobs in the queue right now.</td></tr>';
    }

    return jobs
      .map((j) => {
        const canCancel =
          (j.userId === currentUser.uid || admin) &&
          !['completed', 'cancelled'].includes(j.status);
        return `
          <tr>
            <td>
              <strong>${escapeHtml(j.title)}</strong>
              <div class="muted">${escapeHtml(j.file?.name || '')} · ${formatBytes(j.file?.sizeBytes)} · ${escapeHtml(j.material)}</div>
              ${j.conflictState?.note ? `<div class="conflict-note">${escapeHtml(j.conflictState.note)}</div>` : ''}
            </td>
            <td>${escapeHtml(j.ownerName || j.ownerEmail || 'Student')}</td>
            <td>${escapeHtml(printerMap.get(j.printerId) || 'Unassigned')}</td>
            <td>
              ${j.booking
                ? escapeHtml(formatTimeRange(j.booking.startTimeMs, j.booking.endTimeMs))
                : `<span class="muted">${escapeHtml(formatDate(j.createdAtMs))}</span>`}
            </td>
            <td><span class="badge badge-${escapeHtml(j.status)}">${escapeHtml(statusLabel(j.status))}</span></td>
            <td>
              <div class="row">
                ${(j.userId === currentUser.uid || admin) && j.status === 'scheduled' ? `<button class="btn-secondary btn-sm btn-status" data-job-id="${escapeHtml(j.id)}" data-status="printing">Start</button>` : ''}
                ${(j.userId === currentUser.uid || admin) && j.status === 'printing' ? `<button class="btn-primary btn-sm btn-status" data-job-id="${escapeHtml(j.id)}" data-status="completed">Done</button>` : ''}
                ${canCancel ? `<button class="btn-danger btn-sm btn-cancel" data-job-id="${escapeHtml(j.id)}">Cancel</button>` : ''}
              </div>
            </td>
          </tr>
        `;
      })
      .join('');
  }

  function renderDashboard() {
    const admin = isAdminRole(currentUser.role);
    const printerMap = new Map(queueState.printers.map((p) => [p.id, p.name]));

    const activeJobs = queueState.jobs.filter((j) =>
      ['uploading', 'queued', 'scheduled', 'printing'].includes(j.status)
    );

    const overdueJobs = queueState.jobs.filter(
      (j) =>
        (j.userId === currentUser.uid || admin) &&
        j.status === 'printing' &&
        j.booking?.endTimeMs &&
        Date.now() >= j.booking.endTimeMs
    );

    // Privacy: students see ONLY their own uploaded print history; admins see all history.
    const historyJobs = [...queueState.jobs]
      .filter((j) => admin || j.userId === currentUser.uid)
      .sort((a, b) => b.createdAtMs - a.createdAtMs);

    const displayedJobs = activeTab === 'history' ? historyJobs : activeJobs;
    const schedulableJobs = queueState.jobs.filter(
      (j) => (j.userId === currentUser.uid || admin) && j.status === 'queued'
    );

    root.innerHTML = `
      <header class="topbar">
        <div class="brand">
          <div class="brand-mark">3D</div>
          <div>
            <h1>3D-Print Queue &amp; Scheduler</h1>
            <small>${activeJobs.length} active job${activeJobs.length === 1 ? '' : 's'} · ${queueState.printers.length} printers</small>
          </div>
          ${ENV.DEMO_MODE ? '<span class="badge badge-demo">Demo Mode</span>' : '<span class="badge badge-online">Live Firebase</span>'}
        </div>
        <div class="row">
          <span class="muted">${escapeHtml(currentUser.displayName)} (${escapeHtml(currentUser.email)}) · <strong>${escapeHtml(currentUser.role)}</strong></span>
          <button id="btn-signout" class="btn-secondary btn-sm">Sign Out</button>
        </div>
      </header>

      <main class="container">
        ${banner ? `<div class="alert alert-${banner.type}">${escapeHtml(banner.text)}</div>` : ''}
        ${overdueJobs
          .map(
            (j) => `
       <div class="alert alert-info row" style="justify-content: space-between;">
         <span><strong>Time's up:</strong> "${escapeHtml(j.title)}" has passed its estimated finish time. Is it done?</span>
         <button type="button" class="btn-primary btn-sm btn-status" data-job-id="${escapeHtml(j.id)}" data-status="completed">Mark Done</button>
       </div>
     `
       )
       .join('')}

        <section class="card">
          <h2>Printers</h2>
          <div class="grid-3">
            ${queueState.printers
              .map(
                (p) => `
              <div class="printer-card">
                <div class="printer-card-top">
                  <strong>${escapeHtml(p.name)}</strong>
                  <span class="badge badge-${escapeHtml(p.status)}">${escapeHtml(p.status)}</span>
                </div>
                <div class="printer-meta">${escapeHtml(p.location || 'Makerspace')}</div>
                <div class="printer-meta">Materials: ${escapeHtml((p.materialTypes || []).join(', '))}</div>
                <div class="printer-meta">Volume: ${escapeHtml(p.buildVolume || 'Standard')}</div>
                ${admin ? `
                  <div class="row" style="margin-top: 10px;">
                    <select class="printer-status-select" data-printer-id="${escapeHtml(p.id)}" aria-label="Status for ${escapeHtml(p.name)}">
                      ${['online', 'printing', 'maintenance', 'offline']
                        .map((s) => `<option value="${s}" ${p.status === s ? 'selected' : ''}>${s}</option>`)
                        .join('')}
                    </select>
                  </div>
                ` : ''}
              </div>
            `
              )
              .join('')}
          </div>
        </section>

        <div class="grid-2">
          <section class="card">
            <h2>1. Submit 3D Print File</h2>
            <p class="muted" style="margin-top: -6px;">Uploads large files (<code>.stl</code>, <code>.3mf</code>, <code>.obj</code>, <code>.gcode</code>, up to 250 MB) via Cloud Storage and adds your job to the queue.</p>
            <form id="upload-form">
              <label for="job-title">Job Title</label>
              <input id="job-title" type="text" required placeholder="e.g. Rover Wheel Hub v2" />

              <div class="row">
                <div style="flex: 1; min-width: 120px;">
                  <label for="job-material">Material</label>
                  <select id="job-material">
                    <option value="PLA">PLA</option>
                    <option value="PETG">PETG</option>
                    <option value="ABS">ABS</option>
                    <option value="TPU">TPU</option>
                  </select>
                </div>
                <div style="flex: 1; min-width: 120px;">
                  <label for="job-duration">Est. Minutes</label>
                  <input id="job-duration" type="number" min="15" max="720" value="60" required />
                </div>
              </div>

              <label for="job-file">3D Model File</label>
              <input id="job-file" type="file" accept=".stl,.3mf,.obj,.gcode" required />

              ${isUploading ? `
                <div class="progress-track"><div class="progress-bar" style="width:${uploadProgress}%"></div></div>
                <div class="muted" style="margin-top: 4px;">Uploading: ${uploadProgress}%</div>
              ` : ''}

              <div style="margin-top: 14px;">
                <button type="submit" class="btn-primary" ${isUploading ? 'disabled' : ''}>Upload &amp; Join Queue</button>
              </div>
            </form>
          </section>

          <section class="card">
            <h2>2. Schedule Print Slot</h2>
            <p class="muted" style="margin-top: -6px;">Calls the transactional <code>createBooking</code> Cloud Function. Overlapping slots are automatically shifted forward with a 15-minute cooldown buffer.</p>
            <form id="booking-form">
              <label for="book-job">Queued Job</label>
              <select id="book-job" ${schedulableJobs.length === 0 ? 'disabled' : ''}>
                ${schedulableJobs.length === 0
                  ? '<option value="">No queued jobs available</option>'
                  : schedulableJobs
                      .map(
                        (j) => `<option value="${escapeHtml(j.id)}">${escapeHtml(j.title)} (${j.estimatedMinutes} min · ${escapeHtml(j.material)})</option>`
                      )
                      .join('')}
              </select>

              <label for="book-printer">Target Printer</label>
              <select id="book-printer">
                ${queueState.printers
                  .map((p) => `<option value="${escapeHtml(p.id)}">${escapeHtml(p.name)} (${escapeHtml(p.status)})</option>`)
                  .join('')}
              </select>

              <label for="book-start">Requested Start Time</label>
              <input id="book-start" type="datetime-local" value="${defaultSlotInputValue()}" required />

              <div style="margin-top: 14px;">
                <button type="submit" class="btn-primary" ${schedulableJobs.length === 0 ? 'disabled' : ''}>Book Slot (Auto-Resolve Conflicts)</button>
              </div>
            </form>
          </section>
        </div>

        <section class="card">
          <div class="row" style="justify-content: space-between; margin-bottom: 12px;">
            <h2 style="margin: 0;">${activeTab === 'history' ? (admin ? 'All Print History' : 'My Prints (History)') : 'Live Print Queue'}</h2>
            <div class="row">
              <button type="button" id="tab-queue" class="${activeTab === 'queue' ? 'btn-primary' : 'btn-secondary'} btn-sm">Live Queue (${activeJobs.length})</button>
              <button type="button" id="tab-history" class="${activeTab === 'history' ? 'btn-primary' : 'btn-secondary'} btn-sm">${admin ? 'All History' : 'My Prints'} (${historyJobs.length})</button>
            </div>
          </div>
          <div class="table-wrap">
            <table>
              <thead>
                <tr>
                  <th>Job</th>
                  <th>Student</th>
                  <th>Printer</th>
                  <th>${activeTab === 'history' ? 'Slot / Uploaded' : 'Scheduled Slot'}</th>
                  <th>Status</th>
                  <th>Actions</th>
                </tr>
              </thead>
              <tbody>
                ${renderJobRows(displayedJobs, printerMap, admin)}
              </tbody>
            </table>
          </div>
        </section>

        ${admin ? `
          <section class="card">
            <h2>Automated Conflict Resolution Log</h2>
            ${queueState.auditLogs.length === 0
              ? '<p class="muted">No conflict events recorded yet. Try marking a printer with scheduled jobs as "maintenance" above.</p>'
              : queueState.auditLogs
                  .map(
                    (log) => `
                  <div class="log-item">
                    <strong>${escapeHtml(log.action)}</strong> — ${escapeHtml(log.summary || '')}
                    <div class="muted">${escapeHtml(log.actorId)} · ${new Date(log.timestampMs).toLocaleTimeString()}</div>
                  </div>
                `
                  )
                  .join('')}
          </section>
        ` : ''}
      </main>
    `;

    root.querySelector('#btn-signout').addEventListener('click', () => signOut());
    root.querySelector('#tab-queue').addEventListener('click', () => {
      activeTab = 'queue';
      render();
    });
    root.querySelector('#tab-history').addEventListener('click', () => {
      activeTab = 'history';
      render();
    });

    root.querySelectorAll('.printer-status-select').forEach((sel) => {
      sel.addEventListener('change', async (e) => {
        const printerId = e.target.dataset.printerId;
        const status = e.target.value;
        try {
          await setPrinterStatus(printerId, status);
          setBanner('info', `Updated printer status to "${status}". Any affected bookings were checked for failover.`);
        } catch (err) {
          setBanner('error', err.message);
        }
      });
    });

    root.querySelector('#upload-form').addEventListener('submit', async (e) => {
      e.preventDefault();
      const title = root.querySelector('#job-title').value;
      const material = root.querySelector('#job-material').value;
      const estimatedMinutes = root.querySelector('#job-duration').value;
      const file = root.querySelector('#job-file').files?.[0];

      try {
        isUploading = true;
        uploadProgress = 0;
        render();
        await submitPrintJob({
          user: currentUser,
          title,
          material,
          estimatedMinutes,
          file,
          onProgress: (pct) => {
            uploadProgress = pct;
            const bar = root.querySelector('.progress-bar');
            if (bar) bar.style.width = `${pct}%`;
          },
        });
        isUploading = false;
        setBanner('ok', 'File uploaded and added to the live queue.');
      } catch (err) {
        isUploading = false;
        setBanner('error', err.message);
      }
    });

    root.querySelector('#booking-form').addEventListener('submit', async (e) => {
      e.preventDefault();
      const jobId = root.querySelector('#book-job').value;
      const printerId = root.querySelector('#book-printer').value;
      const startVal = root.querySelector('#book-start').value;
      const job = queueState.jobs.find((j) => j.id === jobId);
      if (!job) return;

      try {
        const res = await requestBooking({
          jobId,
          printerId,
          startTimeMs: new Date(startVal).getTime(),
          durationMinutes: job.estimatedMinutes,
          autoResolve: true,
        });
        if (res.status === 'auto_resolved') {
          setBanner('info', `Conflict resolved automatically: ${res.note}`);
        } else {
          setBanner('ok', 'Time slot confirmed without conflicts.');
        }
      } catch (err) {
        setBanner('error', err.message);
      }
    });

    root.querySelectorAll('.btn-status').forEach((btn) => {
      btn.addEventListener('click', async () => {
        try {
          await updateJobStatus(btn.dataset.jobId, btn.dataset.status);
        } catch (err) {
          setBanner('error', err.message);
        }
      });
    });

    root.querySelectorAll('.btn-cancel').forEach((btn) => {
      btn.addEventListener('click', async () => {
        try {
          await cancelBooking(btn.dataset.jobId);
          setBanner('info', 'Print job cancelled and slot released.');
        } catch (err) {
          setBanner('error', err.message);
        }
      });
    });
  }

  function render() {
    if (!currentUser) {
      renderAuthView();
    } else {
      renderDashboard();
    }
  }

  subscribeAuth((user) => {
    currentUser = user;
    if (user && !unsubQueue) {
      unsubQueue = subscribeQueueState((nextState) => {
        queueState = nextState;
        render();
      });
    } else if (!user && unsubQueue) {
      unsubQueue();
      unsubQueue = null;
    }
    render();
  });
}