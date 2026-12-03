// ─── Démo : bandeau, comptes pré-remplis, boutons « Simuler un pointage » ───
// Chargé après le script de chaque interface : utilise ses fonctions globales (sendScan, submitGeoScan)
// sans les modifier.
(function () {
  const app = location.pathname.includes('/portail') ? 'portal' : location.pathname.includes('/borne') ? 'kiosk' : 'admin';
  const HOME = new URL('../', location.href).href; // accueil de la démo

  function el(tag, attrs = {}, text) {
    const e = document.createElement(tag);
    Object.entries(attrs).forEach(([k, v]) => e.setAttribute(k, v));
    if (text) e.textContent = text;
    return e;
  }

  // ─── Bandeau discret ─────────────────────────────────────
  function banner() {
    const style = el('style');
    style.textContent = `
      .demo-pill { position: fixed; left: 50%; transform: translateX(-50%); bottom: 10px; z-index: 9999;
        display: flex; align-items: center; gap: 10px; padding: 6px 12px; border-radius: 999px;
        background: rgba(17, 24, 39, .88); color: #f9fafb; font: 500 12px/1.2 system-ui, sans-serif;
        box-shadow: 0 4px 16px rgba(0,0,0,.25); white-space: nowrap; }
      .demo-pill a, .demo-pill button { color: #a5b4fc; background: none; border: 0; padding: 0;
        font: inherit; cursor: pointer; text-decoration: underline; }
      @media (max-width: 768px) { .demo-pill { bottom: auto; top: 6px; font-size: 11px; padding: 4px 10px; } }
      .demo-note { margin: 12px 0 0; padding: 10px 12px; border-radius: 10px; background: #eef2ff; color: #3730a3;
        font: 13px/1.4 system-ui, sans-serif; }
      .demo-sim { margin-top: 18px; display: flex; gap: 8px; flex-wrap: wrap; justify-content: center; }
      .demo-sim select { padding: 10px 12px; border-radius: 10px; border: 1px solid #c7d2fe; font-size: 15px; max-width: 100%; }
      .demo-sim button { padding: 10px 16px; border-radius: 10px; border: 0; background: #4f46e5; color: #fff;
        font-weight: 600; font-size: 15px; cursor: pointer; }
    `;
    document.head.appendChild(style);

    const pill = el('div', { class: 'demo-pill', role: 'note' });
    pill.appendChild(el('span', {}, 'Démo — données fictives'));
    const home = el('a', { href: HOME }, 'Accueil');
    const reset = el('button', { type: 'button' }, 'Réinitialiser');
    reset.addEventListener('click', () => {
      window.PresenceDemo.reset();
      location.reload();
    });
    pill.append(home, reset);
    document.body.appendChild(pill);
  }

  // ─── Connexion : compte de démonstration déjà rempli ─────
  function prefillLogin() {
    const email = document.getElementById('login-email');
    const password = document.getElementById('login-password');
    const form = document.getElementById('login-form');
    if (!email || !password || !form) return;
    const account = app === 'portal' ? window.PresenceDemo.accounts.collaborator : window.PresenceDemo.accounts.admin;
    email.value = account.email;
    password.value = account.password;
    form.appendChild(el('p', { class: 'demo-note' }, 'Compte de démonstration déjà rempli : cliquez sur « Se connecter ».'));
  }

  // ─── Borne : simuler le scan d'un badge ──────────────────
  function kioskSimulator() {
    const manual = document.getElementById('manual-form');
    if (!manual) return;
    const db = window.PresenceDemo.load();
    const box = el('div', { class: 'demo-sim' });
    const select = el('select', { 'aria-label': 'Collaborateur' });
    db.employees.forEach((e) => {
      const opt = el('option', { value: e.qrToken }, `${e.firstName} ${e.lastName}${e.active ? '' : ' (désactivé)'}`);
      select.appendChild(opt);
    });
    const btn = el('button', { type: 'button' }, 'Simuler un pointage');
    btn.addEventListener('click', async () => {
      if (typeof isProcessing !== 'undefined' && isProcessing) return; // eslint-disable-line no-undef
      isProcessing = true; // eslint-disable-line no-undef
      if (typeof html5QrCode !== 'undefined' && html5QrCode) {
        try {
          await html5QrCode.pause(true); // eslint-disable-line no-undef
        } catch (_) {}
      }
      sendScan(select.value, 'QR'); // eslint-disable-line no-undef
    });
    box.append(select, btn);
    manual.insertAdjacentElement('afterend', box);
    const hint = document.querySelector('.scanner-hint');
    if (hint) hint.textContent = 'Scannez un badge de la démo, ou simulez un pointage ci-dessous';
  }

  // ─── Portail : simuler un pointage GPS au siège fictif ───
  function portalSimulator() {
    const geoBtn = document.getElementById('geo-scan-btn');
    if (!geoBtn) return;
    const btn = el('button', { type: 'button', class: 'btn btn-primary' }, 'Simuler un pointage (au siège)');
    btn.addEventListener('click', () => {
      const site = window.PresenceDemo.load().locations.find((l) => l.active);
      if (!site) return;
      submitGeoScan(site.latitude + 0.0002, site.longitude + 0.0001); // ≈ 25 m du siège fictif  // eslint-disable-line no-undef
    });
    geoBtn.insertAdjacentElement('afterend', btn);
  }

  function init() {
    banner();
    if (app === 'kiosk') kioskSimulator();
    else prefillLogin();
    if (app === 'portal') portalSimulator();
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
  else init();
})();
