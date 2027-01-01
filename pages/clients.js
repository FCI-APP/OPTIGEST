/* ==========================================================================
   OPTIGEST v3.0 — Gestion des clients (Feuille unifiée)
   Regroupe en une seule feuille sans répétition :
   - Le répertoire clients alimenté directement depuis Prescriptions après archivage
   - Le dossier complet du client sélectionné (coordonnées, mutuelle, notes,
     prescriptions OD/OG/centrage/verres/monture, commandes et paiements).
   Aucun bouton "+ Nouveau client" : toute création passe par Prescriptions.
   ========================================================================== */

(function () {
  'use strict';

  var INSURANCE_OPTIONS = [
    'Aucune',
    'CNOPS',
    'CNSS',
    'AMO',
    'RMA',
    'Wafa Assurance',
    'AXA Assurance',
    'Allianz',
    'Sanlam',
    'AtlantaSanad',
    'Autre'
  ];

  var localState = {
    balanceFilter: 'Tous',
    selectedLookupClientId: '',
    selectedLookupDate: '',
    activeTab: 'prescriptions',
    modalOpen: false,
    editingClientId: null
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

  function ensureClientsSeeded() {
    var fb = window.OPTIGEST_FIREBASE;
    var data = window.OPTIGEST_DATA;
    if (!fb || !fb.localDb) {
      return data.CLIENTS.slice();
    }
    return fb.localDb.seedIfEmpty(fb.COLLECTIONS.CLIENTS, data.CLIENTS || []);
  }

  function getPrescriptionsList() {
    var fb = window.OPTIGEST_FIREBASE;
    var data = window.OPTIGEST_DATA;
    if (!fb || !fb.localDb) {
      return (data.PRESCRIPTIONS || []).slice();
    }
    return fb.localDb.seedIfEmpty(fb.COLLECTIONS.PRESCRIPTIONS, data.PRESCRIPTIONS || []);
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

  function enrichClientFromPrescriptions(client, allPrescriptions) {
    var cKey = normalizeKey(client.full_name);
    var matching = allPrescriptions
      .filter(function (p) {
        return p.client_id === client.id || (cKey && normalizeKey(p.client_name) === cKey);
      })
      .sort(function (a, b) {
        var da = a.visit_date || a.prescription_date || '';
        var db = b.visit_date || b.prescription_date || '';
        return String(db).localeCompare(String(da));
      });

    var latest = matching[0] || null;
    var prsDue = matching.reduce(function (sum, p) {
      return sum + Number(p.balance_due || 0);
    }, 0);

    var effectiveDue = matching.some(function (p) {
      return p.balance_due != null;
    })
      ? prsDue
      : Number(client.balance_due_mad || 0);

    var latestVisit = (latest && (latest.visit_date || latest.prescription_date)) || client.last_visit || '';
    var effectiveInsurance = (latest && latest.insurance) || client.insurance || 'Aucune';

    return Object.assign({}, client, {
      insurance: effectiveInsurance,
      last_visit: latestVisit,
      prescriptions_count: matching.length,
      effective_due_mad: effectiveDue,
      prescriptions: matching
    });
  }

  function renderClientsPage(container, state, handlers) {
    var data = window.OPTIGEST_DATA;
    var fb = window.OPTIGEST_FIREBASE;
    var storesList = state.stores && state.stores.length > 0 ? state.stores : data.STORES;
    var activeStore =
      storesList.find(function (s) {
        return s.id === state.storeId;
      }) || storesList[0];

    var storeMap = {};
    storesList.forEach(function (s) {
      storeMap[s.id] = s.shortName || s.name;
    });

    var allClients = ensureClientsSeeded();
    var allPrescriptions = getPrescriptionsList();

    // Projection automatique depuis Prescriptions : aucun dossier créé via ordonnance ne nécessite de ressaisie
    var existingById = {};
    var existingByNameStore = {};
    allClients.forEach(function (c) {
      if (!c) return;
      if (c.id) existingById[c.id] = true;
      var k = normalizeKey(c.full_name) + '::' + (c.store_id || 'MAG-A');
      existingByNameStore[k] = true;
    });

    var projectedFromPrescriptions = [];
    allPrescriptions.forEach(function (p, idx) {
      if (!p || !p.client_name) return;
      var sid = p.store_id || 'MAG-A';
      var k = normalizeKey(p.client_name) + '::' + sid;
      if ((p.client_id && existingById[p.client_id]) || existingByNameStore[k]) {
        return;
      }
      existingByNameStore[k] = true;
      projectedFromPrescriptions.push({
        id: p.client_id || 'cli_prs_' + String(p.id || idx).replace(/^prs_/, ''),
        tenant_id: p.tenant_id || 'demo-tenant',
        store_id: sid,
        code: 'PRS-' + String(p.id || idx).slice(-4).toUpperCase(),
        full_name: p.client_name,
        phone: p.phone || '',
        email: p.email || '',
        address: p.address || '',
        insurance: p.insurance || 'Aucune',
        last_visit: p.visit_date || p.prescription_date || '',
        balance_due_mad: Number(p.balance_due || 0),
        source: 'prescriptions'
      });
    });

    var combinedClients = projectedFromPrescriptions.concat(allClients);

    var storeClients = combinedClients
      .filter(function (c) {
        return state.storeId === 'ALL' || c.store_id === state.storeId;
      })
      .map(function (c) {
        return enrichClientFromPrescriptions(c, allPrescriptions);
      });

    var settledCount = storeClients.filter(function (c) {
      return Number(c.effective_due_mad || 0) <= 0;
    }).length;

    var dueClients = storeClients.filter(function (c) {
      return Number(c.effective_due_mad || 0) > 0;
    });

    var totalDueMad = dueClients.reduce(function (sum, c) {
      return sum + Number(c.effective_due_mad || 0);
    }, 0);

    var combinedQuery = (state.searchQuery || '').trim().toLowerCase();
    var filteredClients = storeClients.filter(function (c) {
      var due = Number(c.effective_due_mad || 0);
      var matchBalance =
        localState.balanceFilter === 'Tous' ||
        (localState.balanceFilter === 'Soldé' && due <= 0) ||
        (localState.balanceFilter === 'Solde dû' && due > 0);

      var matchLookupClient =
        !localState.selectedLookupClientId || c.id === localState.selectedLookupClientId;

      var matchSearch =
        !combinedQuery ||
        String(c.code || '').toLowerCase().indexOf(combinedQuery) !== -1 ||
        String(c.full_name || '').toLowerCase().indexOf(combinedQuery) !== -1 ||
        String(c.phone || '').toLowerCase().indexOf(combinedQuery) !== -1 ||
        String(c.email || '').toLowerCase().indexOf(combinedQuery) !== -1 ||
        String(c.insurance || '').toLowerCase().indexOf(combinedQuery) !== -1 ||
        String(c.city || '').toLowerCase().indexOf(combinedQuery) !== -1 ||
        String(c.address || '').toLowerCase().indexOf(combinedQuery) !== -1;

      return matchBalance && matchLookupClient && matchSearch;
    });

    if (localState.selectedLookupClientId) {
      state.selectedClientId = localState.selectedLookupClientId;
    }

    var selectedClient =
      storeClients.find(function (c) {
        return c.id === state.selectedClientId;
      }) ||
      filteredClients[0] ||
      storeClients[0] ||
      null;

    if (selectedClient) {
      state.selectedClientId = selectedClient.id;
    }

    var lookupClientsSorted = storeClients
      .slice()
      .sort(function (a, b) {
        return String(a.full_name || '').localeCompare(String(b.full_name || ''), 'fr');
      });

    var lookupClientObj = localState.selectedLookupClientId
      ? storeClients.find(function (c) {
          return c.id === localState.selectedLookupClientId;
        })
      : null;

    var lookupDatesList = [];
    if (lookupClientObj) {
      var seenDates = {};
      (lookupClientObj.prescriptions || []).forEach(function (p) {
        var ymd = p.visit_date || p.prescription_date || '';
        if (ymd && !seenDates[ymd]) {
          seenDates[ymd] = true;
          lookupDatesList.push(ymd);
        }
      });
      if (lookupDatesList.length === 0 && lookupClientObj.last_visit) {
        lookupDatesList.push(lookupClientObj.last_visit);
      }
    }

    var lookupClientOptionsHtml =
      '<option value="">-- Tous les clients (' +
      lookupClientsSorted.length +
      ') --</option>' +
      lookupClientsSorted
        .map(function (c) {
          var sel = c.id === localState.selectedLookupClientId ? ' selected' : '';
          return '<option value="' + escapeHtml(c.id) + '"' + sel + '>' + escapeHtml(c.full_name) + '</option>';
        })
        .join('');

    var lookupDateOptionsHtml = !localState.selectedLookupClientId
      ? '<option value="">-- Date de passage (choisir client) --</option>'
      : lookupDatesList.length === 0
      ? '<option value="">Aucune date enregistrée</option>'
      : '<option value="">-- Toutes les dates (' +
        lookupDatesList.length +
        ') --</option>' +
        lookupDatesList
          .map(function (ymd) {
            var sel = ymd === localState.selectedLookupDate ? ' selected' : '';
            return '<option value="' + escapeHtml(ymd) + '"' + sel + '>' + escapeHtml(formatDateFr(ymd)) + '</option>';
          })
          .join('');

    var editingClient = localState.editingClientId
      ? allClients.find(function (c) {
          return c.id === localState.editingClientId;
        })
      : null;

    var filterButtonsHtml = ['Tous', 'Soldé', 'Solde dû']
      .map(function (label) {
        var cls = localState.balanceFilter === label ? ' is-active' : '';
        return (
          '<button type="button" class="filter-pill' +
          cls +
          '" data-client-filter="' +
          escapeHtml(label) +
          '">' +
          escapeHtml(label) +
          '</button>'
        );
      })
      .join('');

    var rowsHtml = '';
    if (filteredClients.length === 0) {
      rowsHtml =
        '<tr><td colspan="' +
        (state.storeId === 'ALL' ? '10' : '9') +
        '" class="table-empty">Aucun client enregistré. Archivez une prescription pour alimenter cette liste.</td></tr>';
    } else {
      rowsHtml = filteredClients
        .map(function (client) {
          var isSelected = selectedClient && selectedClient.id === client.id;
          var due = Number(client.effective_due_mad || 0);
          var dueHtml =
            due <= 0
              ? '<span class="data-table__due--zero">Soldé (0 MAD)</span>'
              : '<span class="data-table__due--pending">' + escapeHtml(data.formatMad(due)) + '</span>';

          return (
            '<tr' +
            (isSelected ? ' style="background:#FFF7ED;"' : '') +
            '>' +
            '<td><span class="data-table__ref">' +
            escapeHtml(client.code || client.id) +
            '</span></td>' +
            '<td><span class="data-table__client">' +
            escapeHtml(client.full_name) +
            '</span></td>' +
            '<td>' +
            escapeHtml([client.address, client.city].filter(Boolean).join(' · ') || '—') +
            '</td>' +
            '<td class="tabular-nums">' +
            escapeHtml(client.phone || '—') +
            '</td>' +
            '<td>' +
            escapeHtml(client.email || '—') +
            '</td>' +
            '<td><span class="status-badge status-badge--prete">' +
            escapeHtml(client.insurance || 'Aucune') +
            '</span></td>' +
            (state.storeId === 'ALL'
              ? '<td>' + escapeHtml(storeMap[client.store_id] || client.store_id) + '</td>'
              : '') +
            '<td class="tabular-nums">' +
            escapeHtml(formatDateFr(client.last_visit)) +
            '<span class="data-table__equip">' +
            client.prescriptions_count +
            ' prescription(s)</span>' +
            '</td>' +
            '<td class="tabular-nums">' +
            dueHtml +
            '</td>' +
            '<td>' +
            '<div class="table-actions">' +
            '<button type="button" class="btn btn--primary btn--sm" data-client-select="' +
            escapeHtml(client.id) +
            '">' +
            (isSelected ? 'Sélectionné' : 'Dossier') +
            '</button>' +
            '<button type="button" class="btn btn--secondary btn--sm" data-client-edit="' +
            escapeHtml(client.id) +
            '">Modifier</button>' +
            '<button type="button" class="btn btn--secondary btn--sm" data-client-delete="' +
            escapeHtml(client.id) +
            '">Supprimer</button>' +
            '</div>' +
            '</td>' +
            '</tr>'
          );
        })
        .join('');
    }

    // Dossier détaillé du client sélectionné (regroupé sans répétition)
    var detailHtml = '';
    if (selectedClient) {
      var selectedKey = normalizeKey(selectedClient.full_name);
      var allClientPrescriptions = selectedClient.prescriptions || [];
      var clientPrescriptions = localState.selectedLookupDate
        ? allClientPrescriptions.filter(function (p) {
            return (p.visit_date || p.prescription_date || '') === localState.selectedLookupDate;
          })
        : allClientPrescriptions;
      var clientOrders = data.ORDERS.filter(function (o) {
        return normalizeKey(o.client) === selectedKey;
      });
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

      var tabContentHtml = '';
      if (localState.activeTab === 'prescriptions') {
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
                    (p.order_status
                      ? '<span class="data-table__equip">' +
                        escapeHtml(p.order_status) +
                        (balDue > 0 ? ' · Reste ' + escapeHtml(data.formatMad(balDue)) : '') +
                        '</span>'
                      : '') +
                    '</td>' +
                    '</tr>'
                  );
                })
                .join('');

        tabContentHtml =
          '<div class="table-wrap">' +
          '<table class="data-table">' +
          '<thead><tr><th>Date visite</th><th>Prescripteur</th><th>Œil Droit (OD)</th><th>Œil Gauche (OG)</th><th>Centrage (EP / H)</th><th>Verres &amp; Monture</th><th>Total &amp; Statut</th></tr></thead>' +
          '<tbody>' +
          prescRows +
          '</tbody></table></div>';
      } else if (localState.activeTab === 'orders') {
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

      detailHtml =
        '<article class="panel-card client-profile-card" id="clients-dossier-section" style="margin-top:18px;">' +
        '<div class="client-profile-card__main">' +
        '<div class="client-profile-card__avatar" aria-hidden="true">' +
        escapeHtml(getInitials(selectedClient.full_name)) +
        '</div>' +
        '<div class="client-profile-card__info">' +
        '<div class="page-title-row">' +
        '<h2 class="panel-card__title" style="font-size:19px;">Dossier : ' +
        escapeHtml(selectedClient.full_name) +
        '</h2>' +
        '<span class="scope-notice__store">' +
        escapeHtml(selectedClient.code || selectedClient.id) +
        '</span>' +
        '<span class="status-badge status-badge--prete">' +
        escapeHtml(storeMap[selectedClient.store_id] || selectedClient.store_id) +
        '</span>' +
        '<span class="status-badge status-badge--livree">Total achats : ' +
        escapeHtml(data.formatMad(totalPurchasesMad)) +
        '</span>' +
        '</div>' +
        '<div class="client-profile-card__notes" style="margin-top:10px;padding-top:10px;">' +
        '<label for="cf-notes-input" class="shell-card__meta-label">Notes administratives / préférences monture</label>' +
        '<div class="client-notes-row">' +
        '<input type="text" id="cf-notes-input" class="clients-toolbar__search" style="flex:1;" value="' +
        escapeHtml(selectedClient.notes || '') +
        '" placeholder="Ajouter une note commerciale ou préférence monture...">' +
        '<button type="button" class="btn btn--primary btn--sm" id="cf-save-notes">Enregistrer la note</button>' +
        '</div>' +
        '</div>' +
        '</div>' +
        '</div>' +
        '</article>' +
        '<section class="panel-card" aria-label="Historique détaillé du client">' +
        '<div class="panel-card__header">' +
        '<div class="table-toolbar" role="tablist" aria-label="Onglets dossier client">' +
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
        '</section>';
    }

    var defaultModalStore =
      editingClient && editingClient.store_id
        ? editingClient.store_id
        : state.storeId === 'ALL'
        ? 'MAG-A'
        : state.storeId;

    var storeOptionsHtml = storesList
      .filter(function (s) {
        return s.id !== 'ALL';
      })
      .map(function (s) {
        var sel = s.id === defaultModalStore ? ' selected' : '';
        return '<option value="' + escapeHtml(s.id) + '"' + sel + '>' + escapeHtml(s.name) + '</option>';
      })
      .join('');

    var insuranceOptionsHtml = INSURANCE_OPTIONS.map(function (ins) {
      var cur = editingClient ? editingClient.insurance || 'Aucune' : 'Aucune';
      var sel = cur === ins ? ' selected' : '';
      return '<option value="' + escapeHtml(ins) + '"' + sel + '>' + escapeHtml(ins) + '</option>';
    }).join('');

    var modalHtml =
      localState.modalOpen && editingClient
        ? '<div class="modal-backdrop" id="client-modal-backdrop">' +
          '<div class="modal-card" role="dialog" aria-modal="true" aria-labelledby="client-modal-title">' +
          '<div class="modal-card__header">' +
          '<h2 class="modal-card__title" id="client-modal-title">Modifier le client</h2>' +
          '<button type="button" class="modal-card__close" id="client-modal-close" aria-label="Fermer">&times;</button>' +
          '</div>' +
          '<form id="client-form" class="modal-form">' +
          '<div class="modal-form__grid">' +
          '<div class="auth-form__field">' +
          '<label for="cli-full-name">Nom &amp; Prénom *</label>' +
          '<input type="text" id="cli-full-name" required value="' +
          escapeHtml(editingClient.full_name) +
          '">' +
          '</div>' +
          '<div class="auth-form__field">' +
          '<label for="cli-phone">N° de téléphone *</label>' +
          '<input type="tel" id="cli-phone" required value="' +
          escapeHtml(editingClient.phone || '') +
          '">' +
          '</div>' +
          '<div class="auth-form__field">' +
          '<label for="cli-email">E-mail</label>' +
          '<input type="email" id="cli-email" value="' +
          escapeHtml(editingClient.email || '') +
          '">' +
          '</div>' +
          '<div class="auth-form__field">' +
          '<label for="cli-insurance">Mutuelle ou assurance</label>' +
          '<select id="cli-insurance">' +
          insuranceOptionsHtml +
          '</select>' +
          '</div>' +
          '<div class="auth-form__field">' +
          '<label for="cli-city">Ville</label>' +
          '<input type="text" id="cli-city" value="' +
          escapeHtml(editingClient.city || '') +
          '">' +
          '</div>' +
          '<div class="auth-form__field">' +
          '<label for="cli-store">Magasin (store_id)</label>' +
          '<select id="cli-store">' +
          storeOptionsHtml +
          '</select>' +
          '</div>' +
          '</div>' +
          '<div class="auth-form__field">' +
          '<label for="cli-address">Adresse</label>' +
          '<input type="text" id="cli-address" value="' +
          escapeHtml(editingClient.address || '') +
          '">' +
          '</div>' +
          '<div class="auth-form__field">' +
          '<label for="cli-notes">Notes administratives / préférences monture</label>' +
          '<input type="text" id="cli-notes" value="' +
          escapeHtml(editingClient.notes || '') +
          '">' +
          '</div>' +
          '<div class="modal-card__footer">' +
          '<button type="button" class="btn btn--secondary" id="client-modal-cancel">Annuler</button>' +
          '<button type="submit" class="btn btn--primary">Enregistrer les modifications</button>' +
          '</div>' +
          '</form>' +
          '</div>' +
          '</div>'
        : '';

    container.innerHTML =
      '<section aria-labelledby="clients-heading">' +
      '<div class="page-header">' +
      '<div class="page-header__title-group">' +
      '<div class="page-title-row">' +
      '<h1 class="page-title" id="clients-heading">Gestion des clients</h1>' +
      '</div>' +
      '<p class="page-subtitle">Répertoire et dossier détaillé des clients alimentés directement depuis la feuille Prescriptions — <strong>' +
      escapeHtml(activeStore.name) +
      '</strong>.</p>' +
      '</div>' +
      '</div>' +
      '<div class="kpi-grid kpi-grid--three" aria-label="Résumé clients">' +
      '<article class="kpi-card kpi-card--primary">' +
      '<div class="kpi-card__top"><span class="kpi-card__label">Total clients</span></div>' +
      '<div class="kpi-card__value tabular-nums">' +
      storeClients.length +
      '</div>' +
      '<div class="kpi-card__meta"><span>' +
      escapeHtml(activeStore.shortName) +
      '</span><span class="kpi-card__status kpi-card__status--primary">Dossiers actifs</span></div>' +
      '</article>' +
      '<article class="kpi-card kpi-card--success">' +
      '<div class="kpi-card__top"><span class="kpi-card__label">Dossiers soldés</span></div>' +
      '<div class="kpi-card__value tabular-nums">' +
      settledCount +
      '</div>' +
      '<div class="kpi-card__meta"><span>Aucun reste dû</span><span class="kpi-card__status kpi-card__status--success">À jour</span></div>' +
      '</article>' +
      '<article class="kpi-card kpi-card--warning">' +
      '<div class="kpi-card__top"><span class="kpi-card__label">Soldes dus clients</span></div>' +
      '<div class="kpi-card__value tabular-nums">' +
      escapeHtml(data.formatMad(totalDueMad)) +
      '</div>' +
      '<div class="kpi-card__meta"><span>' +
      dueClients.length +
      ' dossier(s)</span><span class="kpi-card__status kpi-card__status--warning">À recouvrer</span></div>' +
      '</article>' +
      '</div>' +
      '<section class="panel-card" aria-labelledby="clients-table-title">' +
      '<div class="panel-card__header">' +
      '<div>' +
      '<h2 class="panel-card__title" id="clients-table-title">Liste des clients (' +
      filteredClients.length +
      ')</h2>' +
      '<p class="panel-card__subtitle">Sélectionnez un client pour consulter ses prescriptions, équipements et paiements ci-dessous.</p>' +
      '</div>' +
      '<div class="clients-toolbar">' +
      '<select id="clients-lookup-name" class="clients-toolbar__search" aria-label="Nom &amp; Prénom du client">' +
      lookupClientOptionsHtml +
      '</select>' +
      '<select id="clients-lookup-date" class="clients-toolbar__search" aria-label="Date de passage"' +
      (!localState.selectedLookupClientId ? ' disabled' : '') +
      '>' +
      lookupDateOptionsHtml +
      '</select>' +
      '<div class="table-toolbar" role="group" aria-label="Filtrer par situation de paiement">' +
      filterButtonsHtml +
      '</div>' +
      '</div>' +
      '</div>' +
      '<div class="table-wrap">' +
      '<table class="data-table">' +
      '<thead>' +
      '<tr>' +
      '<th>Code</th>' +
      '<th>Nom &amp; Prénom</th>' +
      '<th>Adresse</th>' +
      '<th>Téléphone</th>' +
      '<th>E-mail</th>' +
      '<th>Mutuelle</th>' +
      (state.storeId === 'ALL' ? '<th>Magasin</th>' : '') +
      '<th>Dernière visite</th>' +
      '<th>Solde dû</th>' +
      '<th>Actions</th>' +
      '</tr>' +
      '</thead>' +
      '<tbody>' +
      rowsHtml +
      '</tbody>' +
      '</table>' +
      '</div>' +
      '</section>' +
      detailHtml +
      modalHtml +
      '</section>';

    var lookupNameSelect = container.querySelector('#clients-lookup-name');
    if (lookupNameSelect) {
      lookupNameSelect.addEventListener('change', function (e) {
        localState.selectedLookupClientId = e.target.value;
        localState.selectedLookupDate = '';
        if (localState.selectedLookupClientId) {
          state.selectedClientId = localState.selectedLookupClientId;
        }
        renderClientsPage(container, state, handlers);
      });
    }

    var lookupDateSelect = container.querySelector('#clients-lookup-date');
    if (lookupDateSelect) {
      lookupDateSelect.addEventListener('change', function (e) {
        localState.selectedLookupDate = e.target.value;
        renderClientsPage(container, state, handlers);
      });
    }

    container.querySelectorAll('[data-client-filter]').forEach(function (btn) {
      btn.addEventListener('click', function () {
        localState.balanceFilter = btn.getAttribute('data-client-filter');
        renderClientsPage(container, state, handlers);
      });
    });

    container.querySelectorAll('[data-client-select]').forEach(function (btn) {
      btn.addEventListener('click', function () {
        state.selectedClientId = btn.getAttribute('data-client-select');
        renderClientsPage(container, state, handlers);
        var dossier = container.querySelector('#clients-dossier-section');
        if (dossier && dossier.scrollIntoView) {
          dossier.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
        }
      });
    });

    container.querySelectorAll('[data-cf-tab]').forEach(function (btn) {
      btn.addEventListener('click', function () {
        localState.activeTab = btn.getAttribute('data-cf-tab');
        renderClientsPage(container, state, handlers);
      });
    });

    var saveNotesBtn = container.querySelector('#cf-save-notes');
    if (saveNotesBtn && selectedClient && fb && fb.localDb) {
      saveNotesBtn.addEventListener('click', function () {
        var newNote = container.querySelector('#cf-notes-input').value.trim();
        fb.localDb.update(fb.COLLECTIONS.CLIENTS, selectedClient.id, { notes: newNote }).then(function () {
          if (handlers && handlers.onNotify) {
            handlers.onNotify('Note enregistrée pour « ' + selectedClient.full_name + ' ».');
          }
          renderClientsPage(container, state, handlers);
        });
      });
    }

    container.querySelectorAll('[data-client-edit]').forEach(function (btn) {
      btn.addEventListener('click', function () {
        localState.editingClientId = btn.getAttribute('data-client-edit');
        localState.modalOpen = true;
        renderClientsPage(container, state, handlers);
      });
    });

    container.querySelectorAll('[data-client-delete]').forEach(function (btn) {
      btn.addEventListener('click', function () {
        var cid = btn.getAttribute('data-client-delete');
        var target = allClients.find(function (c) {
          return c.id === cid;
        });
        var label = target ? target.full_name : cid;
        if (window.confirm('Supprimer le client « ' + label + ' » ?')) {
          fb.localDb.remove(fb.COLLECTIONS.CLIENTS, cid).then(function () {
            if (state.selectedClientId === cid) {
              state.selectedClientId = null;
            }
            if (handlers && handlers.onNotify) {
              handlers.onNotify('Client « ' + label + ' » supprimé.');
            }
            renderClientsPage(container, state, handlers);
          });
        }
      });
    });

    if (localState.modalOpen && editingClient) {
      var closeModal = function () {
        localState.modalOpen = false;
        localState.editingClientId = null;
        renderClientsPage(container, state, handlers);
      };

      var closeBtn = container.querySelector('#client-modal-close');
      var cancelBtn = container.querySelector('#client-modal-cancel');
      var backdrop = container.querySelector('#client-modal-backdrop');
      if (closeBtn) closeBtn.addEventListener('click', closeModal);
      if (cancelBtn) cancelBtn.addEventListener('click', closeModal);
      if (backdrop) {
        backdrop.addEventListener('click', function (e) {
          if (e.target === backdrop) {
            closeModal();
          }
        });
      }

      var form = container.querySelector('#client-form');
      if (form) {
        form.addEventListener('submit', function (e) {
          e.preventDefault();
          var payload = {
            full_name: container.querySelector('#cli-full-name').value.trim(),
            phone: container.querySelector('#cli-phone').value.trim(),
            email: container.querySelector('#cli-email').value.trim(),
            insurance: container.querySelector('#cli-insurance').value,
            city: container.querySelector('#cli-city').value.trim(),
            store_id: container.querySelector('#cli-store').value,
            address: container.querySelector('#cli-address').value.trim(),
            notes: container.querySelector('#cli-notes').value.trim()
          };

          fb.localDb.update(fb.COLLECTIONS.CLIENTS, localState.editingClientId, payload).then(function () {
            localState.modalOpen = false;
            localState.editingClientId = null;
            if (handlers && handlers.onNotify) {
              handlers.onNotify('Client « ' + payload.full_name + ' » mis à jour.');
            }
            renderClientsPage(container, state, handlers);
          });
        });
      }
    }
  }

  window.OPTIGEST_PAGES = window.OPTIGEST_PAGES || {};
  window.OPTIGEST_PAGES.renderClientsPage = renderClientsPage;
})();
