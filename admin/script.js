// ─── Admin Dashboard — Presence App ──────────────────────

const API_BASE = window.location.origin;
let authToken = null;

// ─── Firebase Config ─────────────────────────────────────
// Replace with your Firebase project config from the Firebase Console
const firebaseConfig = {}; // démo : aucun projet Firebase réel

firebase.initializeApp(firebaseConfig);
const auth = firebase.auth();

// ─── Auth State ──────────────────────────────────────────
auth.onAuthStateChanged(async (user) => {
  if (user) {
    authToken = await user.getIdToken();
    showDashboard();
    loadToday();
  } else {
    authToken = null;
    showLogin();
  }
});

function showLogin() {
  document.getElementById('login-screen').hidden = false;
  document.getElementById('dashboard').hidden = true;
  const btn = document.getElementById('login-btn');
  if (btn) btn.disabled = false;
}

function showDashboard() {
  document.getElementById('login-screen').hidden = true;
  document.getElementById('dashboard').hidden = false;
}

// ─── Login ───────────────────────────────────────────────
document.getElementById('login-form').addEventListener('submit', async (e) => {
  e.preventDefault();
  const email = document.getElementById('login-email').value;
  const password = document.getElementById('login-password').value;
  const errorEl = document.getElementById('login-error');
  const btn = document.getElementById('login-btn');

  btn.disabled = true;
  errorEl.hidden = true;

  try {
    await auth.signInWithEmailAndPassword(email, password);
  } catch (error) {
    errorEl.textContent = getFirebaseErrorMessage(error.code);
    errorEl.hidden = false;
    btn.disabled = false;
  }
});

document.getElementById('logout-btn').addEventListener('click', () => {
  auth.signOut();
});

function getFirebaseErrorMessage(code) {
  const messages = {
    'auth/user-not-found': 'Aucun compte trouvé avec cet email',
    'auth/wrong-password': 'Mot de passe incorrect',
    'auth/invalid-email': 'Email invalide',
    'auth/too-many-requests': 'Trop de tentatives, réessayez plus tard',
    'auth/invalid-credential': 'Email ou mot de passe incorrect',
  };
  return messages[code] || 'Erreur de connexion';
}

// ─── API Helper ──────────────────────────────────────────
async function apiFetch(url, options = {}) {
  // Refresh token if needed
  if (auth.currentUser) {
    authToken = await auth.currentUser.getIdToken();
  }

  const response = await fetch(`${API_BASE}${url}`, {
    ...options,
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${authToken}`,
      ...options.headers,
    },
  });

  if (!response.ok && response.status === 401) {
    // auth.signOut(); // Temporarily disabled for debugging
    console.error('Got 401 from backend! URL:', url, 'Token starts with:', authToken ? authToken.substring(0, 15) : 'null');
    throw new Error('Session expirée (401)');
  }

  return response;
}

// ─── Navigation ──────────────────────────────────────────
const DAY_NAMES = ['Dimanche', 'Lundi', 'Mardi', 'Mercredi', 'Jeudi', 'Vendredi', 'Samedi'];

document.querySelectorAll('.nav-item[data-tab]').forEach((btn) => {
  btn.addEventListener('click', () => {
    const tab = btn.dataset.tab;

    // Update nav
    document.querySelectorAll('.nav-item').forEach((n) => n.classList.remove('active'));
    btn.classList.add('active');

    // Update panels
    document.querySelectorAll('.tab-panel').forEach((p) => p.classList.remove('active'));
    document.getElementById(`tab-${tab}`).classList.add('active');

    // Update title
    const titles = {
      today: "Aujourd'hui",
      employees: 'Collaborateurs',
      report: 'Rapports',
      schedule: 'Horaires de travail',
      absences: 'Demandes d\'absence',
      locations: 'Lieux de pointage (GPS)',
    };
    document.getElementById('page-title').textContent = titles[tab];

    // Load tab data
    if (tab === 'today') loadToday();
    if (tab === 'employees') loadEmployees();
    if (tab === 'report') initReportDates();
    if (tab === 'schedule') loadSchedule();
    if (tab === 'absences') loadAbsences();
    if (tab === 'locations') loadLocations();
  });
});

// Mobile logout button
const mobileLogoutBtn = document.getElementById('mobile-logout-btn');
if (mobileLogoutBtn) {
  mobileLogoutBtn.addEventListener('click', () => {
    auth.signOut();
  });
}

// ─── TODAY ───────────────────────────────────────────────
async function loadToday() {
  try {
    const res = await apiFetch('/api/admin/today');
    const { data } = await res.json();

    // Update stats
    const present = data.filter((e) => e.status === 'PRESENT').length;
    const absent = data.filter((e) => e.status === 'ABSENT').length;
    const departed = data.filter((e) => e.status === 'PARTI').length;

    document.getElementById('stat-present').textContent = present;
    document.getElementById('stat-absent').textContent = absent;
    document.getElementById('stat-departed').textContent = departed;
    document.getElementById('stat-total').textContent = data.length;

    // Update subtitle
    document.getElementById('page-subtitle').textContent = new Date().toLocaleDateString('fr-FR', {
      weekday: 'long',
      year: 'numeric',
      month: 'long',
      day: 'numeric',
    });

    // Update table
    const tbody = document.getElementById('today-tbody');
    tbody.innerHTML = data
      .map(
        (emp) => `
        <tr>
          <td><strong>${emp.lastName}</strong> ${emp.firstName}</td>
          <td>${emp.department || '—'}</td>
          <td>
            <span class="badge ${emp.status === 'PRESENT' ? 'present' : emp.status === 'ABSENT' ? 'absent' : 'departed'}">
              <span class="badge-dot"></span>
              ${emp.status === 'PRESENT' ? 'Présent' : emp.status === 'ABSENT' ? 'Absent' : 'Parti'}
            </span>
          </td>
          <td>${emp.firstCheckIn ? new Date(emp.firstCheckIn).toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' }) : '—'}</td>
          <td>${emp.hoursWorked > 0 ? emp.hoursWorked + 'h' : '—'}</td>
        </tr>`
      )
      .join('');
  } catch (error) {
    console.error('Load today error:', error);
    showToast('Erreur de chargement', 'error');
  }
}

// ─── EMPLOYEES ───────────────────────────────────────────
async function loadEmployees() {
  try {
    const res = await apiFetch('/api/admin/employees');
    const { data } = await res.json();

    const tbody = document.getElementById('employees-tbody');
    tbody.innerHTML = data
      .map(
        (emp) => `
        <tr>
          <td><strong>${emp.lastName}</strong> ${emp.firstName}</td>
          <td>${emp.email}</td>
          <td>${emp.department || '—'}</td>
          <td>
            <span class="badge ${emp.active ? 'active' : 'inactive'}">
              <span class="badge-dot"></span>
              ${emp.active ? 'Actif' : 'Inactif'}
            </span>
          </td>
          <td>
            <div style="display: flex; gap: 4px;">
              <button class="btn-icon" onclick="showQR('${emp.id}', '${emp.lastName} ${emp.firstName}')" title="Badge QR">
                <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
                  <rect x="2" y="2" width="8" height="8" rx="1" /><rect x="14" y="2" width="8" height="8" rx="1" />
                  <rect x="2" y="14" width="8" height="8" rx="1" /><rect x="14" y="14" width="4" height="4" />
                </svg>
              </button>
              <button class="btn-icon" onclick="toggleEmployee('${emp.id}', ${emp.active})" title="${emp.active ? 'Désactiver' : 'Activer'}">
                <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
                  ${emp.active
                    ? '<path d="M18.36 6.64a9 9 0 1 1-12.73 0" /><line x1="12" y1="2" x2="12" y2="12" />'
                    : '<path d="M22 11.08V12a10 10 0 1 1-5.93-9.14" /><polyline points="22 4 12 14.01 9 11.01" />'}
                </svg>
              </button>
            </div>
          </td>
        </tr>`
      )
      .join('');
  } catch (error) {
    console.error('Load employees error:', error);
    showToast('Erreur de chargement', 'error');
  }
}

// ─── ADD EMPLOYEE ────────────────────────────────────────
const addModal = document.getElementById('add-employee-modal');
document.getElementById('add-employee-btn').addEventListener('click', () => {
  addModal.hidden = false;
});
document.getElementById('modal-close').addEventListener('click', () => {
  addModal.hidden = true;
});
document.getElementById('modal-cancel').addEventListener('click', () => {
  addModal.hidden = true;
});
addModal.querySelector('.modal-backdrop').addEventListener('click', () => {
  addModal.hidden = true;
});

document.getElementById('add-employee-form').addEventListener('submit', async (e) => {
  e.preventDefault();

  const body = {
    firstName: document.getElementById('emp-firstName').value,
    lastName: document.getElementById('emp-lastName').value,
    email: document.getElementById('emp-email').value,
    department: document.getElementById('emp-department').value || null,
    eufyUsername: document.getElementById('emp-eufyUsername')?.value || null,
  };

  try {
    const res = await apiFetch('/api/admin/employees', {
      method: 'POST',
      body: JSON.stringify(body),
    });

    const data = await res.json();
    if (data.success) {
      addModal.hidden = true;
      e.target.reset();
      loadEmployees();
      showToast('Collaborateur ajouté avec succès', 'success');
      
      // Alert admin with the temporary credentials
      alert(`Compte collaborateur créé avec succès !\n\nEmail: ${data.credentials.email}\nMot de passe temporaire: ${data.credentials.tempPassword}\n\n${data.credentials.message}`);
    } else {
      showToast(data.error || 'Erreur', 'error');
    }
  } catch (error) {
    showToast('Erreur de création', 'error');
  }
});

// ─── TOGGLE EMPLOYEE ─────────────────────────────────────
async function toggleEmployee(id, currentActive) {
  try {
    await apiFetch(`/api/admin/employees/${id}`, {
      method: 'PATCH',
      body: JSON.stringify({ active: !currentActive }),
    });
    loadEmployees();
    showToast(currentActive ? 'Collaborateur désactivé' : 'Collaborateur réactivé', 'success');
  } catch (error) {
    showToast('Erreur de mise à jour', 'error');
  }
}

// ─── QR CODE ─────────────────────────────────────────────
const qrModal = document.getElementById('qr-modal');
document.getElementById('qr-modal-close').addEventListener('click', () => {
  qrModal.hidden = true;
});
qrModal.querySelector('.modal-backdrop').addEventListener('click', () => {
  qrModal.hidden = true;
});

function showQR(employeeId, name) {
  const imgUrl = window.demoQrUrl(employeeId);

  document.getElementById('qr-image').src = imgUrl;
  document.getElementById('qr-employee-name').textContent = name;
  document.getElementById('qr-modal-title').textContent = `Badge QR — ${name}`;

  const downloadLink = document.getElementById('qr-download');
  downloadLink.href = imgUrl;
  downloadLink.download = `badge-qr-${name.replace(/\s+/g, '-')}.png`;

  qrModal.hidden = false;
}

// ─── REPORTS ─────────────────────────────────────────────
function initReportDates() {
  const today = new Date();
  const weekAgo = new Date();
  weekAgo.setDate(weekAgo.getDate() - 7);

  document.getElementById('report-from').value = weekAgo.toISOString().split('T')[0];
  document.getElementById('report-to').value = today.toISOString().split('T')[0];
}

document.getElementById('generate-report-btn').addEventListener('click', loadReport);

async function loadReport() {
  const from = document.getElementById('report-from').value;
  const to = document.getElementById('report-to').value;

  if (!from || !to) {
    showToast('Sélectionnez les dates', 'error');
    return;
  }

  try {
    const res = await apiFetch(`/api/admin/report?from=${from}&to=${to}`);
    const { data } = await res.json();

    const tbody = document.getElementById('report-tbody');
    tbody.innerHTML = data
      .map(
        (r) => `
        <tr>
          <td><strong>${r.lastName}</strong> ${r.firstName}</td>
          <td>${r.department || '—'}</td>
          <td>${r.totalHours}h</td>
          <td>${r.daysPresent} / ${r.totalWorkDays}</td>
          <td>${r.daysAbsent}</td>
          <td>${r.lateArrivals}</td>
        </tr>`
      )
      .join('');
  } catch (error) {
    showToast('Erreur de chargement du rapport', 'error');
  }
}

document.getElementById('export-xlsx-btn').addEventListener('click', async () => {
  const from = document.getElementById('report-from').value;
  const to = document.getElementById('report-to').value;

  if (!from || !to) {
    showToast('Sélectionnez les dates', 'error');
    return;
  }

  try {
    if (auth.currentUser) {
      authToken = await auth.currentUser.getIdToken();
    }

    const res = await fetch(
      `${API_BASE}/api/admin/report?from=${from}&to=${to}&format=xlsx`,
      { headers: { Authorization: `Bearer ${authToken}` } }
    );

    const blob = await res.blob();
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `rapport-presence-${from}-${to}.csv`;
    a.click();
    URL.revokeObjectURL(url);

    showToast('Rapport Excel téléchargé', 'success');
  } catch (error) {
    showToast('Erreur d\'export', 'error');
  }
});

// ─── SCHEDULE ────────────────────────────────────────────
async function loadSchedule() {
  try {
    const res = await apiFetch('/api/admin/schedule');
    const { data } = await res.json();

    const grid = document.getElementById('schedule-grid');
    const scheduleMap = {};
    data.forEach((s) => { scheduleMap[s.dayOfWeek] = s; });

    grid.innerHTML = DAY_NAMES.map((name, i) => {
      const s = scheduleMap[i] || { startTime: '09:00', endTime: '18:00', isWorkDay: i > 0 && i < 6 };
      const isWeekend = !s.isWorkDay;

      return `
        <div class="schedule-row ${isWeekend ? 'weekend' : ''}" data-day="${i}">
          <span class="schedule-day">${name}</span>
          <input type="time" class="schedule-start" value="${s.startTime}" ${isWeekend ? 'disabled' : ''} />
          <span class="schedule-label">à</span>
          <input type="time" class="schedule-end" value="${s.endTime}" ${isWeekend ? 'disabled' : ''} />
          <div class="toggle ${s.isWorkDay ? 'active' : ''}" onclick="toggleWorkDay(this, ${i})"></div>
        </div>`;
    }).join('');
  } catch (error) {
    showToast('Erreur de chargement des horaires', 'error');
  }
}

function toggleWorkDay(el, dayIndex) {
  el.classList.toggle('active');
  const row = el.closest('.schedule-row');
  const isWorkDay = el.classList.contains('active');

  row.classList.toggle('weekend', !isWorkDay);
  row.querySelectorAll('input').forEach((input) => {
    input.disabled = !isWorkDay;
  });
}

document.getElementById('save-schedule-btn').addEventListener('click', async () => {
  const rows = document.querySelectorAll('.schedule-row');
  const schedules = Array.from(rows).map((row) => ({
    dayOfWeek: parseInt(row.dataset.day),
    startTime: row.querySelector('.schedule-start').value,
    endTime: row.querySelector('.schedule-end').value,
    isWorkDay: row.querySelector('.toggle').classList.contains('active'),
  }));

  try {
    await apiFetch('/api/admin/schedule', {
      method: 'PUT',
      body: JSON.stringify(schedules),
    });
    showToast('Horaires enregistrés', 'success');
  } catch (error) {
    showToast('Erreur de sauvegarde', 'error');
  }
});

// ─── OFFICE LOCATIONS (Geolocation check-in) ─────────────
async function loadLocations() {
  try {
    const res = await apiFetch('/api/admin/locations');
    const { data } = await res.json();

    const tbody = document.getElementById('locations-tbody');
    if (data.length === 0) {
      tbody.innerHTML = '<tr><td colspan="5" style="text-align: center; color: var(--text-muted)">Aucun lieu configuré</td></tr>';
      return;
    }

    tbody.innerHTML = data
      .map(
        (loc) => `
        <tr>
          <td><strong>${loc.name}</strong></td>
          <td>${loc.latitude.toFixed(5)}, ${loc.longitude.toFixed(5)}</td>
          <td>${loc.radiusMeters} m</td>
          <td>
            <span class="badge ${loc.active ? 'active' : 'inactive'}">
              <span class="badge-dot"></span>
              ${loc.active ? 'Actif' : 'Inactif'}
            </span>
          </td>
          <td>
            <div style="display: flex; gap: 4px;">
              <button class="btn-icon" onclick='openLocationModal(${JSON.stringify(loc)})' title="Modifier">
                <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
                  <path d="M11 4H4a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-7" />
                  <path d="M18.5 2.5a2.121 2.121 0 0 1 3 3L12 15l-4 1 1-4 9.5-9.5z" />
                </svg>
              </button>
              <button class="btn-icon" onclick="toggleLocation('${loc.id}', ${loc.active})" title="${loc.active ? 'Désactiver' : 'Activer'}">
                <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
                  ${loc.active
                    ? '<path d="M18.36 6.64a9 9 0 1 1-12.73 0" /><line x1="12" y1="2" x2="12" y2="12" />'
                    : '<path d="M22 11.08V12a10 10 0 1 1-5.93-9.14" /><polyline points="22 4 12 14.01 9 11.01" />'}
                </svg>
              </button>
              <button class="btn-icon" onclick="deleteLocation('${loc.id}')" title="Supprimer" style="color: var(--error)">
                <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
                  <polyline points="3 6 5 6 21 6" /><path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6m3 0V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2" />
                </svg>
              </button>
            </div>
          </td>
        </tr>`
      )
      .join('');
  } catch (error) {
    showToast('Erreur de chargement des lieux', 'error');
  }
}

const locationModal = document.getElementById('location-modal');
const locationForm = document.getElementById('location-form');

document.getElementById('add-location-btn').addEventListener('click', () => openLocationModal());
document.getElementById('location-modal-close').addEventListener('click', () => { locationModal.hidden = true; });
document.getElementById('location-modal-cancel').addEventListener('click', () => { locationModal.hidden = true; });
locationModal.querySelector('.modal-backdrop').addEventListener('click', () => { locationModal.hidden = true; });

function openLocationModal(loc) {
  document.getElementById('location-modal-title').textContent = loc ? 'Modifier le lieu' : 'Ajouter un lieu de pointage';
  document.getElementById('loc-id').value = loc ? loc.id : '';
  document.getElementById('loc-name').value = loc ? loc.name : '';
  document.getElementById('loc-latitude').value = loc ? loc.latitude : '';
  document.getElementById('loc-longitude').value = loc ? loc.longitude : '';
  document.getElementById('loc-radius').value = loc ? loc.radiusMeters : 150;
  locationModal.hidden = false;
}
window.openLocationModal = openLocationModal;

document.getElementById('use-current-position-btn').addEventListener('click', () => {
  if (!navigator.geolocation) {
    showToast('Géolocalisation non supportée par ce navigateur', 'error');
    return;
  }
  navigator.geolocation.getCurrentPosition(
    (position) => {
      document.getElementById('loc-latitude').value = position.coords.latitude;
      document.getElementById('loc-longitude').value = position.coords.longitude;
      showToast('Position actuelle récupérée', 'success');
    },
    () => showToast('Impossible de récupérer votre position', 'error'),
    { enableHighAccuracy: true, timeout: 10000 }
  );
});

locationForm.addEventListener('submit', async (e) => {
  e.preventDefault();

  const id = document.getElementById('loc-id').value;
  const body = {
    name: document.getElementById('loc-name').value,
    latitude: parseFloat(document.getElementById('loc-latitude').value),
    longitude: parseFloat(document.getElementById('loc-longitude').value),
    radiusMeters: parseInt(document.getElementById('loc-radius').value, 10),
  };

  try {
    const res = await apiFetch(id ? `/api/admin/locations/${id}` : '/api/admin/locations', {
      method: id ? 'PATCH' : 'POST',
      body: JSON.stringify(body),
    });

    const data = await res.json();
    if (data.success) {
      locationModal.hidden = true;
      loadLocations();
      showToast(id ? 'Lieu mis à jour' : 'Lieu ajouté', 'success');
    } else {
      showToast(data.error || 'Erreur', 'error');
    }
  } catch (error) {
    showToast('Erreur de sauvegarde', 'error');
  }
});

window.toggleLocation = async function (id, currentActive) {
  try {
    await apiFetch(`/api/admin/locations/${id}`, {
      method: 'PATCH',
      body: JSON.stringify({ active: !currentActive }),
    });
    loadLocations();
    showToast(currentActive ? 'Lieu désactivé' : 'Lieu réactivé', 'success');
  } catch (error) {
    showToast('Erreur de mise à jour', 'error');
  }
};

window.deleteLocation = async function (id) {
  if (!confirm('Supprimer définitivement ce lieu de pointage ?')) return;

  try {
    const res = await apiFetch(`/api/admin/locations/${id}`, { method: 'DELETE' });
    if (res.ok) {
      loadLocations();
      showToast('Lieu supprimé', 'success');
    } else {
      const data = await res.json();
      showToast(data.error || 'Erreur lors de la suppression', 'error');
    }
  } catch (error) {
    showToast('Erreur serveur', 'error');
  }
};

// ─── Toast ───────────────────────────────────────────────
function showToast(message, type = 'success') {
  const existing = document.querySelector('.toast');
  if (existing) existing.remove();

  const toast = document.createElement('div');
  toast.className = `toast ${type}`;
  toast.innerHTML = `
    ${type === 'success' ? '✓' : '✕'}
    <span>${message}</span>
  `;
  document.body.appendChild(toast);

  setTimeout(() => toast.remove(), 3000);
}

// ─── ABSENCES ────────────────────────────────────────────
async function loadAbsences() {
  const statusFilter = document.getElementById('filter-status').value;
  const url = statusFilter ? `/api/admin/absences?status=${statusFilter}` : '/api/admin/absences';

  try {
    const res = await apiFetch(url);
    const { data } = await res.json();

    const tbody = document.getElementById('admin-absences-tbody');
    if (data.length === 0) {
      tbody.innerHTML = '<tr><td colspan="6" style="text-align: center; color: var(--text-muted)">Aucune demande trouvée</td></tr>';
      return;
    }

    const typeLabels = {
      'CONGE_ANNUEL': 'Congé Annuel',
      'CONGE_MALADIE': 'Congé Maladie',
      'CONGE_SANS_SOLDE': 'Sans Solde',
      'CONGE_FAMILIAL': 'Familial',
      'AUTRE': 'Autre'
    };

    const statusLabels = {
      'PENDING': 'En attente',
      'APPROVED': 'Approuvée',
      'REJECTED': 'Refusée'
    };

    tbody.innerHTML = data.map(a => `
        <tr>
          <td>
            <strong>${a.employee.lastName} ${a.employee.firstName}</strong><br>
            <span style="font-size: 0.8rem; color: var(--text-muted)">${a.employee.department || '—'}</span>
          </td>
          <td>
            <strong>${typeLabels[a.type] || a.type}</strong>
            ${a.reason ? `<div style="font-size: 0.8rem; color: var(--text-muted)">${a.reason}</div>` : ''}
          </td>
          <td>${new Date(a.startDate).toLocaleDateString('fr-FR')} - ${new Date(a.endDate).toLocaleDateString('fr-FR')}</td>
          <td>${new Date(a.createdAt).toLocaleDateString('fr-FR')}</td>
          <td>
            <span class="badge ${a.status === 'APPROVED' ? 'present' : a.status === 'REJECTED' ? 'absent' : 'departed'}">
              <span class="badge-dot"></span>${statusLabels[a.status]}
            </span>
            ${a.adminComment ? `<div style="font-size: 0.8rem; font-style: italic; color: var(--text-muted); margin-top: 4px">"${a.adminComment}"</div>` : ''}
          </td>
          <td>
            ${a.status === 'PENDING' ? `
              <div style="display: flex; gap: 4px;">
                <button class="btn-icon" onclick="reviewAbsence('${a.id}', 'APPROVED')" title="Approuver" style="color: var(--success)">
                  <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
                    <polyline points="20 6 9 17 4 12" />
                  </svg>
                </button>
                <button class="btn-icon" onclick="reviewAbsence('${a.id}', 'REJECTED')" title="Refuser" style="color: var(--error)">
                  <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
                    <path d="M18 6 6 18M6 6l12 12" />
                  </svg>
                </button>
              </div>
            ` : '—'}
          </td>
        </tr>`
    ).join('');
  } catch (error) {
    showToast('Erreur de chargement des absences', 'error');
  }
}

window.reviewAbsence = async function(id, status) {
  const adminComment = prompt('Commentaire (optionnel) :');
  if (adminComment === null) return; // cancelled

  try {
    const res = await apiFetch(`/api/admin/absences/${id}`, {
      method: 'PATCH',
      body: JSON.stringify({ status, adminComment })
    });

    if (res.ok) {
      showToast(status === 'APPROVED' ? 'Demande approuvée' : 'Demande refusée', 'success');
      loadAbsences();
    } else {
      const data = await res.json();
      showToast(data.error || 'Erreur lors du traitement', 'error');
    }
  } catch (error) {
    showToast('Erreur serveur', 'error');
  }
}

// ─── Init Report Dates ───────────────────────────────────
// Removed synchronous initReportDates() call to prevent unauthenticated fetches on page load.
// It will be called when the 'report' tab is clicked.
