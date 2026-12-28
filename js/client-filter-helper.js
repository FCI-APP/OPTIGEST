/* ==========================================================================
   OPTIGEST v3.0 — Helper partagé : Filtre Client & Date de passage
   Fournit les deux listes déroulantes dépendantes (Nom & Prénom du client +
   Date de passage de ce client) et la liaison client/date pour toutes les
   feuilles à partir de Gestion des clients jusqu'au Tableau de bord.
   ========================================================================== */

(function () {
  'use strict';

  function escapeHtml(str) {
    return String(str == null ? '' : str)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
  }

  function normalizeKey(str) {
    return String(str || '').trim().toLowerCase();
  }

  function toYmd(dateStr) {
    var s = String(dateStr || '').trim();
    if (!s) return '';
    // DD/MM/YYYY -> YYYY-MM-DD
    if (/^\d{2}\/\d{2}\/\d{4}$/.test(s)) {
      return s.slice(6, 10) + '-' + s.slice(3, 5) + '-' + s.slice(0, 2);
    }
    return s.slice(0, 10);
  }

  function formatDateFr(dateStr) {
    var s = String(dateStr || '').trim();
    if (!s) return '—';
    if (/^\d{2}\/\d{2}\/\d{4}$/.test(s)) return s;
    if (s.length >= 10 && s.charAt(4) === '-') {
      return s.slice(8, 10) + '/' + s.slice(5, 7) + '/' + s.slice(0, 4);
    }
    return s;
  }

  function getCollection(name, fallback) {
    var fb = window.OPTIGEST_FIREBASE;
    if (fb && fb.localDb) {
      var stored = fb.localDb.getAll(name);
      if (stored && stored.length > 0) {
        return stored;
      }
    }
    return (fallback || []).slice();
  }

  function getClientsWithDates(storeId) {
    var data = window.OPTIGEST_DATA || {};
    var fb = window.OPTIGEST_FIREBASE;
    var clients = getCollection(fb ? fb.COLLECTIONS.CLIENTS : 'clients', data.CLIENTS);
    var prescriptions = getCollection(fb ? fb.COLLECTIONS.PRESCRIPTIONS : 'prescriptions', data.PRESCRIPTIONS);

    var map = {};

    clients.forEach(function (c) {
      if (storeId && storeId !== 'ALL' && c.store_id && c.store_id !== storeId) return;
      var key = normalizeKey(c.full_name);
      if (!key) return;
      if (!map[key]) {
        map[key] = {
          id: c.id,
          key: key,
          full_name: (c.full_name || '').trim(),
          datesSet: {}
        };
      }
      if (c.last_visit) {
        map[key].datesSet[toYmd(c.last_visit)] = true;
      }
    });

    prescriptions.forEach(function (p) {
      if (storeId && storeId !== 'ALL' && p.store_id && p.store_id !== storeId) return;
      var name = (p.client_name || ((p.first_name || '') + ' ' + (p.last_name || ''))).trim();
      var key = normalizeKey(name);
      if (!key) return;
      if (!map[key]) {
        map[key] = {
          id: p.client_id || key,
          key: key,
          full_name: name,
          datesSet: {}
        };
      }
      var ymd = toYmd(p.visit_date || p.prescription_date);
      if (ymd) {
        map[key].datesSet[ymd] = true;
      }
    });

    return Object.keys(map)
      .map(function (k) {
        var item = map[k];
        item.dates = Object.keys(item.datesSet).filter(Boolean).sort().reverse();
        return item;
      })
      .sort(function (a, b) {
        return a.full_name.localeCompare(b.full_name, 'fr');
      });
  }

  function renderFilterControlsHtml(prefix, storeId, selectedClientKey, selectedDateYmd) {
    var clients = getClientsWithDates(storeId);
    var selectedObj = selectedClientKey
      ? clients.find(function (c) {
          return c.key === selectedClientKey;
        })
      : null;

    var clientOptions =
      '<option value="">-- Tous les clients (' +
      clients.length +
      ') --</option>' +
      clients
        .map(function (c) {
          var sel = c.key === selectedClientKey ? ' selected' : '';
          return '<option value="' + escapeHtml(c.key) + '"' + sel + '>' + escapeHtml(c.full_name) + '</option>';
        })
        .join('');

    var dates = selectedObj ? selectedObj.dates : [];
    var dateOptions = !selectedClientKey
      ? '<option value="">-- Date de passage (choisir client) --</option>'
      : dates.length === 0
      ? '<option value="">Aucune date enregistrée</option>'
      : '<option value="">-- Toutes les dates (' +
        dates.length +
        ') --</option>' +
        dates
          .map(function (ymd) {
            var sel = ymd === selectedDateYmd ? ' selected' : '';
            return '<option value="' + escapeHtml(ymd) + '"' + sel + '>' + escapeHtml(formatDateFr(ymd)) + '</option>';
          })
          .join('');

    return (
      '<select id="' +
      escapeHtml(prefix) +
      '-lookup-name" class="clients-toolbar__search" aria-label="Nom &amp; Prénom du client">' +
      clientOptions +
      '</select>' +
      '<select id="' +
      escapeHtml(prefix) +
      '-lookup-date" class="clients-toolbar__search" aria-label="Date de passage"' +
      (!selectedClientKey ? ' disabled' : '') +
      '>' +
      dateOptions +
      '</select>'
    );
  }

  function bindFilterControls(container, prefix, stateObj, onRender) {
    var nameSel = container.querySelector('#' + prefix + '-lookup-name');
    var dateSel = container.querySelector('#' + prefix + '-lookup-date');
    if (nameSel) {
      nameSel.addEventListener('change', function (e) {
        stateObj.selectedClientKey = e.target.value;
        stateObj.selectedDateYmd = '';
        onRender();
      });
    }
    if (dateSel) {
      dateSel.addEventListener('change', function (e) {
        stateObj.selectedDateYmd = e.target.value;
        onRender();
      });
    }
  }

  function matchesRecord(record, selectedClientKey, selectedDateYmd) {
    if (selectedClientKey) {
      var recName = normalizeKey(record.client_name || record.client || '');
      if (recName !== selectedClientKey) {
        return false;
      }
    }
    if (selectedDateYmd) {
      var recDate = toYmd(
        record.visit_date ||
          record.prescription_date ||
          record.paid_at ||
          record.scheduled_date ||
          record.date ||
          record.order_date
      );
      if (recDate !== selectedDateYmd) {
        return false;
      }
    }
    return true;
  }

  window.OPTIGEST_CLIENT_FILTER = {
    normalizeKey: normalizeKey,
    toYmd: toYmd,
    formatDateFr: formatDateFr,
    getClientsWithDates: getClientsWithDates,
    renderFilterControlsHtml: renderFilterControlsHtml,
    bindFilterControls: bindFilterControls,
    matchesRecord: matchesRecord
  };
})();
