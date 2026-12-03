// ─── Démo Presence App — données 100 % fictives ─────────────
// Entreprise, collaborateurs, lieux et pointages inventés. Générés dans le navigateur à la première visite,
// puis gardés dans localStorage (bouton « Réinitialiser » dans le bandeau de démo).
(function () {
  const STORAGE_KEY = 'presence-demo-v1';

  const COMPANY = 'Atelier Kanga (entreprise fictive)';

  const PEOPLE = [
    ['Aminata', 'Kaboré', 'Comptabilité'],
    ['Issouf', 'Sawadogo', 'Logistique'],
    ['Mariam', 'Compaoré', 'Ressources humaines'],
    ['Boris', 'Zongo', 'Informatique'],
    ['Salif', 'Traoré', 'Ventes'],
    ['Rasmata', 'Ilboudo', 'Ventes'],
    ['Jean-Marc', 'Somé', 'Logistique'],
    ['Fatou', 'Diallo', 'Comptabilité'],
    ['Ibrahim', 'Ouattara', 'Informatique'],
  ];

  // Générateur pseudo-aléatoire à graine fixe : mêmes données à chaque réinitialisation.
  function rng(seed) {
    let s = seed >>> 0;
    return () => {
      s = (s * 1664525 + 1013904223) >>> 0;
      return s / 4294967296;
    };
  }

  const pad = (n) => String(n).padStart(2, '0');
  const ymd = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
  const at = (day, h, m) => new Date(day.getFullYear(), day.getMonth(), day.getDate(), h, m, 0, 0);

  function seed() {
    const rand = rng(2026);
    const now = new Date();
    const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());

    const employees = PEOPLE.map(([firstName, lastName, department], i) => {
      const id = `emp-${pad(i + 1)}`;
      const slug = `${firstName}.${lastName}`.toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '');
      return {
        id,
        firstName,
        lastName,
        email: `${slug}@atelier-kanga.test`,
        department,
        qrToken: `DEMO-${id}`,
        active: i !== 8, // un collaborateur désactivé, pour montrer l'option
        role: 'COLLABORATOR',
        firebaseUid: `demo-uid-${id}`,
        eufyUsername: null,
        firstLogin: false,
        createdAt: new Date(today.getTime() - 120 * 86400000).toISOString(),
      };
    });

    const schedules = [0, 1, 2, 3, 4, 5, 6].map((dayOfWeek) => ({
      id: `sched-${dayOfWeek}`,
      dayOfWeek,
      startTime: '08:00',
      endTime: '17:30',
      isWorkDay: dayOfWeek >= 1 && dayOfWeek <= 5,
    }));

    const locations = [
      {
        id: 'loc-1',
        name: 'Siège — Ouaga 2000 (fictif)',
        latitude: 12.3392,
        longitude: -1.5085,
        radiusMeters: 150,
        active: true,
        createdAt: new Date(today.getTime() - 90 * 86400000).toISOString(),
      },
      {
        id: 'loc-2',
        name: 'Entrepôt — Kossodo (fictif)',
        latitude: 12.4105,
        longitude: -1.4722,
        radiusMeters: 200,
        active: true,
        createdAt: new Date(today.getTime() - 60 * 86400000).toISOString(),
      },
    ];

    // Pointages des 35 derniers jours ouvrés (hors aujourd'hui).
    const scans = [];
    const methods = ['QR', 'QR', 'QR', 'GEO', 'MANUAL'];
    for (let back = 35; back >= 1; back--) {
      const day = new Date(today.getTime() - back * 86400000);
      const dow = day.getDay();
      if (dow === 0 || dow === 6) continue;
      employees.forEach((emp) => {
        if (!emp.active && back < 20) return;
        if (rand() < 0.08) return; // absence ponctuelle
        const inMin = 7 * 60 + 40 + Math.floor(rand() * 45); // 07:40 → 08:25
        const outMin = 17 * 60 + Math.floor(rand() * 70); // 17:00 → 18:10
        const method = methods[Math.floor(rand() * methods.length)];
        scans.push({ employeeId: emp.id, type: 'CHECK_IN', method, scannedAt: at(day, Math.floor(inMin / 60), inMin % 60).toISOString() });
        scans.push({ employeeId: emp.id, type: 'CHECK_OUT', method, scannedAt: at(day, Math.floor(outMin / 60), outMin % 60).toISOString() });
      });
    }

    // Aujourd'hui : quelques arrivées déjà passées (selon l'heure de la visite), un départ, des absents.
    const nowMin = now.getHours() * 60 + now.getMinutes();
    if (today.getDay() !== 0 && today.getDay() !== 6) {
      const arrivals = [
        ['emp-01', 7 * 60 + 52],
        ['emp-02', 8 * 60 + 3],
        ['emp-04', 7 * 60 + 47],
        ['emp-05', 8 * 60 + 18],
        ['emp-07', 7 * 60 + 58],
      ];
      arrivals.forEach(([employeeId, min]) => {
        if (min > nowMin) return;
        scans.push({ employeeId, type: 'CHECK_IN', method: 'QR', scannedAt: at(today, Math.floor(min / 60), min % 60).toISOString() });
      });
      const leave = 12 * 60 + 10;
      if (nowMin > leave && nowMin > 8 * 60 + 3) {
        scans.push({ employeeId: 'emp-02', type: 'CHECK_OUT', method: 'QR', scannedAt: at(today, 12, 10).toISOString() });
      }
    }

    const inDays = (n) => ymd(new Date(today.getTime() + n * 86400000));
    const absences = [
      {
        id: 'abs-1',
        employeeId: 'emp-03',
        type: 'CONGE_ANNUEL',
        startDate: new Date(inDays(10)).toISOString(),
        endDate: new Date(inDays(14)).toISOString(),
        reason: 'Congés annuels (exemple)',
        status: 'PENDING',
        adminComment: null,
        reviewedAt: null,
        createdAt: new Date(today.getTime() - 2 * 86400000).toISOString(),
      },
      {
        id: 'abs-2',
        employeeId: 'emp-06',
        type: 'CONGE_MALADIE',
        startDate: new Date(inDays(-6)).toISOString(),
        endDate: new Date(inDays(-5)).toISOString(),
        reason: 'Certificat médical fourni (exemple)',
        status: 'APPROVED',
        adminComment: 'Bon rétablissement',
        reviewedAt: new Date(today.getTime() - 6 * 86400000).toISOString(),
        createdAt: new Date(today.getTime() - 7 * 86400000).toISOString(),
      },
      {
        id: 'abs-3',
        employeeId: 'emp-01',
        type: 'CONGE_FAMILIAL',
        startDate: new Date(inDays(3)).toISOString(),
        endDate: new Date(inDays(3)).toISOString(),
        reason: 'Événement familial (exemple)',
        status: 'PENDING',
        adminComment: null,
        reviewedAt: null,
        createdAt: new Date(today.getTime() - 86400000).toISOString(),
      },
    ];

    return { version: 1, createdOn: ymd(today), nextEmployee: PEOPLE.length + 1, employees, scans, schedules, locations, absences };
  }

  function load() {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (raw) {
        const db = JSON.parse(raw);
        // Données d'un autre jour : on régénère pour garder une démo « vivante ».
        if (db.version === 1 && db.createdOn === ymd(new Date())) return db;
      }
    } catch (_) {}
    const db = seed();
    save(db);
    return db;
  }

  function save(db) {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(db));
  }

  function reset() {
    localStorage.removeItem(STORAGE_KEY);
    sessionStorage.clear();
  }

  window.PresenceDemo = {
    COMPANY,
    accounts: {
      admin: { email: 'admin@atelier-kanga.test', password: 'demo1234', name: 'Administrateur démo' },
      collaborator: { email: 'aminata.kabore@atelier-kanga.test', password: 'demo1234' },
    },
    load,
    save,
    reset,
  };
})();
