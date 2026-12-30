/* ==========================================================================
   OPTIGEST v3.0 — Fiche client
   Vue détaillée synchronisée avec les Prescriptions : coordonnées, mutuelle,
   commandes & équipements, paramètres optiques complets (OD/OG/centrage/verres/
   monture) et règlements en MAD. Aucun diagnostic médical.
   ========================================================================== */

(function () {
  'use strict';

  var localState = {
    activeTab: 'prescriptions'
  };

  function escapeHtml(str) {
    return String(str == null ? '' : str)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
  }

  function formatDateFr(ymd) {
    if (!ymd || ymd.length < 10) {
      return ymd || '—';
    }
    return ymd.slice(8, 10) + '/' + ymd.slice(5, 7) + '/' + ymd.slice(0, 4);
  }

  function normalizeKey(str) {
    return String(str || '').trim().toLowerCase();
  }

  function getInitials(name) {
    var parts = String(name || 'CL').trim().split(/\s+/);
    if (parts.length >= 2) {
      return (parts[0][0] + parts[1][0]).toUpperCase();
    }
    return String(name || 'CL').slice(0, 2).toUpperCase();
  }

  function getStatusClass(status) {
    switch (status) {
      case 'Livrée':
        return 'status-badge--livree';
      case 'Prête':
      case 'Prête en magasin':
        return 'status-badge--prete';
      case 'En atelier':
      case 'En cours de montage':
      case 'Commandée au laboratoire':
        return 'status-badge--atelier';
      case 'Avance payée':
        return 'status-badge--acompte';
      default:
        return 'status-badge--prete';
    }
  }

  function getClientsList() {
    var fb = window.OPTIGEST_FIREBASE;
    var data = window.OPTIGEST_DATA;
    if (!fb || !fb.localDb) {
      return data.CLIENTS.slice();
    }
    var stored = fb.localDb.getAll(fb.COLLECTIONS.CLIENTS);
    if (!stored || stored.length === 0) {
      fb.localDb.saveAll(fb.COLLECTIONS.CLIENTS, data.CLIENTS, { localOnly: true });
      return data.CLIENTS.slice();
    }
    return stored;
  }

  function formatEyeSummary(p, side) {
    var sph = p[side + '_sphere'] || '0.00';
    var cyl = p[side + '_cylinder'] || '0.00';
    var axis = p[side + '_axis'] || '—';
    var add = p[side + '_addition'] || '—';
    var prism = p[side + '_prism'];
    var base = p[side + '_prism_base'];
    var str = 'Sph ' + sph + ' · Cyl ' + cyl + ' · Axe ' + axis + ' · Add ' + add;
    if (prism) {
      str += ' · Prisme ' + prism + (base && base !== 'Aucune' ? ' (' + base + ')' : '');
    }
    return str;
  }

  function formatCentringSummary(p) {
    if (p.ep_far_od || p.ep_far_og || p.height_od || p.height_og) {
      var ep = 'EP Loin: ' + (p.ep_far_od || '—') + ' / ' + (p.ep_far_og || '—') + ' mm';
      var h = p.height_od || p.height_og ? ' · H: ' + (p.height_od || '—') + ' / ' + (p.height_og || '—') + ' mm' : '';
      return ep + h;
    }
    return p.pupillary_distance || '—';
  }

  function formatEquipmentSummary(p) {
    var lensParts = [p.lens_type, p.lens_material, p.lens_brand, p.lens_range].filter(Boolean).join(' · ');
    var frameParts = [p.frame_brand, p.frame_model_ref, p.frame_color_code].filter(Boolean).join(' ');
    if (lensParts && frameParts) {
      return frameParts + ' / ' + lensParts;
    }
    return frameParts || lensParts || '—';
  }

  function renderClientFilePage(container, state, handlers) {
    var data = window.OPTIGEST_DATA;
    var fb = window.OPTIGEST_FIREBASE;
    var storesList = state.stores && state.stores.length > 0 ? state.stores : data.STORES;
    var storeMap = {};
    storesList.forEach(function (s) {
      storeMap[s.id] = s.shortName || s.name;
    });

    var allClients = getClientsList();
    var visibleClients = allClients.filter(function (c) {
      return state.storeId === 'ALL' || c.store_id === state.storeId;
    });

    if (visibleClients.length === 0) {
      visibleClients = allClients;
    }

    var selectedClient =
      visibleClients.find(function (c) {
        return c.id === state.selectedClientId;
      }) || visibleClients[0];

    if (!selectedClient) {
      container.innerHTML =
        '<section class="shell-card">' +
        '<h1 class="shell-card__heading">Aucun client disponible</h1>' +
        '<p class="shell-card__desc">Ajoutez d’abord un client depuis Gestion des clients ou Prescriptions.</p>' +
        '<button type="button" class="btn btn--primary" id="cf-go-clients">Aller à Gestion des clients</button>' +
        '</section>';
      var goBtn = container.querySelector('#cf-go-clients');
      if (goBtn && handlers && handlers.onBackToClients) {
        goBtn.addEventListener('click', handlers.onBackToClients);
      }
      return;
    }

    state.selectedClientId = selectedClient.id;
    var selectedKey = normalizeKey(selectedClient.full_name);

    var storedPrescriptions = fb && fb.localDb ? fb.localDb.getAll(fb.COLLECTIONS.PRESCRIPTIONS) : [];
    var allPrescriptions =
      storedPrescriptions && storedPrescriptions.length > 0
        ? storedPrescriptions
        : (data.PRESCRIPTIONS || []);

    var clientPrescriptions = allPrescriptions
      .filter(function (p) {
        return p.client_id === selectedClient.id || (selectedKey && normalizeKey(p.client_name) === selectedKey);
      })
      .sort(function (a, b) {
        var da = a.visit_date || a.prescription_date || '';
        var db = b.visit_date || b.prescription_date || '';
        return String(db).localeCompare(String(da));
      });

    var latestPrs = clientPrescriptions[0] || null;
    var effectiveInsurance = (latestPrs && latestPrs.insurance) || selectedClient.insurance || 'Aucune';
    var effectiveLastVisit = (latestPrs && (latestPrs.visit_date || latestPrs.prescription_date)) || selectedClient.last_visit;

    var clientOrders = data.ORDERS.filter(function (o) {
      return normalizeKey(o.client) === selectedKey;
    });

    // Inclure les équipements issus des Prescriptions archivées ayant un montant ou un équipement
    var prsEquipments = clientPrescriptions
      .filter(function (p) {
        return Number(p.total_ttc || 0) > 0 || p.frame_brand || p.lens_type;
      })
      .map(function (p) {
        var total = Number(p.total_ttc || 0);
        var due = Number(p.balance_due != null ? p.balance_due : Math.max(0, total - Number(p.advance_paid || 0)));
        return {
          ref: p.id,
          equipment: formatEquipmentSummary(p),
          totalMad: total,
          dueMad: due,
          dueState: due <= 0 ? 'zero' : 'pending',
          date: formatDateFr(p.order_date || p.visit_date || p.prescription_date),
          status: p.order_status || 'En attente'
        };
      });

    var combinedOrders = clientOrders.concat(prsEquipments);

    var clientPayments = (data.PAYMENTS || []).filter(function (p) {
      return p.client_id === selectedClient.id || normalizeKey(p.client_name) === selectedKey;
    });

    var totalPurchasesMad = combinedOrders.reduce(function (sum, o) {
      return sum + Number(o.total_mad || o.totalMad || 0);
    }, 0);

    var totalDueMad = combinedOrders.length > 0
      ? combinedOrders.reduce(function (sum, o) {
          return sum + Number(o.dueMad || 0);
        }, 0)
      : Number(selectedClient.balance_due_mad || 0);

    var clientOptionsHtml = visibleClients
      .map(function (c) {
        var sel = c.id === selectedClient.id ? ' selected' : '';
        return (
          '<option value="' +
          escapeHtml(c.id) +
          '"' +
          sel +
          '>' +
          escapeHtml((c.code ? c.code + ' — ' : '') + c.full_name) +
          '</option>'
        );
      })
      .join('');

    var tabContentHtml = '';
    if (localState.activeTab === 'orders') {
      var orderRows =
        combinedOrders.length === 0
          ? '<tr><td colspan="6" class="table-empty">Aucune commande ou équipement enregistré pour ce client.</td></tr>'
          : combinedOrders
              .map(function (o) {
                var dueText = o.dueMad === 0 ? 'Soldé (0 MAD)' : data.formatMad(o.dueMad);
                var dueCls =
                  o.dueState === 'zero'
                    ? 'data-table__due--zero'
                    : o.dueState === 'blocked'
                    ? 'data-table__due--blocked'
                    : 'data-table__due--pending';
                return (
                  '<tr>' +
                  '<td><span class="data-table__ref">' +
                  escapeHtml(o.ref) +
                  '</span></td>' +
                  '<td>' +
                  escapeHtml(o.equipment) +
                  '</td>' +
                  '<td class="data-table__amount tabular-nums">' +
                  escapeHtml(data.formatMad(o.totalMad)) +
                  '</td>' +
                  '<td class="tabular-nums ' +
                  dueCls +
                  '">' +
                  escapeHtml(dueText) +
                  '</td>' +
                  '<td class="tabular-nums">' +
                  escapeHtml(o.date) +
                  '</td>' +
                  '<td><span class="status-badge ' +
                  getStatusClass(o.status) +
                  '"><span class="status-badge__dot" aria-hidden="true"></span>' +
                  escapeHtml(o.status) +
                  '</span></td>' +
                  '</tr>'
                );
              })
              .join('');

      tabContentHtml =
        '<div class="table-wrap">' +
        '<table class="data-table">' +
        '<thead><tr><th>Référence</th><th>Équipement</th><th>Montant</th><th>Reste dû</th><th>Date</th><th>Statut</th></tr></thead>' +
        '<tbody>' +
        orderRows +
        '</tbody></table></div>';
    } else if (localState.activeTab === 'prescriptions') {
      var prescRows =
        clientPrescriptions.length === 0
          ? '<tr><td colspan="7" class="table-empty">Aucune prescription archivée pour ce client.</td></tr>'
          : clientPrescriptions
              .map(function (p) {
                var visitYmd = p.visit_date || p.prescription_date;
                var totalTtc = Number(p.total_ttc || 0);
                var balDue = Number(p.balance_due || 0);
                return (
                  '<tr>' +
                  '<td class="tabular-nums">' +
                  escapeHtml(formatDateFr(visitYmd)) +
                  '</td>' +
                  '<td>' +
                  escapeHtml(p.prescriber_name || 'Externe') +
                  (p.prescriber_type ? '<span class="data-table__equip">' + escapeHtml(p.prescriber_type) + '</span>' : '') +
                  '</td>' +
                  '<td class="tabular-nums">' +
                  escapeHtml(formatEyeSummary(p, 'od')) +
                  '</td>' +
                  '<td class="tabular-nums">' +
                  escapeHtml(formatEyeSummary(p, 'og')) +
                  '</td>' +
                  '<td class="tabular-nums">' +
                  escapeHtml(formatCentringSummary(p)) +
                  '</td>' +
                  '<td>' +
                  escapeHtml(formatEquipmentSummary(p)) +
                  '</td>' +
                  '<td class="tabular-nums">' +
                  (totalTtc > 0 ? escapeHtml(data.formatMad(totalTtc)) : '—') +
                  (p.order_status ? '<span class="data-table__equip">' + escapeHtml(p.order_status) + (balDue > 0 ? ' · Reste ' + escapeHtml(data.formatMad(balDue)) : '') + '</span>' : '') +
                  '</td>' +
                  '</tr>'
                );
              })
              .join('');

      tabContentHtml =
        '<div class="scope-notice" style="margin:14px 16px 0;">' +
        '<div class="scope-notice__text"><span>Historique synchronisé avec la feuille Prescriptions (ordonnance OD/OG, centrage, verres, monture et suivi). Aucun diagnostic médical n’est affiché ni suggéré.</span></div>' +
        '</div>' +
        '<div class="table-wrap">' +
        '<table class="data-table">' +
        '<thead><tr><th>Date visite</th><th>Prescripteur</th><th>Œil Droit (OD)</th><th>Œil Gauche (OG)</th><th>Centrage (EP / H)</th><th>Verres &amp; Monture</th><th>Total &amp; Statut</th></tr></thead>' +
        '<tbody>' +
        prescRows +
        '</tbody></table></div>';
    } else {
      var payRows =
        clientPayments.length === 0
          ? '<tr><td colspan="5" class="table-empty">Aucun règlement enregistré pour ce client.</td></tr>'
          : clientPayments
              .map(function (pay) {
                return (
                  '<tr>' +
                  '<td><span class="data-table__ref">' +
                  escapeHtml(pay.order_ref) +
                  '</span></td>' +
                  '<td class="data-table__amount tabular-nums">' +
                  escapeHtml(data.formatMad(pay.amount_mad)) +
                  '</td>' +
                  '<td>' +
                  escapeHtml(pay.payment_method) +
                  '</td>' +
                  '<td class="tabular-nums">' +
                  escapeHtml(formatDateFr(pay.paid_at)) +
                  '</td>' +
                  '<td><span class="status-badge status-badge--livree"><span class="status-badge__dot" aria-hidden="true"></span>' +
                  escapeHtml(pay.status) +
                  '</span></td>' +
                  '</tr>'
                );
              })
              .join('');

      tabContentHtml =
        '<div class="table-wrap">' +
        '<table class="data-table">' +
        '<thead><tr><th>Commande</th><th>Montant encaissé</th><th>Mode</th><th>Date</th><th>Statut</th></tr></thead>' +
        '<tbody>' +
        payRows +
        '</tbody></table></div>';
    }

    container.innerHTML =
      '<section aria-labelledby="client-file-heading">' +
      '<div class="page-header">' +
      '<div class="page-header__title-group">' +
      '<div class="page-title-row">' +
      '<h1 class="page-title" id="client-file-heading">Fiche client</h1>' +
      '</div>' +
      '<p class="page-subtitle">Dossier complet synchronisé avec les Prescriptions, équipements et règlements en MAD.</p>' +
      '</div>' +
      '<div class="quick-actions">' +
      '<div class="store-picker">' +
      '<label for="cf-client-select" class="store-picker__label">Client</label>' +
      '<select id="cf-client-select" class="store-picker__select">' +
      clientOptionsHtml +
      '</select>' +
      '</div>' +
      '<button type="button" class="btn btn--secondary" id="cf-back-clients">&larr; Gestion des clients</button>' +
      '</div>' +
      '</div>' +
      '<article class="panel-card client-profile-card">' +
      '<div class="client-profile-card__main">' +
      '<div class="client-profile-card__avatar" aria-hidden="true">' +
      escapeHtml(getInitials(selectedClient.full_name)) +
      '</div>' +
      '<div class="client-profile-card__info">' +
      '<div class="page-title-row">' +
      '<h2 class="panel-card__title" style="font-size:20px;">' +
      escapeHtml(selectedClient.full_name) +
      '</h2>' +
      '<span class="scope-notice__store">' +
      escapeHtml(selectedClient.code || selectedClient.id) +
      '</span>' +
      '<span class="status-badge status-badge--prete">' +
      escapeHtml(storeMap[selectedClient.store_id] || selectedClient.store_id) +
      '</span>' +
      '<span class="status-badge status-badge--livree">' +
      escapeHtml('Mutuelle : ' + effectiveInsurance) +
      '</span>' +
      '</div>' +
      '<div class="client-profile-card__grid">' +
      '<div><span class="shell-card__meta-label">Téléphone</span><strong class="tabular-nums">' +
      escapeHtml(selectedClient.phone || '—') +
      '</strong></div>' +
      '<div><span class="shell-card__meta-label">E-mail</span><strong>' +
      escapeHtml(selectedClient.email || '—') +
      '</strong></div>' +
      '<div><span class="shell-card__meta-label">Adresse &amp; Ville</span><strong>' +
      escapeHtml([selectedClient.address, selectedClient.city].filter(Boolean).join(' · ') || '—') +
      '</strong></div>' +
      '<div><span class="shell-card__meta-label">Dernière visite</span><strong class="tabular-nums">' +
      escapeHtml(formatDateFr(effectiveLastVisit)) +
      '</strong></div>' +
      '</div>' +
      '</div>' +
      '</div>' +
      '<div class="client-profile-card__notes">' +
      '<label for="cf-notes-input" class="shell-card__meta-label">Notes administratives / préférences monture</label>' +
      '<div class="client-notes-row">' +
      '<input type="text" id="cf-notes-input" class="clients-toolbar__search" style="flex:1;" value="' +
      escapeHtml(selectedClient.notes || '') +
      '" placeholder="Ajouter une note commerciale ou préférence monture...">' +
      '<button type="button" class="btn btn--primary btn--sm" id="cf-save-notes">Enregistrer la note</button>' +
      '</div>' +
      '</div>' +
      '</article>' +
      '<div class="kpi-grid kpi-grid--three" aria-label="Indicateurs client">' +
      '<article class="kpi-card kpi-card--primary">' +
      '<div class="kpi-card__top"><span class="kpi-card__label">Prescriptions &amp; Commandes</span></div>' +
      '<div class="kpi-card__value tabular-nums">' +
      (clientPrescriptions.length + ' / ' + combinedOrders.length) +
      '</div>' +
      '<div class="kpi-card__meta"><span>Historique dossier</span><span class="kpi-card__status kpi-card__status--primary">Suivi actif</span></div>' +
      '</article>' +
      '<article class="kpi-card kpi-card--success">' +
      '<div class="kpi-card__top"><span class="kpi-card__label">Total achats (MAD)</span></div>' +
      '<div class="kpi-card__value tabular-nums">' +
      escapeHtml(data.formatMad(totalPurchasesMad)) +
      '</div>' +
      '<div class="kpi-card__meta"><span>Commandes &amp; Prescriptions</span><span class="kpi-card__status kpi-card__status--success">MAD</span></div>' +
      '</article>' +
      '<article class="kpi-card ' +
      (totalDueMad > 0 ? 'kpi-card--warning' : 'kpi-card--success') +
      '">' +
      '<div class="kpi-card__top"><span class="kpi-card__label">Situation solde</span></div>' +
      '<div class="kpi-card__value tabular-nums">' +
      (totalDueMad <= 0 ? '0 MAD' : escapeHtml(data.formatMad(totalDueMad))) +
      '</div>' +
      '<div class="kpi-card__meta"><span>Reste à recouvrer</span><span class="kpi-card__status ' +
      (totalDueMad > 0 ? 'kpi-card__status--warning' : 'kpi-card__status--success') +
      '">' +
      (totalDueMad > 0 ? 'Solde dû' : 'Soldé') +
      '</span></div>' +
      '</article>' +
      '</div>' +
      '<section class="panel-card" aria-label="Détails du dossier client">' +
      '<div class="panel-card__header">' +
      '<div class="table-toolbar" role="tablist" aria-label="Onglets fiche client">' +
      '<button type="button" role="tab" class="filter-pill' +
      (localState.activeTab === 'prescriptions' ? ' is-active' : '') +
      '" data-cf-tab="prescriptions">Prescriptions (' +
      clientPrescriptions.length +
      ')</button>' +
      '<button type="button" role="tab" class="filter-pill' +
      (localState.activeTab === 'orders' ? ' is-active' : '') +
      '" data-cf-tab="orders">Commandes &amp; Équipements (' +
      combinedOrders.length +
      ')</button>' +
      '<button type="button" role="tab" class="filter-pill' +
      (localState.activeTab === 'payments' ? ' is-active' : '') +
      '" data-cf-tab="payments">Paiements (' +
      clientPayments.length +
      ')</button>' +
      '</div>' +
      '</div>' +
      tabContentHtml +
      '</section>' +
      '</section>';

    var selectEl = container.querySelector('#cf-client-select');
    if (selectEl) {
      selectEl.addEventListener('change', function (e) {
        state.selectedClientId = e.target.value;
        renderClientFilePage(container, state, handlers);
      });
    }

    var backBtn = container.querySelector('#cf-back-clients');
    if (backBtn && handlers && handlers.onBackToClients) {
      backBtn.addEventListener('click', handlers.onBackToClients);
    }

    var saveNotesBtn = container.querySelector('#cf-save-notes');
    if (saveNotesBtn && fb && fb.localDb) {
      saveNotesBtn.addEventListener('click', function () {
        var newNote = container.querySelector('#cf-notes-input').value.trim();
        fb.localDb.update(fb.COLLECTIONS.CLIENTS, selectedClient.id, { notes: newNote }).then(function () {
          if (handlers && handlers.onNotify) {
            handlers.onNotify('Note enregistrée pour « ' + selectedClient.full_name + ' ».');
          }
          renderClientFilePage(container, state, handlers);
        });
      });
    }

    container.querySelectorAll('[data-cf-tab]').forEach(function (btn) {
      btn.addEventListener('click', function () {
        localState.activeTab = btn.getAttribute('data-cf-tab');
        renderClientFilePage(container, state, handlers);
      });
    });
  }

  window.OPTIGEST_PAGES = window.OPTIGEST_PAGES || {};
  window.OPTIGEST_PAGES.renderClientFilePage = renderClientFilePage;
})();
