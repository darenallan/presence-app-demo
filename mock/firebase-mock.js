// ─── Démo : remplace Firebase Auth (aucune connexion à un vrai projet Firebase) ───
// Expose la même petite API « compat » que les interfaces utilisent : initializeApp, auth().
(function () {
  const app = location.pathname.includes('/portail') ? 'portal' : 'admin';
  const SESSION_KEY = `presence-demo-session-${app}`;
  const listeners = [];

  function makeUser(email) {
    return {
      email,
      uid: `demo-${email}`,
      getIdToken: async () => `demo-token:${email}`,
    };
  }

  const stored = sessionStorage.getItem(SESSION_KEY);
  let currentUser = stored ? makeUser(stored) : null;

  function notify() {
    listeners.forEach((cb) => setTimeout(() => cb(currentUser), 0));
  }

  function knownAccount(email) {
    const db = window.PresenceDemo.load();
    if (email === window.PresenceDemo.accounts.admin.email) return true;
    return db.employees.some((e) => e.email === email && e.active);
  }

  const auth = {
    get currentUser() {
      return currentUser;
    },
    onAuthStateChanged(cb) {
      listeners.push(cb);
      setTimeout(() => cb(currentUser), 0);
      return () => {};
    },
    async signInWithEmailAndPassword(email, password) {
      email = String(email || '').trim().toLowerCase();
      if (!email || !password) throw { code: 'auth/invalid-credential' };
      if (!knownAccount(email)) throw { code: 'auth/invalid-credential' };
      // Démo : tout mot de passe non vide est accepté pour un compte fictif.
      currentUser = makeUser(email);
      sessionStorage.setItem(SESSION_KEY, email);
      notify();
      return { user: currentUser };
    },
    async signOut() {
      currentUser = null;
      sessionStorage.removeItem(SESSION_KEY);
      notify();
    },
  };

  window.firebase = {
    initializeApp() {
      return {};
    },
    auth() {
      return auth;
    },
  };
})();
