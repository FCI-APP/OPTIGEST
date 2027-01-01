/* ==========================================================================
   OPTIGEST v3.0 — Module 07 : Paiements et factures
   Encaissements en MAD (Espèces, TPE, Virement, Chèque), factures,
   échéances dues et aperçu imprimable. Stockage local temporaire.
   ========================================================================== */

(function () {
  'use strict';

  var STATUS_FILTERS = ['Tous', 'Encaissé', 'Échéance due', 'En retard'];
  var METHODS = ['Espèces', 'TPE', 'Virement', 'Chèque'];

  var localState = {
    statusFilter: 'Tous',
    selectedClientKey: '',
    selectedDateYmd: '',
    modalOpen: false,
    editingId: null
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

  function todayYmd() {
    var d = new Date();
    var y = d.getFullYear();
    var m = String(d.getMonth() + 1).padStart(2, '0');
    var day = String(d.getDate()).padStart(2, '0');
    return y + '-' + m + '-' + day;
  }

  function getStatusClass(status) {
    switch (status) {
      case 'Encaissé':
        return 'status-badge--livree';
      case 'Échéance due':
        return 'status-badge--atelier';
      case 'En retard':
        return 'status-badge--rupture';
      default:
        return 'status-badge--prete';
    }
  }

  function normalizePayment(p, idx) {
    var dPay = p.datePrevuePaiement || p.due_date || p.paid_at || todayYmd();
    return {
      id: p.id || 'pay_' + String(idx + 1).padStart(3, '0'),
      prescription_id: p.prescription_id || '',
      tenant_id: p.tenant_id || 'demo-tenant',
      store_id: p.store_id || 'MAG-A',
      invoice_ref: p.invoice_ref || 'FAC-2026-' + String(2001 + idx),
      order_ref: p.order_ref || '—',
      client_id: p.client_id || '',
      client_name: p.client_name || 'Client',
      visit_date: p.visit_date || p.paid_at || '',
      datePrevuePaiement: dPay,
      due_date: dPay,
      total_ttc: Number(p.total_ttc != null ? p.total_ttc : p.amount_mad || 0),
      due_mad: Number(p.due_mad != null ? p.due_mad : p.status === 'Encaissé' ? 0 : p.amount_mad || 0),
      amount_mad: Number(p.amount_mad || 0),
      payment_method: p.payment_method || 'Espèces',
      paid_at: p.paid_at || todayYmd(),
      status: p.status || 'Encaissé'
    };
  }

  function ensurePaymentsSeeded() {
    var fb = window.OPTIGEST_FIREBASE;
    var data = window.OPTIGEST_DATA;
    if (!fb || !fb.localDb) {
      return (data.PAYMENTS || []).map(normalizePayment);
    }
    var extraDue = [
      {
        id: 'pay_006',
        tenant_id: 'demo-tenant',
        store_id: 'MAG-A',
        invoice_ref: 'FAC-2026-2006',
        order_ref: 'CMD-2026-1047',
        client_id: 'cli_002',
        client_name: 'Youssef El Idrissi',
        amount_mad: 2100,
        payment_method: 'Chèque',
        paid_at: '2026-12-28',
        datePrevuePaiement: '2026-12-28',
        status: 'En retard'
      },
      {
        id: 'pay_007',
        tenant_id: 'demo-tenant',
        store_id: 'MAG-B',
        invoice_ref: 'FAC-2026-2007',
        order_ref: 'CMD-2026-1045',
        client_id: 'cli_004',
        client_name: 'Karim Chraibi',
        amount_mad: 1200,
        payment_method: 'TPE',
        paid_at: '2026-12-29',
        datePrevuePaiement: '2026-12-29',
        status: 'Échéance due'
      }
    ];
    var seeded = (data.PAYMENTS || []).concat(extraDue).map(normalizePayment);
    var stored = fb.localDb.seedIfEmpty(fb.COLLECTIONS.PAYMENTS, seeded).map(normalizePayment);
    var linkedPrsIds = {};
    stored.forEach(function (p) {
      if (p && p.prescription_id) linkedPrsIds[p.prescription_id] = true;
    });
    var prescriptions = fb.localDb.getAll(fb.COLLECTIONS.PRESCRIPTIONS) || [];
    var projected = prescriptions
      .filter(function (p) {
        if (!p || !p.id || linkedPrsIds[p.id]) return false;
        if (typeof fb.getCollectionClearedAt === 'function') {
          var clearedAt = fb.getCollectionClearedAt(p.store_id || 'MAG-A', fb.COLLECTIONS.PAYMENTS);
          if (clearedAt) {
            var pTs = String(p.updated_at || p.created_at || '');
            if (!pTs || pTs <= clearedAt) return false;
          }
        }
        return true;
      })
      .map(function (p, idx) {
        var wfPay = (p.workflowStatus && p.workflowStatus.paiement) || {};
        var total = Number(p.total_ttc || 0);
        var paid = Number(p.advance_paid || 0);
        var due = Number(p.balance_due != null ? p.balance_due : Math.max(0, total - paid));
        var dPay = p.datePrevuePaiement || wfPay.datePrevue || p.datePrevueLivraison || p.estimated_delivery_date || p.visit_date || todayYmd();
        var st = wfPay.status || (due <= 0 ? 'Encaissé' : dPay < todayYmd() ? 'En retard' : 'Échéance due');
        return normalizePayment(
          {
            id: 'pay_' + String(p.id).replace(/^prs_/, ''),
            prescription_id: p.id,
            tenant_id: p.tenant_id || 'demo-tenant',
            store_id: p.store_id || 'MAG-A',
            invoice_ref: 'FAC-' + String(p.id).slice(-6).toUpperCase(),
            order_ref: 'PRS-' + String(p.id).slice(-6).toUpperCase(),
            client_id: p.client_id || '',
            client_name: p.client_name || 'Client',
            visit_date: p.visit_date || '',
            datePrevuePaiement: dPay,
            due_date: dPay,
            total_ttc: total,
            due_mad: due,
            amount_mad: due > 0 ? due : total,
            payment_method: 'Espèces',
            paid_at: wfPay.lastPaymentAt || p.visit_date || todayYmd(),
            status: st
          },
          idx
        );
      });
    return projected.concat(stored);
  }

  function getClientsList() {
    var fb = window.OPTIGEST_FIREBASE;
    var data = window.OPTIGEST_DATA;
    if (!fb || !fb.localDb) {
      return (data.CLIENTS || []).slice();
    }
    return fb.localDb.seedIfEmpty(fb.COLLECTIONS.CLIENTS, data.CLIENTS || []);
  }

  function generateNextInvoiceRef(allPayments) {
    var year = new Date().getFullYear();
    var maxSeq = 2007;
    allPayments.forEach(function (p) {
      var match = String(p.invoice_ref || '').match(/(\d+)$/);
      if (match) {
        var n = parseInt(match[1], 10);
        if (n > maxSeq) {
          maxSeq = n;
        }
      }
    });
    return 'FAC-' + year + '-' + String(maxSeq + 1);
  }

  function renderPaymentsPage(container, state, handlers) {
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

    var allPayments = ensurePaymentsSeeded();
    var allClients = getClientsList();
    var storePayments = allPayments.filter(function (p) {
      return state.storeId === 'ALL' || p.store_id === state.storeId;
    });

    var collectedMad = storePayments
      .filter(function (p) {
        return p.status === 'Encaissé';
      })
      .reduce(function (sum, p) {
        return sum + Number(p.amount_mad || 0);
      }, 0);

    var dueList = storePayments.filter(function (p) {
      return p.status === 'Échéance due' || p.status === 'En retard';
    });

    var dueMad = dueList.reduce(function (sum, p) {
      return sum + Number(p.amount_mad || 0);
    }, 0);

    var lateCount = storePayments.filter(function (p) {
      return p.status === 'En retard';
    }).length;

    var cf = window.OPTIGEST_CLIENT_FILTER;
    var combinedQuery = (state.searchQuery || '').trim().toLowerCase();
    var filteredPayments = storePayments.filter(function (p) {
      var matchStatus = localState.statusFilter === 'Tous' || p.status === localState.statusFilter;
      var matchClientDate = !cf || cf.matchesRecord(p, localState.selectedClientKey, localState.selectedDateYmd);
      var matchSearch =
        !combinedQuery ||
        String(p.invoice_ref || '').toLowerCase().indexOf(combinedQuery) !== -1 ||
        String(p.order_ref || '').toLowerCase().indexOf(combinedQuery) !== -1 ||
        String(p.client_name || '').toLowerCase().indexOf(combinedQuery) !== -1 ||
        String(p.payment_method || '').toLowerCase().indexOf(combinedQuery) !== -1;
      return matchStatus && matchClientDate && matchSearch;
    });

    var editingItem = localState.editingId
      ? allPayments.find(function (p) {
          return p.id === localState.editingId;
        })
      : null;

    var filterButtonsHtml = STATUS_FILTERS.map(function (st) {
      var cls = localState.statusFilter === st ? ' is-active' : '';
      return (
        '<button type="button" class="filter-pill' +
        cls +
        '" data-pay-filter="' +
        escapeHtml(st) +
        '">' +
        escapeHtml(st) +
        '</button>'
      );
    }).join('');

    var rowsHtml = '';
    if (filteredPayments.length === 0) {
      rowsHtml =
        '<tr><td colspan="' +
        (state.storeId === 'ALL' ? '9' : '8') +
        '" class="table-empty">Aucun paiement ou facture ne correspond aux critères.</td></tr>';
    } else {
      rowsHtml = filteredPayments
        .map(function (p) {
          return (
            '<tr>' +
            '<td><span class="data-table__ref">' +
            escapeHtml(p.invoice_ref) +
            '</span></td>' +
            '<td><span class="data-table__client">' +
            escapeHtml(p.client_name) +
            '</span></td>' +
            '<td>' +
            escapeHtml(p.order_ref || '—') +
            '</td>' +
            (state.storeId === 'ALL'
              ? '<td>' + escapeHtml(storeMap[p.store_id] || p.store_id) + '</td>'
              : '') +
            '<td>' +
            escapeHtml(p.payment_method) +
            '</td>' +
            '<td class="data-table__amount tabular-nums">' +
            escapeHtml(data.formatMad(p.amount_mad)) +
            '</td>' +
            '<td class="tabular-nums">' +
            escapeHtml(formatDateFr(p.datePrevuePaiement || p.due_date || p.paid_at)) +
            (window.OPTIGEST_COMM && window.OPTIGEST_COMM.renderDelayBadgeHtml
              ? '<div style="margin-top:4px;">' +
                window.OPTIGEST_COMM.renderDelayBadgeHtml(
                  p.datePrevuePaiement || p.due_date || p.paid_at,
                  p.status === 'Encaissé',
                  'Soldé'
                ) +
                '</div>'
              : '') +
            '</td>' +
            '<td><span class="status-badge ' +
            getStatusClass(p.status) +
            '"><span class="status-badge__dot" aria-hidden="true"></span>' +
            escapeHtml(p.status) +
            '</span>' +
            (window.OPTIGEST_COMM
              ? '<div style="margin-top:4px;">' +
                window.OPTIGEST_COMM.renderReminderBadgeHtml(p.invoice_ref || p.order_ref, p.client_name, p.store_id || state.storeId) +
                '</div>'
              : '') +
            '</td>' +
            '<td>' +
            '<div class="table-actions">' +
            (p.status !== 'Encaissé'
              ? '<button type="button" class="btn btn--primary btn--sm" data-pay-collect="' +
                escapeHtml(p.id) +
                '">Encaisser</button>'
              : '') +
            '<button type="button" class="btn btn--primary btn--sm" data-pay-wa="' +
            escapeHtml(p.id) +
            '">WhatsApp</button>' +
            '<button type="button" class="btn btn--secondary btn--sm" data-pay-sms="' +
            escapeHtml(p.id) +
            '">SMS</button>' +
            '<button type="button" class="btn btn--secondary btn--sm" data-pay-edit="' +
            escapeHtml(p.id) +
            '">Modifier</button>' +
            '<button type="button" class="btn btn--danger-outline btn--sm" data-pay-delete="' +
            escapeHtml(p.id) +
            '">Supprimer</button>' +
            '</div>' +
            '</td>' +
            '</tr>'
          );
        })
        .join('');
    }

    var selectableClients = allClients.filter(function (c) {
      return state.storeId === 'ALL' || c.store_id === state.storeId;
    });
    if (selectableClients.length === 0) {
      selectableClients = allClients;
    }

    var clientOptionsHtml = selectableClients
      .map(function (c) {
        var sel = editingItem && (editingItem.client_id === c.id || editingItem.client_name === c.full_name) ? ' selected' : '';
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

    var defaultModalStore =
      editingItem && editingItem.store_id
        ? editingItem.store_id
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

    var methodOptionsHtml = METHODS.map(function (m) {
      var sel = editingItem && editingItem.payment_method === m ? ' selected' : '';
      return '<option value="' + escapeHtml(m) + '"' + sel + '>' + escapeHtml(m) + '</option>';
    }).join('');

    var statusOptionsHtml = STATUS_FILTERS.slice(1)
      .map(function (st) {
        var sel = editingItem && editingItem.status === st ? ' selected' : '';
        return '<option value="' + escapeHtml(st) + '"' + sel + '>' + escapeHtml(st) + '</option>';
      })
      .join('');

    var modalHtml = localState.modalOpen
      ? '<div class="modal-backdrop" id="pay-modal-backdrop">' +
        '<div class="modal-card" role="dialog" aria-modal="true" aria-labelledby="pay-modal-title">' +
        '<div class="modal-card__header">' +
        '<h2 class="modal-card__title" id="pay-modal-title">' +
        (editingItem ? 'Modifier la facture ' + escapeHtml(editingItem.invoice_ref) : 'Nouveau paiement / Facture') +
        '</h2>' +
        '<button type="button" class="modal-card__close" id="pay-modal-close" aria-label="Fermer">&times;</button>' +
        '</div>' +
        '<form id="pay-form" class="modal-form">' +
        '<div class="modal-form__grid">' +
        '<div class="auth-form__field">' +
        '<label for="pay-client-id">Client *</label>' +
        '<select id="pay-client-id" required>' +
        clientOptionsHtml +
        '</select>' +
        '</div>' +
        '<div class="auth-form__field">' +
        '<label for="pay-store">Magasin (store_id)</label>' +
        '<select id="pay-store">' +
        storeOptionsHtml +
        '</select>' +
        '</div>' +
        '<div class="auth-form__field">' +
        '<label for="pay-order-ref">Réf. commande *</label>' +
        '<input type="text" id="pay-order-ref" required placeholder="Ex. CMD-2026-1048" value="' +
        escapeHtml(editingItem ? editingItem.order_ref : '') +
        '">' +
        '</div>' +
        '<div class="auth-form__field">' +
        '<label for="pay-amount">Montant (MAD) *</label>' +
        '<input type="number" id="pay-amount" required min="1" step="1" placeholder="1500" value="' +
        escapeHtml(editingItem ? editingItem.amount_mad : '') +
        '">' +
        '</div>' +
        '<div class="auth-form__field">' +
        '<label for="pay-method">Mode de paiement</label>' +
        '<select id="pay-method">' +
        methodOptionsHtml +
        '</select>' +
        '</div>' +
        '<div class="auth-form__field">' +
        '<label for="pay-status">Statut</label>' +
        '<select id="pay-status">' +
        statusOptionsHtml +
        '</select>' +
        '</div>' +
        '<div class="auth-form__field">' +
        '<label for="pay-date">Date</label>' +
        '<input type="date" id="pay-date" required value="' +
        escapeHtml(editingItem ? editingItem.paid_at : todayYmd()) +
        '">' +
        '</div>' +
        '</div>' +
        '<div class="modal-card__footer">' +
        '<button type="button" class="btn btn--secondary" id="pay-modal-cancel">Annuler</button>' +
        '<button type="submit" class="btn btn--primary">' +
        (editingItem ? 'Enregistrer les modifications' : 'Enregistrer la facture') +
        '</button>' +
        '</div>' +
        '</form>' +
        '</div>' +
        '</div>'
      : '';

    var paymentAlertsHtml =
      '<section class="alerts-box" aria-label="Alertes échéances et impayés">' +
      '<div class="alerts-box__header">' +
      '<h2 class="alerts-box__title">Alertes Paiements &amp; Échéances (' +
      dueList.length +
      ' facture(s) à relancer)</h2>' +
      '</div>' +
      (window.OPTIGEST_COMM ? window.OPTIGEST_COMM.renderSenderBarHtml(state.storeId, 'pay') : '') +
      (dueList.length > 0
        ? '<div class="alerts-box__list">' +
          dueList
            .slice(0, 5)
            .map(function (p) {
              return (
                '<div class="alerts-box__item">' +
                '<div style="display:flex;align-items:center;gap:8px;flex-wrap:wrap;"><strong>' +
                escapeHtml(p.invoice_ref) +
                ' — ' +
                escapeHtml(p.client_name) +
                '</strong> · Montant : <strong>' +
                escapeHtml(data.formatMad(p.amount_mad)) +
                '</strong> · Mode : ' +
                escapeHtml(p.payment_method || 'Espèces') +
                ' · <span class="status-badge ' +
                getStatusClass(p.status) +
                '">' +
                escapeHtml(p.status) +
                '</span>' +
                (window.OPTIGEST_COMM
                  ? window.OPTIGEST_COMM.renderReminderBadgeHtml(p.invoice_ref || p.order_ref, p.client_name, p.store_id || state.storeId)
                  : '') +
                '</div>' +
                '<div style="display:flex;gap:6px;">' +
                '<button type="button" class="btn btn--primary btn--sm" data-pay-wa="' +
                escapeHtml(p.id) +
                '">WhatsApp</button>' +
                '<button type="button" class="btn btn--secondary btn--sm" data-pay-sms="' +
                escapeHtml(p.id) +
                '">SMS</button>' +
                '</div>' +
                '</div>'
              );
            })
            .join('') +
          '</div>'
        : '<div style="font-size:13px;color:var(--color-text-secondary);">Aucune facture en retard ou échéance due actuellement.</div>') +
      '</section>';

    container.innerHTML =
      '<section aria-labelledby="payments-heading">' +
      '<div class="page-header">' +
      '<div class="page-header__title-group">' +
      '<div class="page-title-row">' +
      '<h1 class="page-title" id="payments-heading">Paiements et factures</h1>' +
      '</div>' +
      '<p class="page-subtitle">Suivi des encaissements, factures et échéances en MAD pour <strong>' +
      escapeHtml(activeStore.name) +
      '</strong>.</p>' +
      '</div>' +
      '<div class="quick-actions">' +
      '<button type="button" class="btn btn--primary" id="btn-new-payment">+ Nouveau paiement</button>' +
      '</div>' +
      '</div>' +
      (window.OPTIGEST_AI_BANNER
        ? window.OPTIGEST_AI_BANNER.renderHtml({
            sheetId: 'payments',
            sheetLabel: 'Paiements et factures',
            storeId: state.storeId
          })
        : '') +
      paymentAlertsHtml +
      '<div class="kpi-grid kpi-grid--four" aria-label="Indicateurs paiements">' +
      '<article class="kpi-card kpi-card--success">' +
      '<div class="kpi-card__top"><span class="kpi-card__label">Total encaissé</span></div>' +
      '<div class="kpi-card__value tabular-nums">' +
      escapeHtml(data.formatMad(collectedMad)) +
      '</div>' +
      '<div class="kpi-card__meta"><span>Règlements validés</span><span class="kpi-card__status kpi-card__status--success">MAD</span></div>' +
      '</article>' +
      '<article class="kpi-card kpi-card--primary">' +
      '<div class="kpi-card__top"><span class="kpi-card__label">Factures émises</span></div>' +
      '<div class="kpi-card__value tabular-nums">' +
      storePayments.length +
      '</div>' +
      '<div class="kpi-card__meta"><span>' +
      escapeHtml(activeStore.shortName) +
      '</span><span class="kpi-card__status kpi-card__status--primary">Pièces comptables</span></div>' +
      '</article>' +
      '<article class="kpi-card kpi-card--warning">' +
      '<div class="kpi-card__top"><span class="kpi-card__label">Échéances dues</span></div>' +
      '<div class="kpi-card__value tabular-nums">' +
      escapeHtml(data.formatMad(dueMad)) +
      '</div>' +
      '<div class="kpi-card__meta"><span>' +
      dueList.length +
      ' échéance(s)</span><span class="kpi-card__status kpi-card__status--warning">À recouvrer</span></div>' +
      '</article>' +
      '<article class="kpi-card ' +
      (lateCount > 0 ? 'kpi-card--danger' : 'kpi-card--success') +
      '">' +
      '<div class="kpi-card__top"><span class="kpi-card__label">Échéances en retard</span></div>' +
      '<div class="kpi-card__value tabular-nums">' +
      lateCount +
      '</div>' +
      '<div class="kpi-card__meta"><span>Relance prioritaire</span><span class="kpi-card__status ' +
      (lateCount > 0 ? 'kpi-card__status--danger' : 'kpi-card__status--success') +
      '">' +
      (lateCount > 0 ? 'Retard détecté' : 'Aucun retard') +
      '</span></div>' +
      '</article>' +
      '</div>' +
      '<section class="panel-card" aria-labelledby="pay-table-title">' +
      '<div class="panel-card__header">' +
      '<div>' +
      '<h2 class="panel-card__title" id="pay-table-title">Journal des paiements &amp; factures (' +
      filteredPayments.length +
      ')</h2>' +
      '<p class="panel-card__subtitle">Encaissez une échéance en 1 clic ou filtrez par statut.</p>' +
      '</div>' +
      '<div class="clients-toolbar">' +
      (cf ? cf.renderFilterControlsHtml('pay', state.storeId, localState.selectedClientKey, localState.selectedDateYmd) : '') +
      '</div>' +
      '</div>' +
      '<div class="panel-card__subbar">' +
      '<div class="table-toolbar" role="group" aria-label="Filtrer par statut de paiement">' +
      filterButtonsHtml +
      '</div>' +
      '</div>' +
      '<div class="table-wrap">' +
      '<table class="data-table">' +
      '<thead>' +
      '<tr>' +
      '<th>Facture</th>' +
      '<th>Nom &amp; Prénom</th>' +
      '<th>Commande</th>' +
      (state.storeId === 'ALL' ? '<th>Magasin</th>' : '') +
      '<th>Mode</th>' +
      '<th>Montant</th>' +
      '<th>Échéance / Paiement</th>' +
      '<th>Statut</th>' +
      '<th>Actions</th>' +
      '</tr>' +
      '</thead>' +
      '<tbody>' +
      rowsHtml +
      '</tbody>' +
      '</table>' +
      '</div>' +
      '</section>' +
      modalHtml +
      '</section>';

    var newBtn = container.querySelector('#btn-new-payment');
    if (newBtn) {
      newBtn.addEventListener('click', function () {
        localState.editingId = null;
        localState.modalOpen = true;
        renderPaymentsPage(container, state, handlers);
      });
    }

    if (cf) {
      cf.bindFilterControls(container, 'pay', localState, function () {
        renderPaymentsPage(container, state, handlers);
      });
    }

    container.querySelectorAll('[data-pay-filter]').forEach(function (btn) {
      btn.addEventListener('click', function () {
        localState.statusFilter = btn.getAttribute('data-pay-filter');
        renderPaymentsPage(container, state, handlers);
      });
    });

    container.querySelectorAll('[data-pay-collect]').forEach(function (btn) {
      btn.addEventListener('click', function () {
        if (btn.disabled) return;
        btn.disabled = true;
        var pid = btn.getAttribute('data-pay-collect');
        var target = allPayments.find(function (p) {
          return p.id === pid;
        });
        if (!target) {
          btn.disabled = false;
          return;
        }
        var todayStr = todayYmd();
        var prsId = target.prescription_id || '';
        var pPay = fb.localDb.update(fb.COLLECTIONS.PAYMENTS, pid, {
          status: 'Encaissé',
          due_mad: 0,
          paid_at: todayStr
        });
        var pWf =
          prsId && typeof fb.updatePrescriptionWorkflow === 'function'
            ? fb.updatePrescriptionWorkflow(prsId, 'paiement', {
                status: 'Encaissé',
                dueMad: 0,
                paidMad: Number(target.total_ttc || target.amount_mad || 0),
                lastPaymentAt: todayStr
              })
            : Promise.resolve();
        Promise.all([pPay, pWf]).then(function () {
          if (handlers && handlers.onNotify) {
            handlers.onNotify(target.invoice_ref + ' encaissée (' + data.formatMad(target.amount_mad) + ').');
          }
          renderPaymentsPage(container, state, handlers);
        });
      });
    });

    container.querySelectorAll('[data-pay-edit]').forEach(function (btn) {
      btn.addEventListener('click', function () {
        localState.editingId = btn.getAttribute('data-pay-edit');
        localState.modalOpen = true;
        renderPaymentsPage(container, state, handlers);
      });
    });

    container.querySelectorAll('[data-pay-delete]').forEach(function (btn) {
      btn.addEventListener('click', function () {
        var pid = btn.getAttribute('data-pay-delete');
        var target = allPayments.find(function (p) {
          return p.id === pid;
        });
        var label = target ? target.invoice_ref : pid;
        if (window.confirm('Supprimer la pièce « ' + label + ' » du stockage local ?')) {
          fb.localDb.remove(fb.COLLECTIONS.PAYMENTS, pid).then(function () {
            if (handlers && handlers.onNotify) {
              handlers.onNotify('Facture « ' + label + ' » supprimée.');
            }
            renderPaymentsPage(container, state, handlers);
          });
        }
      });
    });

    if (localState.modalOpen) {
      var closeModal = function () {
        localState.modalOpen = false;
        localState.editingId = null;
        renderPaymentsPage(container, state, handlers);
      };

      var closeBtn = container.querySelector('#pay-modal-close');
      var cancelBtn = container.querySelector('#pay-modal-cancel');
      var backdrop = container.querySelector('#pay-modal-backdrop');
      if (closeBtn) closeBtn.addEventListener('click', closeModal);
      if (cancelBtn) cancelBtn.addEventListener('click', closeModal);
      if (backdrop) {
        backdrop.addEventListener('click', function (e) {
          if (e.target === backdrop) {
            closeModal();
          }
        });
      }

      var form = container.querySelector('#pay-form');
      if (form) {
        form.addEventListener('submit', function (e) {
          e.preventDefault();
          var clientId = container.querySelector('#pay-client-id').value;
          var clientObj = allClients.find(function (c) {
            return c.id === clientId;
          });

          var payload = {
            client_id: clientId,
            client_name: clientObj ? clientObj.full_name : 'Client',
            store_id: container.querySelector('#pay-store').value,
            order_ref: container.querySelector('#pay-order-ref').value.trim().toUpperCase(),
            amount_mad: Math.max(1, Number(container.querySelector('#pay-amount').value || 0)),
            payment_method: container.querySelector('#pay-method').value,
            status: container.querySelector('#pay-status').value,
            paid_at: container.querySelector('#pay-date').value || todayYmd()
          };

          if (localState.editingId) {
            fb.localDb.update(fb.COLLECTIONS.PAYMENTS, localState.editingId, payload).then(function () {
              localState.modalOpen = false;
              localState.editingId = null;
              if (handlers && handlers.onNotify) {
                handlers.onNotify('Facture « ' + editingItem.invoice_ref + ' » mise à jour.');
              }
              renderPaymentsPage(container, state, handlers);
            });
          } else {
            payload.invoice_ref = generateNextInvoiceRef(allPayments);
            fb.localDb.create(fb.COLLECTIONS.PAYMENTS, payload).then(function () {
              localState.modalOpen = false;
              if (handlers && handlers.onNotify) {
                handlers.onNotify('Facture « ' + payload.invoice_ref + ' » enregistrée.');
              }
              renderPaymentsPage(container, state, handlers);
            });
          }
        });
      }
    }

    function sendPaymentComm(id, channel) {
      var pay = storePayments.find(function (x) {
        return x.id === id;
      });
      if (!pay || !window.OPTIGEST_COMM) return;
      var amt = Math.round(Number(pay.amount_mad || 0));
      var msg =
        pay.status === 'Encaissé'
          ? 'Bonjour ' + pay.client_name + ', votre règlement de ' + amt + ' MAD (' + pay.invoice_ref + ') est bien enregistré. Merci !'
          : 'Bonjour ' +
            pay.client_name +
            ', rappel courtois concernant la facture ' +
            pay.invoice_ref +
            ' (' +
            pay.status +
            ') d’un montant de ' +
            amt +
            ' MAD (mode : ' +
            (pay.payment_method || 'Espèces') +
            '). Merci de régulariser dès que possible.';
      var payload = {
        storeId: pay.store_id || state.storeId,
        tenantId: state.tenantId,
        clientId: pay.client_id || '',
        clientName: pay.client_name || 'Client',
        visitDate: pay.visit_date || pay.paid_at || '',
        orderRef: pay.invoice_ref || pay.order_ref || 'FAC',
        reminderType: pay.status === 'Encaissé' ? 'Confirmation paiement' : 'Échéance / Solde dû',
        dueMad: pay.status === 'Encaissé' ? 0 : amt,
        message: msg,
        onNotify: function (m) {
          if (handlers && handlers.onNotify) handlers.onNotify(m);
        },
        onDone: function () {
          renderPaymentsPage(container, state, handlers);
        }
      };
      if (channel === 'wa') window.OPTIGEST_COMM.sendWhatsApp(payload);
      else window.OPTIGEST_COMM.sendSms(payload);
    }

    if (window.OPTIGEST_COMM && window.OPTIGEST_COMM.bindSenderBarEvents) {
      window.OPTIGEST_COMM.bindSenderBarEvents(
        container,
        state.storeId,
        'pay',
        handlers && handlers.onNotify,
        function () {
          renderPaymentsPage(container, state, handlers);
        }
      );
    }

    container.querySelectorAll('[data-pay-wa]').forEach(function (btn) {
      btn.addEventListener('click', function () {
        sendPaymentComm(btn.getAttribute('data-pay-wa'), 'wa');
      });
    });

    container.querySelectorAll('[data-pay-sms]').forEach(function (btn) {
      btn.addEventListener('click', function () {
        sendPaymentComm(btn.getAttribute('data-pay-sms'), 'sms');
      });
    });

    if (window.OPTIGEST_AI_BANNER) {
      window.OPTIGEST_AI_BANNER.bindEvents(container, {
        sheetId: 'payments',
        sheetLabel: 'Paiements et factures',
        storeId: state.storeId,
        tenantId: state.tenantId,
        onRerender: function () {
          renderPaymentsPage(container, state, handlers);
        },
        onNotify: function (msg) {
          if (handlers && handlers.onNotify) handlers.onNotify(msg);
        },
        getDefaultTarget: function () {
          var first = dueList[0] || storePayments[0] || {};
          return {
            clientId: first.client_id || '',
            clientName: first.client_name || 'Client',
            orderRef: first.invoice_ref || 'FAC'
          };
        },
        getContextSummary: function () {
          return JSON.stringify(
            storePayments.slice(0, 20).map(function (p) {
              return { invoice_ref: p.invoice_ref, client: p.client_name, amount_mad: p.amount_mad, method: p.payment_method, status: p.status, paid_at: p.paid_at };
            })
          );
        }
      });
    }
  }

  window.OPTIGEST_PAGES = window.OPTIGEST_PAGES || {};
  window.OPTIGEST_PAGES.renderPaymentsPage = renderPaymentsPage;
})();
