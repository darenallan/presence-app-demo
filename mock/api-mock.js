// ─── Démo : fausse API dans le navigateur ───────────────────
// Reproduit les réponses de src/routes/*.js (mêmes champs, mêmes messages d'erreur) à partir des données
// fictives de data.js. Seules les URL contenant /api/ sont interceptées ; le reste passe normalement.
(function () {
  const MOCK_BASE = new URL('.', document.currentScript.src);
  const realFetch = window.fetch.bind(window);
  const D = () => window.PresenceDemo.load();
  const save = (db) => window.PresenceDemo.save(db);

  window.demoQrUrl = (employeeId) => new URL(`qr/${employeeId}.png`, MOCK_BASE).href;

  // ─── Helpers ────────────────────────────────────────────
  const json = (body, status = 200) =>
    new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });
  const fail = (error, status = 400) => json({ success: false, error }, status);
  const startOfDay = (d) => new Date(d.getFullYear(), d.getMonth(), d.getDate());
  const dayKey = (iso) => new Date(iso).toISOString().split('T')[0];
  const round2 = (n) => Math.round(n * 100) / 100;

  function scansOf(db, employeeId, from, to) {
    return db.scans
      .filter((s) => s.employeeId === employeeId)
      .filter((s) => {
        const t = new Date(s.scannedAt);
        return t >= from && t <= to;
      })
      .sort((a, b) => new Date(a.scannedAt) - new Date(b.scannedAt));
  }

  function pairHours(scans) {
    let h = 0;
    for (let i = 0; i < scans.length - 1; i += 2) {
      const a = scans[i];
      const b = scans[i + 1];
      if (a.type === 'CHECK_IN' && b && b.type === 'CHECK_OUT') {
        h += (new Date(b.scannedAt) - new Date(a.scannedAt)) / 3600000;
      }
    }
    return h;
  }

  function isLate(db, firstScan) {
    if (!firstScan || firstScan.type !== 'CHECK_IN') return false;
    const t = new Date(firstScan.scannedAt);
    const sched = db.schedules.find((s) => s.dayOfWeek === t.getDay());
    if (!sched || !sched.isWorkDay || !sched.startTime) return false;
    const [h, m] = sched.startTime.split(':').map(Number);
    return t.getHours() > h || (t.getHours() === h && t.getMinutes() > m);
  }

  function groupByDay(scans) {
    const by = {};
    scans.forEach((s) => {
      const k = dayKey(s.scannedAt);
      (by[k] = by[k] || []).push(s);
    });
    return by;
  }

  function workDaysBetween(db, from, to) {
    let n = 0;
    const c = new Date(from);
    while (c <= to) {
      const sched = db.schedules.find((s) => s.dayOfWeek === c.getDay());
      if (sched && sched.isWorkDay) n++;
      c.setDate(c.getDate() + 1);
    }
    return n;
  }

  function haversine(lat1, lon1, lat2, lon2) {
    const R = 6371000;
    const toRad = (x) => (x * Math.PI) / 180;
    const dLat = toRad(lat2 - lat1);
    const dLon = toRad(lon2 - lon1);
    const a = Math.sin(dLat / 2) ** 2 + Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLon / 2) ** 2;
    return 2 * R * Math.asin(Math.sqrt(a));
  }

  function createScan(db, emp, method, extra = {}) {
    const now = new Date();
    const today = scansOf(db, emp.id, startOfDay(now), now);
    const last = today[today.length - 1];
    const type = !last || last.type === 'CHECK_OUT' ? 'CHECK_IN' : 'CHECK_OUT';
    const scan = { employeeId: emp.id, type, method, scannedAt: now.toISOString(), ...extra };
    db.scans.push(scan);
    save(db);
    return {
      success: true,
      employee: `${emp.firstName} ${emp.lastName}`,
      type,
      time: now.toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' }),
      scannedAt: scan.scannedAt,
    };
  }

  function caller(init) {
    const headers = new Headers((init && init.headers) || {});
    const auth = headers.get('Authorization') || '';
    const m = auth.match(/demo-token:(.+)$/);
    return m ? m[1] : null;
  }

  const absenceWithEmployee = (db, a, fields) => {
    const e = db.employees.find((x) => x.id === a.employeeId) || {};
    const employee = {};
    fields.forEach((f) => (employee[f] = e[f]));
    return { ...a, employee };
  };

  // ─── Routes ─────────────────────────────────────────────
  async function handle(method, path, query, body, email) {
    const db = D();

    // Borne (sans connexion)
    if (path === '/api/scan' && method === 'POST') {
      if (!body.token) return fail('Token QR manquant');
      const emp = db.employees.find((e) => e.qrToken === body.token);
      if (!emp) return fail('Token QR invalide ou falsifié');
      if (!emp.active) return fail('Compte employé désactivé');
      return json(createScan(db, emp, body.method || 'QR'));
    }

    // ── Administration ──
    if (path.startsWith('/api/admin/')) {
      if (email !== window.PresenceDemo.accounts.admin.email) return fail('Non autorisé', 401);
      const sub = path.slice('/api/admin'.length);

      if (sub === '/today' && method === 'GET') {
        const now = new Date();
        const data = db.employees
          .filter((e) => e.active)
          .sort((a, b) => a.lastName.localeCompare(b.lastName))
          .map((emp) => {
            const scans = scansOf(db, emp.id, startOfDay(now), now);
            const last = scans[scans.length - 1] || null;
            let hours = pairHours(scans);
            if (last && last.type === 'CHECK_IN') hours += (now - new Date(last.scannedAt)) / 3600000;
            return {
              id: emp.id,
              firstName: emp.firstName,
              lastName: emp.lastName,
              department: emp.department,
              status: last ? (last.type === 'CHECK_IN' ? 'PRESENT' : 'PARTI') : 'ABSENT',
              firstCheckIn: scans[0] ? scans[0].scannedAt : null,
              lastScan: last ? { type: last.type, time: last.scannedAt } : null,
              hoursWorked: round2(hours),
              scanCount: scans.length,
            };
          });
        return json({ success: true, data });
      }

      if (sub === '/report' && method === 'GET') {
        const { from, to, format } = query;
        if (!from || !to) return fail('Paramètres "from" et "to" requis (YYYY-MM-DD)');
        const fromDate = new Date(from);
        const toDate = new Date(to);
        toDate.setHours(23, 59, 59, 999);
        const report = db.employees
          .filter((e) => e.active)
          .sort((a, b) => a.lastName.localeCompare(b.lastName))
          .map((emp) => {
            const byDay = groupByDay(scansOf(db, emp.id, fromDate, toDate));
            let totalHours = 0;
            let lateArrivals = 0;
            Object.values(byDay).forEach((s) => {
              totalHours += pairHours(s);
              if (isLate(db, s[0])) lateArrivals++;
            });
            const daysPresent = Object.keys(byDay).length;
            const totalWorkDays = workDaysBetween(db, fromDate, toDate);
            return {
              id: emp.id,
              firstName: emp.firstName,
              lastName: emp.lastName,
              department: emp.department,
              totalHours: round2(totalHours),
              daysPresent,
              daysAbsent: Math.max(0, totalWorkDays - daysPresent),
              lateArrivals,
              totalWorkDays,
            };
          });
        if (format === 'xlsx') {
          // Démo : export CSV (ouvrable dans Excel) au lieu du .xlsx produit par le serveur.
          const head = ['Nom', 'Prénom', 'Département', 'Heures Totales', 'Jours Présent', 'Jours Absent', 'Retards'];
          const rows = report.map((r) => [r.lastName, r.firstName, r.department || '', r.totalHours, r.daysPresent, r.daysAbsent, r.lateArrivals]);
          const csv = '﻿' + [head, ...rows].map((r) => r.map((c) => `"${String(c).replace(/"/g, '""')}"`).join(';')).join('\r\n');
          return new Response(csv, { status: 200, headers: { 'Content-Type': 'text/csv;charset=utf-8' } });
        }
        return json({ success: true, data: report, period: { from, to } });
      }

      if (sub === '/employees' && method === 'GET') {
        const data = [...db.employees]
          .sort((a, b) => a.lastName.localeCompare(b.lastName))
          .map(({ id, firstName, lastName, email: mail, department, active, role, firebaseUid, createdAt }) => ({
            id, firstName, lastName, email: mail, department, active, role, firebaseUid, createdAt,
          }));
        return json({ success: true, data });
      }

      if (sub === '/employees' && method === 'POST') {
        const { firstName, lastName, department } = body;
        const mail = String(body.email || '').trim().toLowerCase();
        if (!firstName || !lastName || !mail) return fail('firstName, lastName et email sont requis');
        if (db.employees.some((e) => e.email === mail)) return fail('Un employé avec cet email existe déjà', 409);
        if (db.nextEmployee > 40) return fail('Démo : 40 collaborateurs maximum', 400);
        const id = `emp-${String(db.nextEmployee++).padStart(2, '0')}`;
        const employee = {
          id, firstName, lastName, email: mail, department: department || null,
          qrToken: `DEMO-${id}`, active: true, role: 'COLLABORATOR', firebaseUid: `demo-uid-${id}`,
          eufyUsername: null, firstLogin: true, createdAt: new Date().toISOString(),
        };
        db.employees.push(employee);
        save(db);
        return json({
          success: true,
          data: employee,
          credentials: {
            email: mail,
            tempPassword: 'demo1234',
            message: 'Démo : ce compte fictif peut se connecter au portail avec ce mot de passe.',
          },
        }, 201);
      }

      let m = sub.match(/^\/employees\/([^/]+)$/);
      if (m && method === 'PATCH') {
        const emp = db.employees.find((e) => e.id === m[1]);
        if (!emp) return fail('Erreur serveur', 500);
        ['firstName', 'lastName', 'email', 'department', 'eufyUsername', 'active'].forEach((k) => {
          if (body[k] !== undefined) emp[k] = body[k];
        });
        save(db);
        return json({ success: true, data: emp });
      }

      if (sub === '/schedule' && method === 'GET') {
        return json({ success: true, data: [...db.schedules].sort((a, b) => a.dayOfWeek - b.dayOfWeek) });
      }
      if (sub === '/schedule' && method === 'PUT') {
        if (!Array.isArray(body)) return fail('Body doit être un tableau de schedules');
        body.forEach((s) => {
          const cur = db.schedules.find((x) => x.dayOfWeek === s.dayOfWeek);
          const next = { startTime: s.startTime, endTime: s.endTime, isWorkDay: s.isWorkDay };
          if (cur) Object.assign(cur, next);
          else db.schedules.push({ id: `sched-${s.dayOfWeek}`, dayOfWeek: s.dayOfWeek, ...next });
        });
        save(db);
        return json({ success: true, data: db.schedules });
      }

      if (sub === '/locations' && method === 'GET') return json({ success: true, data: db.locations });
      if (sub === '/locations' && method === 'POST') {
        const { name, latitude, longitude, radiusMeters } = body;
        if (!name || latitude === undefined || longitude === undefined) return fail('name, latitude et longitude sont requis');
        const lat = Number(latitude);
        const lng = Number(longitude);
        if (Number.isNaN(lat) || lat < -90 || lat > 90 || Number.isNaN(lng) || lng < -180 || lng > 180) {
          return fail('Coordonnées GPS invalides');
        }
        const loc = {
          id: `loc-${Date.now()}`, name, latitude: lat, longitude: lng,
          radiusMeters: radiusMeters !== undefined && radiusMeters !== '' ? Number(radiusMeters) : 150,
          active: true, createdAt: new Date().toISOString(),
        };
        db.locations.push(loc);
        save(db);
        return json({ success: true, data: loc }, 201);
      }
      m = sub.match(/^\/locations\/([^/]+)$/);
      if (m && method === 'PATCH') {
        const loc = db.locations.find((l) => l.id === m[1]);
        if (!loc) return fail('Erreur serveur', 500);
        if (body.name !== undefined) loc.name = body.name;
        ['latitude', 'longitude', 'radiusMeters'].forEach((k) => {
          if (body[k] !== undefined) loc[k] = Number(body[k]);
        });
        if (body.active !== undefined) loc.active = body.active;
        save(db);
        return json({ success: true, data: loc });
      }
      if (m && method === 'DELETE') {
        db.locations = db.locations.filter((l) => l.id !== m[1]);
        save(db);
        return json({ success: true, message: 'Lieu de pointage supprimé' });
      }

      if (sub === '/absences' && method === 'GET') {
        let list = db.absences;
        if (['PENDING', 'APPROVED', 'REJECTED'].includes(query.status)) list = list.filter((a) => a.status === query.status);
        const data = [...list]
          .sort((a, b) => new Date(b.createdAt) - new Date(a.createdAt))
          .map((a) => absenceWithEmployee(db, a, ['id', 'firstName', 'lastName', 'department', 'email']));
        return json({ success: true, data });
      }
      m = sub.match(/^\/absences\/([^/]+)$/);
      if (m && method === 'PATCH') {
        if (!['APPROVED', 'REJECTED'].includes(body.status)) return fail('status doit être APPROVED ou REJECTED');
        const a = db.absences.find((x) => x.id === m[1]);
        if (!a) return fail('Demande introuvable', 404);
        if (a.status !== 'PENDING') return fail('Cette demande a déjà été traitée');
        a.status = body.status;
        a.adminComment = body.adminComment || null;
        a.reviewedAt = new Date().toISOString();
        save(db);
        return json({ success: true, data: absenceWithEmployee(db, a, ['firstName', 'lastName']) });
      }
    }

    // ── Portail collaborateur ──
    if (path.startsWith('/api/portal/')) {
      const emp = db.employees.find((e) => e.email === email);
      if (!email) return fail('Non autorisé', 401);
      if (!emp) return fail('Aucun compte collaborateur associé', 403);
      if (!emp.active) return fail('Compte désactivé', 403);
      const sub = path.slice('/api/portal'.length);

      if (sub === '/locations' && method === 'GET') {
        const data = db.locations
          .filter((l) => l.active)
          .map(({ id, name, latitude, longitude, radiusMeters }) => ({ id, name, latitude, longitude, radiusMeters }));
        return json({ success: true, data });
      }

      if (sub === '/attendance/geo-scan' && method === 'POST') {
        const lat = Number(body.latitude);
        const lng = Number(body.longitude);
        if (Number.isNaN(lat) || Number.isNaN(lng)) return fail('Position GPS invalide');
        const locs = db.locations.filter((l) => l.active);
        if (!locs.length) return fail("Aucun lieu de pointage n'est configuré. Contactez votre administrateur.");
        let nearest = null;
        locs.forEach((l) => {
          const d = haversine(lat, lng, l.latitude, l.longitude);
          if (!nearest || d < nearest.distance) nearest = { location: l, distance: d };
        });
        const distance = Math.round(nearest.distance);
        if (distance > nearest.location.radiusMeters) {
          return fail(`Vous êtes trop loin de "${nearest.location.name}" (${distance}m, rayon autorisé ${nearest.location.radiusMeters}m)`);
        }
        const result = createScan(db, emp, 'GEO', { latitude: lat, longitude: lng, distanceMeters: distance, officeLocationId: nearest.location.id });
        return json({ ...result, location: nearest.location.name, distanceMeters: distance });
      }

      if (sub === '/me' && method === 'GET') {
        const { id, firstName, lastName, department, role, firstLogin, createdAt } = emp;
        return json({ success: true, data: { id, firstName, lastName, email: emp.email, department, role, firstLogin, createdAt } });
      }

      if (sub === '/me/password' && method === 'POST') {
        if (!body.newPassword || body.newPassword.length < 6) return fail('Le mot de passe doit contenir au moins 6 caractères');
        emp.firstLogin = false;
        save(db);
        return json({ success: true, message: 'Mot de passe mis à jour' });
      }

      if (sub === '/attendance/today' && method === 'GET') {
        const now = new Date();
        const scans = scansOf(db, emp.id, startOfDay(now), now);
        const last = scans[scans.length - 1] || null;
        let hours = pairHours(scans);
        if (last && last.type === 'CHECK_IN') hours += (now - new Date(last.scannedAt)) / 3600000;
        return json({
          success: true,
          data: {
            status: last ? (last.type === 'CHECK_IN' ? 'PRESENT' : 'PARTI') : 'ABSENT',
            scans: scans.map((s) => ({ type: s.type, method: s.method, time: s.scannedAt })),
            hoursWorked: round2(hours),
            firstCheckIn: scans[0] ? scans[0].scannedAt : null,
          },
        });
      }

      if (sub === '/attendance/history' && method === 'GET') {
        const { from, to } = query;
        if (!from || !to) return fail('Paramètres "from" et "to" requis (YYYY-MM-DD)');
        const toDate = new Date(to);
        toDate.setHours(23, 59, 59, 999);
        const byDay = groupByDay(scansOf(db, emp.id, new Date(from), toDate));
        const data = Object.entries(byDay).map(([date, s]) => ({
          date,
          hoursWorked: round2(pairHours(s)),
          firstCheckIn: s[0] ? s[0].scannedAt : null,
          lastCheckOut: s[s.length - 1].type === 'CHECK_OUT' ? s[s.length - 1].scannedAt : null,
          scanCount: s.length,
          isLate: isLate(db, s[0]),
        }));
        return json({ success: true, data, period: { from, to } });
      }

      if (sub === '/attendance/summary' && method === 'GET') {
        const now = new Date();
        const som = new Date(now.getFullYear(), now.getMonth(), 1);
        const eom = new Date(now.getFullYear(), now.getMonth() + 1, 0, 23, 59, 59, 999);
        const byDay = groupByDay(scansOf(db, emp.id, som, eom));
        let totalHours = 0;
        let lateArrivals = 0;
        Object.values(byDay).forEach((s) => {
          totalHours += pairHours(s);
          if (isLate(db, s[0])) lateArrivals++;
        });
        const daysPresent = Object.keys(byDay).length;
        const totalWorkDays = workDaysBetween(db, som, startOfDay(now));
        const approvedAbsences = db.absences.filter(
          (a) => a.employeeId === emp.id && a.status === 'APPROVED' && new Date(a.startDate) <= eom && new Date(a.endDate) >= som,
        ).length;
        return json({
          success: true,
          data: {
            month: now.toLocaleDateString('fr-FR', { month: 'long', year: 'numeric' }),
            totalHours: round2(totalHours),
            daysPresent,
            daysAbsent: Math.max(0, totalWorkDays - daysPresent),
            lateArrivals,
            totalWorkDays,
            approvedAbsences,
          },
        });
      }

      if (sub === '/absences' && method === 'GET') {
        const data = db.absences
          .filter((a) => a.employeeId === emp.id)
          .sort((a, b) => new Date(b.createdAt) - new Date(a.createdAt));
        return json({ success: true, data });
      }
      if (sub === '/absences' && method === 'POST') {
        const { type, startDate, endDate, reason } = body;
        if (!type || !startDate || !endDate) return fail('type, startDate et endDate sont requis');
        if (!['CONGE_ANNUEL', 'CONGE_MALADIE', 'CONGE_SANS_SOLDE', 'CONGE_FAMILIAL', 'AUTRE'].includes(type)) {
          return fail("Type d'absence invalide");
        }
        if (new Date(endDate) < new Date(startDate)) return fail('La date de fin doit être après la date de début');
        const a = {
          id: `abs-${Date.now()}`, employeeId: emp.id, type,
          startDate: new Date(startDate).toISOString(), endDate: new Date(endDate).toISOString(),
          reason: reason || null, status: 'PENDING', adminComment: null, reviewedAt: null,
          createdAt: new Date().toISOString(),
        };
        db.absences.push(a);
        save(db);
        return json({ success: true, data: a }, 201);
      }
      const m = sub.match(/^\/absences\/([^/]+)$/);
      if (m && method === 'DELETE') {
        const a = db.absences.find((x) => x.id === m[1] && x.employeeId === emp.id);
        if (!a) return fail('Demande introuvable', 404);
        if (a.status !== 'PENDING') return fail('Seules les demandes en attente peuvent être annulées');
        db.absences = db.absences.filter((x) => x.id !== a.id);
        save(db);
        return json({ success: true, message: 'Demande annulée' });
      }
    }

    return fail('Route inconnue (démo)', 404);
  }

  window.fetch = async function (input, init) {
    const url = new URL(typeof input === 'string' ? input : input.url, location.href);
    const idx = url.pathname.indexOf('/api/');
    if (idx === -1) return realFetch(input, init);

    const method = ((init && init.method) || 'GET').toUpperCase();
    let body = {};
    if (init && typeof init.body === 'string' && init.body) {
      try {
        body = JSON.parse(init.body);
      } catch (_) {
        return fail('JSON invalide');
      }
    }
    const query = Object.fromEntries(url.searchParams.entries());
    await new Promise((r) => setTimeout(r, 120)); // petite latence réaliste
    try {
      return await handle(method, url.pathname.slice(idx), query, body, caller(init));
    } catch (e) {
      console.error('[démo] erreur', e);
      return fail('Erreur serveur', 500);
    }
  };
})();
