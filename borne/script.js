// ─── Kiosk Scanner — Presence App ────────────────────────

const API_BASE = window.location.origin;
let html5QrCode = null;
let resetTimeout = null;

// ─── Clock ───────────────────────────────────────────────
function updateClock() {
  const now = new Date();
  document.getElementById('clock').textContent = now.toLocaleTimeString('fr-FR', {
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
  });
}
setInterval(updateClock, 1000);
updateClock();

// ─── View Management ─────────────────────────────────────
function showView(viewId) {
  document.querySelectorAll('.view').forEach((v) => v.classList.remove('active'));
  document.getElementById(viewId).classList.add('active');
}

// ─── QR Scanner Init ─────────────────────────────────────
async function initScanner() {
  try {
    html5QrCode = new Html5Qrcode('qr-reader');

    await html5QrCode.start(
      { facingMode: 'environment' },
      {
        fps: 10,
        qrbox: { width: 220, height: 220 },
        aspectRatio: 1,
      },
      onScanSuccess,
      () => {} // Ignore scan failures (no QR in view)
    );
  } catch (err) {
    console.warn('Camera not available:', err);
    document.querySelector('.scanner-hint').textContent =
      'Caméra non disponible — utilisez la saisie manuelle ci-dessous';
  }
}

// ─── Process Scan ────────────────────────────────────────
let isProcessing = false;

async function onScanSuccess(decodedText) {
  if (isProcessing) return;
  isProcessing = true;

  // Pause scanner
  if (html5QrCode) {
    try {
      await html5QrCode.pause(true);
    } catch (e) {
      // Ignore
    }
  }

  await sendScan(decodedText, 'QR');
}

async function sendScan(token, method) {
  try {
    const response = await fetch(`${API_BASE}/api/scan`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ token, method }),
    });

    const data = await response.json();

    if (data.success) {
      showResult(data);
    } else {
      showError(data.error || 'Erreur inconnue');
    }
  } catch (error) {
    showError('Erreur de connexion au serveur');
  }
}

// ─── Show Result ─────────────────────────────────────────
function showResult(data) {
  const isCheckIn = data.type === 'CHECK_IN';

  // Update result card
  const card = document.getElementById('result-card');
  card.className = `result-card ${isCheckIn ? '' : 'checkout'}`;

  // Icon
  const iconEl = document.getElementById('result-icon');
  iconEl.className = `result-icon ${isCheckIn ? 'checkin-icon' : 'checkout-icon'}`;
  iconEl.innerHTML = isCheckIn
    ? `<svg width="64" height="64" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
         <path d="M15 3h4a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2h-4"/>
         <polyline points="10 17 15 12 10 7"/>
         <line x1="15" y1="12" x2="3" y2="12"/>
       </svg>`
    : `<svg width="64" height="64" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
         <path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4"/>
         <polyline points="16 17 21 12 16 7"/>
         <line x1="21" y1="12" x2="9" y2="12"/>
       </svg>`;

  // Text
  document.getElementById('result-name').textContent = data.employee;

  const typeEl = document.getElementById('result-type');
  typeEl.textContent = isCheckIn ? '✓ Arrivée enregistrée' : '⇠ Départ enregistré';
  typeEl.className = `result-type ${isCheckIn ? 'checkin' : 'checkout'}`;

  document.getElementById('result-time').textContent = data.time;

  showView('result-view');
  startAutoReset('countdown');
}

// ─── Show Error ──────────────────────────────────────────
function showError(message) {
  document.getElementById('error-message').textContent = 'Erreur';
  document.getElementById('error-detail').textContent = message;

  showView('error-view');
  startAutoReset('error-countdown');
}

// ─── Auto Reset ──────────────────────────────────────────
function startAutoReset(countdownId) {
  let seconds = 5;
  const el = document.getElementById(countdownId);
  el.textContent = seconds;

  if (resetTimeout) clearInterval(resetTimeout);

  resetTimeout = setInterval(() => {
    seconds--;
    el.textContent = seconds;
    if (seconds <= 0) {
      clearInterval(resetTimeout);
      resetToScanner();
    }
  }, 1000);
}

async function resetToScanner() {
  isProcessing = false;
  document.getElementById('manual-token').value = '';
  showView('scanner-view');

  // Resume scanner
  if (html5QrCode) {
    try {
      await html5QrCode.resume();
    } catch (e) {
      // If resume fails, reinitialize
      try {
        await html5QrCode.stop();
      } catch (_) {}
      await initScanner();
    }
  }
}

// ─── Manual Form ─────────────────────────────────────────
document.getElementById('manual-form').addEventListener('submit', async (e) => {
  e.preventDefault();
  const token = document.getElementById('manual-token').value.trim();
  if (!token) return;

  isProcessing = true;
  if (html5QrCode) {
    try {
      await html5QrCode.pause(true);
    } catch (_) {}
  }

  await sendScan(token, 'MANUAL');
});

// ─── Init ────────────────────────────────────────────────
document.addEventListener('DOMContentLoaded', () => {
  initScanner();
});
