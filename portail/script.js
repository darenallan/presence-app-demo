// ─── Collaborator Portal — Presence App ──────────────────

const API_BASE = window.location.origin;
let authToken = null;
let employeeProfile = null;

// ─── Firebase Config ─────────────────────────────────────
// Copying the same config used in the admin dashboard
const firebaseConfig = {}; // démo : aucun projet Firebase réel

firebase.initializeApp(firebaseConfig);
const auth = firebase.auth();

// ─── Auth State ──────────────────────────────────────────
auth.onAuthStateChanged(async (user) => {
  if (user) {
    authToken = await user.getIdToken();
    try {
      await loadProfile();
    } catch (e) {
      if (e.message === 'Aucun compte collaborateur associé') {
        document.body.innerHTML = '<div style="display:flex; justify-content:center; align-items:center; height:100vh; flex-direction:column;"><h2>Accès Refusé</h2><p>Le portail est réservé aux collaborateurs.</p><button onclick="window.close()" style="margin-top:20px; padding: 10px 20px; cursor:pointer;">Fermer la page</button></div>';
      } else {
        auth.signOut();
      }
    }
  } else {
    authToken = null;
    employeeProfile = null;
    stopAutoGeoDetection();
    showLogin();
  }
});

function showLogin() {
  document.getElementById('login-screen').hidden = false;
  document.getElementById('password-screen').hidden = true;
  document.getElementById('dashboard').hidden = true;
}

function showPasswordScreen() {
  document.getElementById('login-screen').hidden = true;
  document.getElementById('password-screen').hidden = false;
  document.getElementById('dashboard').hidden = true;
}

function showDashboard() {
  document.getElementById('login-screen').hidden = true;
  document.getElementById('password-screen').hidden = true;
  document.getElementById('dashboard').hidden = false;
  
  if (employeeProfile) {
    document.getElementById('sidebar-user-name').textContent = employeeProfile.firstName;
  }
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

// ─── First Login Password Change ─────────────────────────
document.getElementById('password-form').addEventListener('submit', async (e) => {
  e.preventDefault();
  const newPassword = document.getElementById('new-password').value;
  const confirmPassword = document.getElementById('confirm-password').value;
  const errorEl = document.getElementById('password-error');
  const btn = document.getElementById('password-btn');

  errorEl.hidden = true;

  if (newPassword !== confirmPassword) {
    errorEl.textContent = 'Les mots de passe ne correspondent pas';
    errorEl.hidden = false;
    return;
  }

  btn.disabled = true;

  try {
    const res = await apiFetch('/api/portal/me/password', {
      method: 'POST',
      body: JSON.stringify({ newPassword }),
    });
    
    if (res.ok) {
      showToast('Mot de passe mis à jour avec succès', 'success');
      // Re-authenticate to refresh token and claims
      const email = auth.currentUser.email;
      await auth.signInWithEmailAndPassword(email, newPassword);
      
      // Force reload profile and dashboard since onAuthStateChanged might not fire
      await loadProfile();
      
      // Reset button
      btn.disabled = false;
    } else {
      const data = await res.json();
      throw new Error(data.error);
    }
  } catch (error) {
    errorEl.textContent = error.message || 'Erreur lors de la mise à jour';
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
    auth.signOut();
    throw new Error('Session expirée');
  }

  return response;
}

// ─── Load Profile ────────────────────────────────────────
async function loadProfile() {
  const res = await apiFetch('/api/portal/me');
  const data = await res.json();
  
  if (!data.success) {
    throw new Error(data.error);
  }
  
  employeeProfile = data.data;
  
  if (employeeProfile.firstLogin) {
    showPasswordScreen();
  } else {
    showDashboard();
    loadToday();
    loadSummary();
    loadOfficeLocations();
  }
}

// ─── Navigation ──────────────────────────────────────────
document.querySelectorAll('.nav-item[data-tab]').forEach((btn) => {
  btn.addEventListener('click', () => {
    const tab = btn.dataset.tab;

    document.querySelectorAll('.nav-item').forEach((n) => n.classList.remove('active'));
    btn.classList.add('active');

    document.querySelectorAll('.tab-panel').forEach((p) => p.classList.remove('active'));
    document.getElementById(`tab-${tab}`).classList.add('active');

    const titles = {
      today: "Aujourd'hui",
      history: 'Historique',
      absences: 'Mes Absences',
    };
    document.getElementById('page-title').textContent = titles[tab];

    if (tab === 'today') {
      loadToday();
      loadSummary();
    }
    if (tab === 'history') initHistoryDates();
    if (tab === 'absences') loadAbsences();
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
const METHOD_LABELS = { QR: 'QR Code', NFC: 'NFC', MANUAL: 'Manuel', EUFY: 'Serrure', GEO: 'Géolocalisation' };

async function loadToday() {
  try {
    const res = await apiFetch('/api/portal/attendance/today');
    const { data } = await res.json();

    document.getElementById('today-status').textContent = data.status === 'PRESENT' ? 'Présent' : data.status === 'ABSENT' ? 'Absent' : 'Parti';
    
    const iconWrapper = document.getElementById('status-icon');
    iconWrapper.className = `stat-icon ${data.status.toLowerCase()}`;
    
    document.getElementById('today-hours').textContent = data.hoursWorked > 0 ? data.hoursWorked + 'h' : '0h';

    document.getElementById('page-subtitle').textContent = new Date().toLocaleDateString('fr-FR', {
      weekday: 'long', year: 'numeric', month: 'long', day: 'numeric',
    });

    const tbody = document.getElementById('today-tbody');
    if (data.scans.length === 0) {
      tbody.innerHTML = '<tr><td colspan="3" style="text-align: center; color: var(--text-muted)">Aucun pointage aujourd\'hui</td></tr>';
      return;
    }
    
    tbody.innerHTML = data.scans.map(scan => `
        <tr>
          <td>
            <span class="badge ${scan.type === 'CHECK_IN' ? 'present' : 'departed'}">
              <span class="badge-dot"></span>
              ${scan.type === 'CHECK_IN' ? 'Arrivée' : 'Départ'}
            </span>
          </td>
          <td>${new Date(scan.time).toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' })}</td>
          <td>${METHOD_LABELS[scan.method] || scan.method}</td>
        </tr>`
    ).join('');
  } catch (error) {
    showToast('Erreur de chargement', 'error');
  }
}

async function loadSummary() {
  try {
    const res = await apiFetch('/api/portal/attendance/summary');
    const { data } = await res.json();
    
    document.getElementById('month-hours').textContent = data.totalHours + 'h';
    document.getElementById('month-lates').textContent = data.lateArrivals;
  } catch (error) {
    console.error('Summary error', error);
  }
}

// ─── GEOLOCATION CHECK-IN ────────────────────────────────
let officeLocations = [];
let geoWatchId = null;
let geoInsideZone = false;
let geoScanInFlight = false;

function haversineMeters(lat1, lon1, lat2, lon2) {
  const R = 6371000;
  const toRad = (d) => (d * Math.PI) / 180;
  const dLat = toRad(lat2 - lat1);
  const dLon = toRad(lon2 - lon1);
  const a = Math.sin(dLat / 2) ** 2 + Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLon / 2) ** 2;
  return R * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
}

function nearestOfficeLocation(lat, lng) {
  let nearest = null;
  for (const loc of officeLocations) {
    const distance = haversineMeters(lat, lng, loc.latitude, loc.longitude);
    if (!nearest || distance < nearest.distance) nearest = { location: loc, distance };
  }
  return nearest;
}

async function loadOfficeLocations() {
  try {
    const res = await apiFetch('/api/portal/locations');
    const { data } = await res.json();
    officeLocations = data;

    const autoEnabled = localStorage.getItem('geoAutoEnabled') === 'true';
    if (autoEnabled) startAutoGeoDetection();
  } catch (error) {
    console.error('Load office locations error', error);
  }
}

function setGeoStatus(text, kind) {
  const el = document.getElementById('geo-status-text');
  el.textContent = text;
  el.className = kind ? `geo-${kind}` : '';
}

async function submitGeoScan(latitude, longitude) {
  if (geoScanInFlight) return;
  geoScanInFlight = true;
  try {
    const res = await apiFetch('/api/portal/attendance/geo-scan', {
      method: 'POST',
      body: JSON.stringify({ latitude, longitude }),
    });
    const data = await res.json();

    if (data.success) {
      setGeoStatus(
        `${data.type === 'CHECK_IN' ? 'Arrivée' : 'Départ'} enregistré à ${data.time} — ${data.location} (${data.distanceMeters}m)`,
        'ok'
      );
      showToast(`Pointage enregistré : ${data.type === 'CHECK_IN' ? 'Arrivée' : 'Départ'}`, 'success');
      loadToday();
      loadSummary();
    } else {
      setGeoStatus(data.error || 'Erreur de pointage', 'error');
    }
    return data;
  } catch (error) {
    setGeoStatus('Erreur serveur lors du pointage', 'error');
  } finally {
    geoScanInFlight = false;
  }
}

document.getElementById('geo-scan-btn').addEventListener('click', () => {
  if (!navigator.geolocation) {
    setGeoStatus('Géolocalisation non supportée par ce navigateur', 'error');
    return;
  }

  setGeoStatus('Localisation en cours…');
  navigator.geolocation.getCurrentPosition(
    (position) => {
      const { latitude, longitude } = position.coords;
      submitGeoScan(latitude, longitude);
    },
    () => setGeoStatus("Impossible d'accéder à votre position. Vérifiez les autorisations.", 'error'),
    { enableHighAccuracy: true, timeout: 15000 }
  );
});

const geoAutoSwitch = document.getElementById('geo-auto-switch');
geoAutoSwitch.addEventListener('click', () => {
  if (geoAutoSwitch.classList.contains('active')) {
    stopAutoGeoDetection();
  } else {
    startAutoGeoDetection();
  }
});

function startAutoGeoDetection() {
  if (!navigator.geolocation) {
    setGeoStatus('Géolocalisation non supportée par ce navigateur', 'error');
    return;
  }
  if (geoWatchId !== null) return;

  geoAutoSwitch.classList.add('active');
  localStorage.setItem('geoAutoEnabled', 'true');
  geoInsideZone = false;
  setGeoStatus('Détection automatique active — restez sur cette page.');

  geoWatchId = navigator.geolocation.watchPosition(
    (position) => {
      const { latitude, longitude } = position.coords;
      const nearest = nearestOfficeLocation(latitude, longitude);
      if (!nearest) return;

      const isInside = nearest.distance <= nearest.location.radiusMeters;

      if (isInside && !geoInsideZone) {
        geoInsideZone = true;
        submitGeoScan(latitude, longitude);
      } else if (!isInside && geoInsideZone) {
        geoInsideZone = false;
        submitGeoScan(latitude, longitude);
      } else if (!geoScanInFlight) {
        setGeoStatus(
          isInside
            ? `Dans la zone de "${nearest.location.name}" (${Math.round(nearest.distance)}m)`
            : `Hors zone — ${Math.round(nearest.distance)}m de "${nearest.location.name}"`
        );
      }
    },
    () => setGeoStatus("Impossible d'accéder à votre position. Vérifiez les autorisations.", 'error'),
    { enableHighAccuracy: true, maximumAge: 15000, timeout: 20000 }
  );
}

function stopAutoGeoDetection() {
  if (geoWatchId !== null) {
    navigator.geolocation.clearWatch(geoWatchId);
    geoWatchId = null;
  }
  geoInsideZone = false;
  geoAutoSwitch?.classList.remove('active');
  localStorage.setItem('geoAutoEnabled', 'false');
}

// ─── HISTORY ─────────────────────────────────────────────
function initHistoryDates() {
  const today = new Date();
  const startOfMonth = new Date(today.getFullYear(), today.getMonth(), 1);
  
  if (!document.getElementById('history-from').value) {
    document.getElementById('history-from').value = startOfMonth.toISOString().split('T')[0];
    document.getElementById('history-to').value = today.toISOString().split('T')[0];
    loadHistory();
  }
}

document.getElementById('load-history-btn').addEventListener('click', loadHistory);

async function loadHistory() {
  const from = document.getElementById('history-from').value;
  const to = document.getElementById('history-to').value;

  if (!from || !to) {
    showToast('Sélectionnez les dates', 'error');
    return;
  }

  try {
    const res = await apiFetch(`/api/portal/attendance/history?from=${from}&to=${to}`);
    const { data } = await res.json();

    const tbody = document.getElementById('history-tbody');
    if (data.length === 0) {
      tbody.innerHTML = '<tr><td colspan="5" style="text-align: center; color: var(--text-muted)">Aucun historique pour cette période</td></tr>';
      return;
    }
    
    tbody.innerHTML = data.map(r => `
        <tr>
          <td>${new Date(r.date).toLocaleDateString('fr-FR', { weekday: 'short', day: '2-digit', month: 'short' })}</td>
          <td>${r.firstCheckIn ? new Date(r.firstCheckIn).toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' }) : '—'}</td>
          <td>${r.lastCheckOut ? new Date(r.lastCheckOut).toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' }) : '—'}</td>
          <td>${r.hoursWorked}h</td>
          <td>
            ${r.isLate ? '<span class="badge departed"><span class="badge-dot"></span>En retard</span>' : '<span class="badge present"><span class="badge-dot"></span>À l\'heure</span>'}
          </td>
        </tr>`
    ).join('');
  } catch (error) {
    showToast('Erreur de chargement', 'error');
  }
}

// ─── ABSENCES ────────────────────────────────────────────
async function loadAbsences() {
  try {
    const res = await apiFetch('/api/portal/absences');
    const { data } = await res.json();

    const tbody = document.getElementById('absences-tbody');
    if (data.length === 0) {
      tbody.innerHTML = '<tr><td colspan="5" style="text-align: center; color: var(--text-muted)">Aucune demande d\'absence</td></tr>';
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
            <strong>${typeLabels[a.type] || a.type}</strong>
            ${a.reason ? `<div style="font-size: 0.8rem; color: var(--text-muted)">${a.reason}</div>` : ''}
          </td>
          <td>
            ${new Date(a.startDate).toLocaleDateString('fr-FR')} - ${new Date(a.endDate).toLocaleDateString('fr-FR')}
          </td>
          <td>${new Date(a.createdAt).toLocaleDateString('fr-FR')}</td>
          <td>
            <span class="status-badge status-${a.status}">
              ${statusLabels[a.status]}
            </span>
            ${a.adminComment ? `<div class="admin-comment">"${a.adminComment}"</div>` : ''}
          </td>
          <td>
            ${a.status === 'PENDING' ? `
              <button class="btn-icon" onclick="cancelAbsence('${a.id}')" title="Annuler la demande" style="color: var(--error)">
                <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
                  <path d="M18 6 6 18M6 6l12 12" />
                </svg>
              </button>
            ` : '—'}
          </td>
        </tr>`
    ).join('');
  } catch (error) {
    showToast('Erreur de chargement', 'error');
  }
}

document.getElementById('new-absence-form').addEventListener('submit', async (e) => {
  e.preventDefault();
  
  const payload = {
    type: document.getElementById('absence-type').value,
    reason: document.getElementById('absence-reason').value,
    startDate: document.getElementById('absence-start').value,
    endDate: document.getElementById('absence-end').value,
  };
  
  try {
    const res = await apiFetch('/api/portal/absences', {
      method: 'POST',
      body: JSON.stringify(payload)
    });
    
    if (res.ok) {
      showToast('Demande envoyée avec succès', 'success');
      e.target.reset();
      loadAbsences();
    } else {
      const data = await res.json();
      showToast(data.error || 'Erreur lors de la demande', 'error');
    }
  } catch (error) {
    showToast('Erreur serveur', 'error');
  }
});

window.cancelAbsence = async function(id) {
  if (!confirm('Voulez-vous vraiment annuler cette demande ?')) return;
  
  try {
    const res = await apiFetch(`/api/portal/absences/${id}`, {
      method: 'DELETE'
    });
    
    if (res.ok) {
      showToast('Demande annulée', 'success');
      loadAbsences();
    } else {
      showToast('Erreur lors de l\'annulation', 'error');
    }
  } catch (error) {
    showToast('Erreur serveur', 'error');
  }
}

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
