/* ==========================================================================
   OPTIGEST v3.0 — Module Comptabilité & Trésorerie
   Filtres temporels (Journalier, Mensuel, Annuel, Période personnalisée),
   5 KPI (Encaissements, Dettes clients, Décaissements, Dettes fournisseurs,
   Solde net), graphique comparatif SVG, 3 onglets de détail et Export CSV.
   Structure compatible Firestore (tenant_id, store_id) + localStorage.
   ========================================================================== */

(function () {
  'use strict';

  var SUPPLIER_COLLECTION = 'supplier_payments';
  var CLIENT_LEDGER_COLLECTION = 'client_ledger';

  var MONTH_NAMES_FR = [
    'Janvier', 'Février', 'Mars', 'Avril', 'Mai', 'Juin',
    'Juillet', 'Août', 'Septembre', 'Octobre', 'Novembre', 'Décembre'
  ];

  var localState = {
    periodMode: 'monthly', // 'daily' | 'monthly' | 'annual' | 'custom'
    dailyDate: '2026-12-27',
    monthValue: '2026-12',
    yearValue: '2026',
    customStart: '2026-12-01',
    customEnd: '2026-12-27',
    activeTab: 'clients', // 'clients' | 'suppliers' | 'summary'
    clientStatusFilter: 'Tous',
    selectedClientKey: '',
    selectedDateYmd: '',
    supplierModalOpen: false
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

  function formatShortDate(ymd) {
    if (!ymd || ymd.length < 10) {
      return ymd || '';
    }
    return ymd.slice(8, 10) + '/' + ymd.slice(5, 7);
  }

  function ensureSeeded(collectionName, seedArray) {
    var fb = window.OPTIGEST_FIREBASE;
    if (!fb || !fb.localDb) {
      return (seedArray || []).slice();
    }
    return fb.localDb.seedIfEmpty(collectionName, seedArray || []);
  }

  function matchesPeriod(dateStr) {
    if (!dateStr) {
      return false;
    }
    if (localState.periodMode === 'daily') {
      return dateStr === localState.dailyDate;
    }
    if (localState.periodMode === 'monthly') {
      return dateStr.slice(0, 7) === localState.monthValue;
    }
    if (localState.periodMode === 'annual') {
      return dateStr.slice(0, 4) === localState.yearValue;
    }
    // custom
    var start = localState.customStart || '0000-01-01';
    var end = localState.customEnd || '9999-12-31';
    return dateStr >= start && dateStr <= end;
  }

  function getPeriodLabel() {
    if (localState.periodMode === 'daily') {
      return 'Journée du ' + formatDateFr(localState.dailyDate);
    }
    if (localState.periodMode === 'monthly') {
      var parts = localState.monthValue.split('-');
      var mIdx = parseInt(parts[1], 10) - 1;
      return (MONTH_NAMES_FR[mIdx] || parts[1]) + ' ' + parts[0];
    }
    if (localState.periodMode === 'annual') {
      return 'Année ' + localState.yearValue;
    }
    return 'Du ' + formatDateFr(localState.customStart) + ' au ' + formatDateFr(localState.customEnd);
  }

  function getClientBadgeClass(status) {
    if (status === 'Soldé') return 'status-badge--livree';
    if (status === 'Partiel') return 'status-badge--atelier';
    return 'status-badge--rupture';
  }

  function getSupplierBadgeClass(status) {
    if (status === 'Payé') return 'status-badge--livree';
    if (status === 'Partiel') return 'status-badge--atelier';
    return 'status-badge--rupture';
  }

  function buildPeriodicSummary(clientRows, supplierRows) {
    var byMonth = localState.periodMode === 'annual';
    var map = {};

    function ensureBucket(key, label) {
      if (!map[key]) {
        map[key] = {
          key: key,
          label: label,
          received: 0,
          clientDebt: 0,
          supplierPaid: 0,
          supplierDebt: 0
        };
      }
      return map[key];
    }

    clientRows.forEach(function (c) {
      var key = byMonth ? c.date.slice(0, 7) : c.date;
      var label = byMonth
        ? (MONTH_NAMES_FR[parseInt(key.slice(5, 7), 10) - 1] || key) + ' ' + key.slice(0, 4)
        : formatDateFr(key);
      var b = ensureBucket(key, label);
      var total = Number(c.total_mad || 0);
      var rec = Number(c.received_mad || 0);
      b.received += rec;
      b.clientDebt += Math.max(0, total - rec);
    });

    supplierRows.forEach(function (s) {
      var key = byMonth ? s.date.slice(0, 7) : s.date;
      var label = byMonth
        ? (MONTH_NAMES_FR[parseInt(key.slice(5, 7), 10) - 1] || key) + ' ' + key.slice(0, 4)
        : formatDateFr(key);
      var b = ensureBucket(key, label);
      var total = Number(s.total_mad || 0);
      var paid = Number(s.paid_mad || 0);
      b.supplierPaid += paid;
      b.supplierDebt += Math.max(0, total - paid);
    });

    return Object.keys(map)
      .sort()
      .map(function (k) {
        var row = map[k];
        row.net = row.received - row.supplierPaid;
        row.shortLabel = byMonth
          ? (MONTH_NAMES_FR[parseInt(k.slice(5, 7), 10) - 1] || k).slice(0, 4)
          : formatShortDate(k);
        return row;
      });
  }

  function renderComparativeChart(container, summaryRows) {
    if (!container) {
      return;
    }
    var formatMad = window.OPTIGEST_DATA.formatMad;
    if (!summaryRows || summaryRows.length === 0) {
      container.innerHTML = '<div class="table-empty">Aucune opération sur cette période pour afficher le graphique.</div>';
      return;
    }

    var svgW = 820;
    var svgH = 240;
    var padTop = 20;
    var padRight = 24;
    var padBottom = 38;
    var padLeft = 64;
    var plotW = svgW - padLeft - padRight;
    var plotH = svgH - padTop - padBottom;

    var maxVal = 1000;
    summaryRows.forEach(function (r) {
      if (r.received > maxVal) maxVal = r.received;
      if (r.supplierPaid > maxVal) maxVal = r.supplierPaid;
    });
    var niceMax = Math.ceil((maxVal * 1.15) / 1000) * 1000;

    var gridHtml = '';
    for (var i = 0; i <= 4; i++) {
      var ratio = i / 4;
      var y = padTop + plotH - ratio * plotH;
      var tickVal = Math.round(niceMax * ratio);
      var tickLabel = tickVal === 0 ? '0' : (tickVal / 1000).toFixed(tickVal % 1000 === 0 ? 0 : 1).replace('.', ',') + 'k';
      gridHtml +=
        '<line x1="' + padLeft + '" y1="' + y.toFixed(1) + '" x2="' + (svgW - padRight) + '" y2="' + y.toFixed(1) + '" stroke="#DCE6E9" stroke-dasharray="' + (i === 0 ? '0' : '4 4') + '" stroke-width="1"/>' +
        '<text x="' + (padLeft - 10) + '" y="' + (y + 4).toFixed(1) + '" text-anchor="end" fill="#6C858D" font-size="11.5">' + tickLabel + '</text>';
    }

    var groupW = plotW / summaryRows.length;
    var barW = Math.min(26, Math.max(8, (groupW - 14) / 2));

    var barsHtml = summaryRows
      .map(function (r, idx) {
        var cx = padLeft + idx * groupW + groupW / 2;
        var hRec = (r.received / niceMax) * plotH;
        var hSup = (r.supplierPaid / niceMax) * plotH;
        var yRec = padTop + plotH - hRec;
        var ySup = padTop + plotH - hSup;

        return (
          '<g class="acc-bar-group" data-idx="' + idx + '" style="cursor:pointer;">' +
          '<rect x="' + (cx - barW - 2).toFixed(1) + '" y="' + yRec.toFixed(1) + '" width="' + barW.toFixed(1) + '" height="' + Math.max(hRec, 2).toFixed(1) + '" rx="4" fill="#2E9E63"/>' +
          '<rect x="' + (cx + 2).toFixed(1) + '" y="' + ySup.toFixed(1) + '" width="' + barW.toFixed(1) + '" height="' + Math.max(hSup, 2).toFixed(1) + '" rx="4" fill="#D9822B"/>' +
          '<text x="' + cx.toFixed(1) + '" y="' + (svgH - 12) + '" text-anchor="middle" fill="#6C858D" font-size="11">' + escapeHtml(r.shortLabel) + '</text>' +
          '</g>'
        );
      })
      .join('');

    container.innerHTML =
      '<svg class="chart-svg" viewBox="0 0 ' + svgW + ' ' + svgH + '" role="img" aria-label="Graphique comparatif Encaissements vs Paiements fournisseurs">' +
      gridHtml +
      barsHtml +
      '</svg>' +
      '<div class="chart-tooltip tabular-nums" id="acc-chart-tooltip" aria-live="polite"></div>';

    var tooltip = container.querySelector('#acc-chart-tooltip');
    container.querySelectorAll('.acc-bar-group').forEach(function (g) {
      var idx = Number(g.getAttribute('data-idx'));
      var row = summaryRows[idx];
      g.addEventListener('mouseenter', function () {
        if (!tooltip || !row) return;
        tooltip.innerHTML =
          '<strong>' + escapeHtml(row.label) + '</strong> · Encaissé : ' +
          escapeHtml(formatMad(row.received)) + ' · Fournisseurs : ' + escapeHtml(formatMad(row.supplierPaid));
        tooltip.classList.add('is-visible');
      });
      g.addEventListener('mouseleave', function () {
        if (tooltip) tooltip.classList.remove('is-visible');
      });
    });
  }

  function exportCsv(clientRows, supplierRows, periodLabel, storeLabel) {
    var lines = [
      ['Type', 'Date', 'Référence / Facture', 'Tiers (Client / Fournisseur)', 'Montant total (MAD)', 'Montant réglé (MAD)', 'Reste à payer (MAD)', 'Mode', 'Statut'].join(';')
    ];

    clientRows.forEach(function (c) {
      var total = Number(c.total_mad || 0);
      var rec = Number(c.received_mad || 0);
      var due = Math.max(0, total - rec);
      lines.push([
        'Client (Encaissement)',
        formatDateFr(c.date),
        c.doc_ref,
        c.client_name,
        total,
        rec,
        due,
        c.payment_method,
        c.status
      ].map(function (v) { return '"' + String(v).replace(/"/g, '""') + '"'; }).join(';'));
    });

    supplierRows.forEach(function (s) {
      var total = Number(s.total_mad || 0);
      var paid = Number(s.paid_mad || 0);
      var due = Math.max(0, total - paid);
      lines.push([
        'Fournisseur (Décaissement)',
        formatDateFr(s.date),
        s.invoice_ref,
        s.supplier_name,
        total,
        paid,
        due,
        s.payment_method,
        s.status
      ].map(function (v) { return '"' + String(v).replace(/"/g, '""') + '"'; }).join(';'));
    });

    var csvContent = '\uFEFF' + lines.join('\r\n');
    var blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
    var url = URL.createObjectURL(blob);
    var a = document.createElement('a');
    a.href = url;
    a.download = 'OPTIGEST_Tresorerie_' + storeLabel.replace(/\s+/g, '_') + '_' + periodLabel.replace(/[^a-zA-Z0-9_-]/g, '_') + '.csv';
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
  }

  function renderAccountingPage(container, state, handlers) {
    var data = window.OPTIGEST_DATA;
    var fb = window.OPTIGEST_FIREBASE;
    var storesList = state.stores && state.stores.length > 0 ? state.stores : data.STORES;
    var activeStore =
      storesList.find(function (s) {
        return s.id === state.storeId;
      }) || storesList[0];

    var storedClientRows = ensureSeeded(CLIENT_LEDGER_COLLECTION, data.CLIENT_LEDGER || []);
    var linkedPrsIds = {};
    storedClientRows.forEach(function (r) {
      if (r && r.prescription_id) linkedPrsIds[r.prescription_id] = true;
    });
    var prescriptionsList = fb && fb.localDb ? fb.localDb.getAll(fb.COLLECTIONS.PRESCRIPTIONS) || [] : [];
    var projectedLedger = prescriptionsList
      .filter(function (p) {
        if (!p || !p.id || linkedPrsIds[p.id]) return false;
        if (fb && typeof fb.getCollectionClearedAt === 'function') {
          var clearedAt = fb.getCollectionClearedAt(p.store_id || 'MAG-A', CLIENT_LEDGER_COLLECTION);
          if (clearedAt) {
            var pTs = String(p.updated_at || p.created_at || '');
            if (!pTs || pTs <= clearedAt) return false;
          }
        }
        return true;
      })
      .map(function (p) {
        var wfPay = (p.workflowStatus && p.workflowStatus.paiement) || {};
        var total = Number(p.total_ttc || 0);
        var rec = Number(wfPay.paidMad != null ? wfPay.paidMad : p.advance_paid || 0);
        var dPay = p.datePrevuePaiement || wfPay.datePrevue || p.datePrevueLivraison || p.estimated_delivery_date || p.visit_date || '';
        return {
          id: 'clg_' + String(p.id).replace(/^prs_/, ''),
          prescription_id: p.id,
          tenant_id: p.tenant_id || 'demo-tenant',
          store_id: p.store_id || 'MAG-A',
          date: p.visit_date || p.prescription_date || dPay,
          visit_date: p.visit_date || '',
          datePrevuePaiement: dPay,
          doc_ref: 'FAC-' + String(p.id).slice(-6).toUpperCase(),
          ref: 'FAC-' + String(p.id).slice(-6).toUpperCase(),
          client_name: p.client_name || 'Client',
          total_mad: total,
          received_mad: rec,
          due_mad: Math.max(0, total - rec),
          payment_method: 'Espèces'
        };
      });
    var allClientRows = projectedLedger.concat(storedClientRows);
    var allSupplierRows = ensureSeeded(SUPPLIER_COLLECTION, data.SUPPLIER_LEDGER || []);

    var storeClientRows = allClientRows.filter(function (r) {
      return (state.storeId === 'ALL' || r.store_id === state.storeId) && matchesPeriod(r.date || r.datePrevuePaiement);
    });

    var storeSupplierRows = allSupplierRows.filter(function (r) {
      return (state.storeId === 'ALL' || r.store_id === state.storeId) && matchesPeriod(r.date);
    });

    // 5 KPI calculations
    var totalReceivedMad = storeClientRows.reduce(function (s, r) { return s + Number(r.received_mad || 0); }, 0);
    var totalClientDebtMad = storeClientRows.reduce(function (s, r) {
      return s + Math.max(0, Number(r.total_mad || 0) - Number(r.received_mad || 0));
    }, 0);
    var totalSupplierPaidMad = storeSupplierRows.reduce(function (s, r) { return s + Number(r.paid_mad || 0); }, 0);
    var totalSupplierDebtMad = storeSupplierRows.reduce(function (s, r) {
      return s + Math.max(0, Number(r.total_mad || 0) - Number(r.paid_mad || 0));
    }, 0);
    var netBalanceMad = totalReceivedMad - totalSupplierPaidMad;

    var summaryRows = buildPeriodicSummary(storeClientRows, storeSupplierRows);

    // Tab 1 filtering
    var cf = window.OPTIGEST_CLIENT_FILTER;
    var qClient = (state.searchQuery || '').trim().toLowerCase();
    var filteredClientRows = storeClientRows.filter(function (r) {
      var total = Number(r.total_mad || 0);
      var rec = Number(r.received_mad || 0);
      var computedStatus = r.status || (total - rec <= 0 ? 'Soldé' : rec > 0 ? 'Partiel' : 'Impayé');
      var matchStatus = localState.clientStatusFilter === 'Tous' || computedStatus === localState.clientStatusFilter;
      var matchClientDate = !cf || cf.matchesRecord(r, localState.selectedClientKey, localState.selectedDateYmd);
      var matchSearch =
        !qClient ||
        String(r.client_name || '').toLowerCase().indexOf(qClient) !== -1 ||
        String(r.doc_ref || r.ref || '').toLowerCase().indexOf(qClient) !== -1;
      return matchStatus && matchClientDate && matchSearch;
    });

    var periodButtonsHtml = [
      { id: 'daily', label: 'Journalier' },
      { id: 'monthly', label: 'Mensuel' },
      { id: 'annual', label: 'Annuel' },
      { id: 'custom', label: 'Période personnalisée' }
    ]
      .map(function (p) {
        var cls = localState.periodMode === p.id ? ' is-active' : '';
        return '<button type="button" class="filter-pill' + cls + '" data-acc-period="' + p.id + '">' + p.label + '</button>';
      })
      .join('');

    var periodInputHtml = '';
    if (localState.periodMode === 'daily') {
      periodInputHtml = '<input type="date" id="acc-daily-input" class="clients-toolbar__search" value="' + escapeHtml(localState.dailyDate) + '">';
    } else if (localState.periodMode === 'monthly') {
      periodInputHtml = '<input type="month" id="acc-month-input" class="clients-toolbar__search" value="' + escapeHtml(localState.monthValue) + '">';
    } else if (localState.periodMode === 'annual') {
      periodInputHtml =
        '<select id="acc-year-input" class="clients-toolbar__search">' +
        '<option value="2026"' + (localState.yearValue === '2026' ? ' selected' : '') + '>2026</option>' +
        '<option value="2025"' + (localState.yearValue === '2025' ? ' selected' : '') + '>2025</option>' +
        '</select>';
    } else {
      periodInputHtml =
        '<div class="acc-custom-dates">' +
        '<input type="date" id="acc-start-input" class="clients-toolbar__search" value="' + escapeHtml(localState.customStart) + '">' +
        '<span>&rarr;</span>' +
        '<input type="date" id="acc-end-input" class="clients-toolbar__search" value="' + escapeHtml(localState.customEnd) + '">' +
        '</div>';
    }

    var tabHtml = '';
    if (localState.activeTab === 'clients') {
      var clientStatusPills = ['Tous', 'Soldé', 'Partiel', 'Impayé']
        .map(function (st) {
          return '<button type="button" class="filter-pill' + (localState.clientStatusFilter === st ? ' is-active' : '') + '" data-acc-cli-status="' + st + '">' + st + '</button>';
        })
        .join('');

      var cliRowsHtml =
        filteredClientRows.length === 0
          ? '<tr><td colspan="8" class="table-empty">Aucun encaissement client sur cette période.</td></tr>'
          : filteredClientRows
              .map(function (r) {
                var total = Number(r.total_mad || 0);
                var rec = Number(r.received_mad || 0);
                var due = Math.max(0, total - rec);
                var rowStatus = r.status || (due <= 0 ? 'Soldé' : rec > 0 ? 'Partiel' : 'Impayé');
                return (
                  '<tr>' +
                  '<td class="tabular-nums">' + escapeHtml(formatDateFr(r.visit_date || r.date)) + '</td>' +
                  '<td><span class="data-table__ref">' + escapeHtml(r.doc_ref || r.ref || '—') + '</span></td>' +
                  '<td><span class="data-table__client">' + escapeHtml(r.client_name) + '</span></td>' +
                  '<td class="tabular-nums">' + escapeHtml(data.formatMad(total)) + '</td>' +
                  '<td class="data-table__amount tabular-nums data-table__due--zero">' + escapeHtml(data.formatMad(rec)) + '</td>' +
                  '<td class="tabular-nums ' + (due > 0 ? 'data-table__due--pending' : 'data-table__due--zero') + '">' + escapeHtml(data.formatMad(due)) + '</td>' +
                  '<td>' + escapeHtml(r.payment_method) + '</td>' +
                  '<td><span class="status-badge ' + getClientBadgeClass(rowStatus) + '"><span class="status-badge__dot" aria-hidden="true"></span>' + escapeHtml(rowStatus) + '</span></td>' +
                  '</tr>'
                );
              })
              .join('');

      tabHtml =
        '<div class="panel-card__subbar acc-subbar">' +
        '<div class="clients-toolbar">' +
        (cf ? cf.renderFilterControlsHtml('acc', state.storeId, localState.selectedClientKey, localState.selectedDateYmd) : '') +
        '<div class="table-toolbar">' + clientStatusPills + '</div>' +
        '</div>' +
        '</div>' +
        '<div class="table-wrap"><table class="data-table"><thead><tr>' +
        '<th>Date de passage</th><th>N° Dossier / Facture</th><th>Client</th><th>Montant total</th><th>Montant reçu</th><th>Reste à payer</th><th>Mode</th><th>Statut</th>' +
        '</tr></thead><tbody>' + cliRowsHtml + '</tbody></table></div>';
    } else if (localState.activeTab === 'suppliers') {
      var supRowsHtml =
        storeSupplierRows.length === 0
          ? '<tr><td colspan="9" class="table-empty">Aucune facture ou règlement fournisseur sur cette période.</td></tr>'
          : storeSupplierRows
              .map(function (s) {
                var total = Number(s.total_mad || 0);
                var paid = Number(s.paid_mad || 0);
                var due = Math.max(0, total - paid);
                return (
                  '<tr>' +
                  '<td class="tabular-nums">' + escapeHtml(formatDateFr(s.date)) + '</td>' +
                  '<td><span class="data-table__client">' + escapeHtml(s.supplier_name) + '</span></td>' +
                  '<td><span class="data-table__ref">' + escapeHtml(s.invoice_ref) + '</span></td>' +
                  '<td class="tabular-nums">' + escapeHtml(data.formatMad(total)) + '</td>' +
                  '<td class="data-table__amount tabular-nums">' + escapeHtml(data.formatMad(paid)) + '</td>' +
                  '<td class="tabular-nums ' + (due > 0 ? 'data-table__due--blocked' : 'data-table__due--zero') + '">' + escapeHtml(data.formatMad(due)) + '</td>' +
                  '<td>' + escapeHtml(s.payment_method) + '</td>' +
                  '<td><span class="status-badge ' + getSupplierBadgeClass(s.status) + '"><span class="status-badge__dot" aria-hidden="true"></span>' + escapeHtml(s.status) + '</span></td>' +
                  '<td>' +
                  (due > 0
                    ? '<button type="button" class="btn btn--primary btn--sm" data-sup-settle="' + escapeHtml(s.id) + '">Régler solde</button>'
                    : '<span style="color:var(--color-text-muted);font-size:12px;">Réglé</span>') +
                  '</td>' +
                  '</tr>'
                );
              })
              .join('');

      tabHtml =
        '<div class="panel-card__subbar acc-subbar">' +
        '<span style="font-size:12.5px;color:var(--color-text-secondary);">Factures verres, montures, lentilles et règlements fournisseurs.</span>' +
        '<button type="button" class="btn btn--primary btn--sm" id="btn-new-supplier-pay">+ Facture / Règlement fournisseur</button>' +
        '</div>' +
        '<div class="table-wrap"><table class="data-table"><thead><tr>' +
        '<th>Date</th><th>Fournisseur</th><th>Référence / Facture</th><th>Montant total</th><th>Montant versé</th><th>Reste à payer</th><th>Mode</th><th>Statut</th><th>Action</th>' +
        '</tr></thead><tbody>' + supRowsHtml + '</tbody></table></div>';
    } else {
      var sumRowsHtml =
        summaryRows.length === 0
          ? '<tr><td colspan="6" class="table-empty">Aucune donnée à synthétiser sur cette période.</td></tr>'
          : summaryRows
              .map(function (r) {
                return (
                  '<tr>' +
                  '<td><strong>' + escapeHtml(r.label) + '</strong></td>' +
                  '<td class="tabular-nums data-table__due--zero">' + escapeHtml(data.formatMad(r.received)) + '</td>' +
                  '<td class="tabular-nums data-table__due--pending">' + escapeHtml(data.formatMad(r.clientDebt)) + '</td>' +
                  '<td class="tabular-nums">' + escapeHtml(data.formatMad(r.supplierPaid)) + '</td>' +
                  '<td class="tabular-nums data-table__due--blocked">' + escapeHtml(data.formatMad(r.supplierDebt)) + '</td>' +
                  '<td class="data-table__amount tabular-nums ' + (r.net >= 0 ? 'data-table__due--zero' : 'data-table__due--blocked') + '">' +
                  (r.net >= 0 ? '+' : '') + escapeHtml(data.formatMad(r.net)) + '</td>' +
                  '</tr>'
                );
              })
              .join('');

      tabHtml =
        '<div class="table-wrap"><table class="data-table"><thead><tr>' +
        '<th>' + (localState.periodMode === 'annual' ? 'Mois' : 'Date') + '</th>' +
        '<th>Encaissements</th><th>Dettes clients</th><th>Paiements fournisseurs</th><th>Dettes fournisseurs</th><th>Solde net</th>' +
        '</tr></thead><tbody>' + sumRowsHtml + '</tbody></table></div>';
    }

    var storeOptionsHtml = storesList
      .filter(function (s) { return s.id !== 'ALL'; })
      .map(function (s) {
        var sel = s.id === (state.storeId === 'ALL' ? 'MAG-A' : state.storeId) ? ' selected' : '';
        return '<option value="' + escapeHtml(s.id) + '"' + sel + '>' + escapeHtml(s.name) + '</option>';
      })
      .join('');

    var modalHtml = localState.supplierModalOpen
      ? '<div class="modal-backdrop" id="sup-modal-backdrop">' +
        '<div class="modal-card" role="dialog" aria-modal="true" aria-labelledby="sup-modal-title">' +
        '<div class="modal-card__header">' +
        '<h2 class="modal-card__title" id="sup-modal-title">Nouvelle facture / Règlement fournisseur</h2>' +
        '<button type="button" class="modal-card__close" id="sup-modal-close" aria-label="Fermer">&times;</button>' +
        '</div>' +
        '<form id="sup-form" class="modal-form">' +
        '<div class="modal-form__grid">' +
        '<div class="auth-form__field"><label for="sup-name">Fournisseur *</label><input type="text" id="sup-name" required placeholder="Ex. Essilor Maroc, Zeiss..."></div>' +
        '<div class="auth-form__field"><label for="sup-ref">Réf. / Facture *</label><input type="text" id="sup-ref" required placeholder="Ex. FRN-ESS-4510"></div>' +
        '<div class="auth-form__field"><label for="sup-total">Montant total (MAD) *</label><input type="number" id="sup-total" required min="1" step="1" placeholder="3500"></div>' +
        '<div class="auth-form__field"><label for="sup-paid">Montant versé (MAD) *</label><input type="number" id="sup-paid" required min="0" step="1" placeholder="1500"></div>' +
        '<div class="auth-form__field"><label for="sup-method">Mode de paiement</label><select id="sup-method"><option>Virement</option><option>Chèque</option><option>Espèces</option><option>Carte</option></select></div>' +
        '<div class="auth-form__field"><label for="sup-date">Date *</label><input type="date" id="sup-date" required value="' + escapeHtml(localState.dailyDate) + '"></div>' +
        '<div class="auth-form__field"><label for="sup-store">Magasin (store_id)</label><select id="sup-store">' + storeOptionsHtml + '</select></div>' +
        '</div>' +
        '<div class="modal-card__footer">' +
        '<button type="button" class="btn btn--secondary" id="sup-modal-cancel">Annuler</button>' +
        '<button type="submit" class="btn btn--primary">Enregistrer</button>' +
        '</div>' +
        '</form>' +
        '</div>' +
        '</div>'
      : '';

    container.innerHTML =
      '<section aria-labelledby="accounting-heading">' +
      '<div class="page-header">' +
      '<div class="page-header__title-group">' +
      '<div class="page-title-row">' +
      '<h1 class="page-title" id="accounting-heading">Comptabilité &amp; Trésorerie</h1>' +
      '<span class="demo-badge">' + escapeHtml(getPeriodLabel()) + '</span>' +
      '</div>' +
      '<p class="page-subtitle">Vue comptable et trésorerie pour <strong>' + escapeHtml(activeStore.name) + '</strong> (MAD).</p>' +
      '</div>' +
      '<div class="quick-actions">' +
      '<button type="button" class="btn btn--primary" id="btn-export-accounting-csv">Exporter CSV</button>' +
      '</div>' +
      '</div>' +
      '<section class="panel-card acc-filter-bar" aria-label="Filtres temporels">' +
      '<div class="acc-filter-bar__inner">' +
      '<div class="table-toolbar" role="group" aria-label="Sélection rapide de période">' + periodButtonsHtml + '</div>' +
      '<div class="acc-filter-bar__picker">' + periodInputHtml + '</div>' +
      '</div>' +
      '</section>' +
      '<div class="kpi-grid kpi-grid--five" aria-label="Synthèse trésorerie">' +
      '<article class="kpi-card kpi-card--success">' +
      '<div class="kpi-card__top"><span class="kpi-card__label">Montants reçus</span></div>' +
      '<div class="kpi-card__value tabular-nums">' + escapeHtml(data.formatMad(totalReceivedMad)) + '</div>' +
      '<div class="kpi-card__meta"><span>Encaissements clients</span><span class="kpi-card__status kpi-card__status--success">' + storeClientRows.length + ' op.</span></div>' +
      '</article>' +
      '<article class="kpi-card kpi-card--warning">' +
      '<div class="kpi-card__top"><span class="kpi-card__label">Dettes clients</span></div>' +
      '<div class="kpi-card__value tabular-nums">' + escapeHtml(data.formatMad(totalClientDebtMad)) + '</div>' +
      '<div class="kpi-card__meta"><span>Reste à encaisser</span><span class="kpi-card__status kpi-card__status--warning">Créances</span></div>' +
      '</article>' +
      '<article class="kpi-card kpi-card--accent">' +
      '<div class="kpi-card__top"><span class="kpi-card__label">Versé fournisseurs</span></div>' +
      '<div class="kpi-card__value tabular-nums">' + escapeHtml(data.formatMad(totalSupplierPaidMad)) + '</div>' +
      '<div class="kpi-card__meta"><span>Décaissements</span><span class="kpi-card__status kpi-card__status--primary">' + storeSupplierRows.length + ' op.</span></div>' +
      '</article>' +
      '<article class="kpi-card kpi-card--danger">' +
      '<div class="kpi-card__top"><span class="kpi-card__label">Dettes fournisseurs</span></div>' +
      '<div class="kpi-card__value tabular-nums">' + escapeHtml(data.formatMad(totalSupplierDebtMad)) + '</div>' +
      '<div class="kpi-card__meta"><span>Reste à payer</span><span class="kpi-card__status kpi-card__status--danger">À régler</span></div>' +
      '</article>' +
      '<article class="kpi-card ' + (netBalanceMad >= 0 ? 'kpi-card--success' : 'kpi-card--danger') + '">' +
      '<div class="kpi-card__top"><span class="kpi-card__label">Solde net trésorerie</span></div>' +
      '<div class="kpi-card__value tabular-nums">' + (netBalanceMad >= 0 ? '+' : '') + escapeHtml(data.formatMad(netBalanceMad)) + '</div>' +
      '<div class="kpi-card__meta"><span>Reçus &minus; Versés</span><span class="kpi-card__status ' + (netBalanceMad >= 0 ? 'kpi-card__status--success' : 'kpi-card__status--danger') + '">' + (netBalanceMad >= 0 ? 'Excédent' : 'Déficit') + '</span></div>' +
      '</article>' +
      '</div>' +
      '<section class="panel-card" aria-labelledby="acc-chart-title">' +
      '<div class="panel-card__header">' +
      '<div>' +
      '<h2 class="panel-card__title" id="acc-chart-title">Encaissements vs Paiements fournisseurs</h2>' +
      '<p class="panel-card__subtitle">Comparatif sur la période : ' + escapeHtml(getPeriodLabel()) + '</p>' +
      '</div>' +
      '<div class="chart-legend">' +
      '<span class="chart-legend__item"><span class="chart-legend__swatch" style="background:#2E9E63;"></span>Encaissements clients</span>' +
      '<span class="chart-legend__item"><span class="chart-legend__swatch" style="background:#D9822B;"></span>Paiements fournisseurs</span>' +
      '</div>' +
      '</div>' +
      '<div class="panel-card__body"><div class="chart-container" id="acc-chart-container"></div></div>' +
      '</section>' +
      '<section class="panel-card" aria-label="Journaux comptables">' +
      '<div class="panel-card__header">' +
      '<div class="table-toolbar" role="tablist">' +
      '<button type="button" role="tab" class="filter-pill' + (localState.activeTab === 'clients' ? ' is-active' : '') + '" data-acc-tab="clients">1. Encaissements &amp; dettes clients (' + storeClientRows.length + ')</button>' +
      '<button type="button" role="tab" class="filter-pill' + (localState.activeTab === 'suppliers' ? ' is-active' : '') + '" data-acc-tab="suppliers">2. Paiements &amp; dettes fournisseurs (' + storeSupplierRows.length + ')</button>' +
      '<button type="button" role="tab" class="filter-pill' + (localState.activeTab === 'summary' ? ' is-active' : '') + '" data-acc-tab="summary">3. Récapitulatif périodique</button>' +
      '</div>' +
      '</div>' +
      tabHtml +
      '</section>' +
      modalHtml +
      '</section>';

    renderComparativeChart(container.querySelector('#acc-chart-container'), summaryRows);

    container.querySelectorAll('[data-acc-period]').forEach(function (btn) {
      btn.addEventListener('click', function () {
        localState.periodMode = btn.getAttribute('data-acc-period');
        renderAccountingPage(container, state, handlers);
      });
    });

    var dailyInput = container.querySelector('#acc-daily-input');
    if (dailyInput) dailyInput.addEventListener('change', function (e) { localState.dailyDate = e.target.value; renderAccountingPage(container, state, handlers); });
    var monthInput = container.querySelector('#acc-month-input');
    if (monthInput) monthInput.addEventListener('change', function (e) { localState.monthValue = e.target.value; renderAccountingPage(container, state, handlers); });
    var yearInput = container.querySelector('#acc-year-input');
    if (yearInput) yearInput.addEventListener('change', function (e) { localState.yearValue = e.target.value; renderAccountingPage(container, state, handlers); });
    var startInput = container.querySelector('#acc-start-input');
    if (startInput) startInput.addEventListener('change', function (e) { localState.customStart = e.target.value; renderAccountingPage(container, state, handlers); });
    var endInput = container.querySelector('#acc-end-input');
    if (endInput) endInput.addEventListener('change', function (e) { localState.customEnd = e.target.value; renderAccountingPage(container, state, handlers); });

    container.querySelectorAll('[data-acc-tab]').forEach(function (btn) {
      btn.addEventListener('click', function () {
        localState.activeTab = btn.getAttribute('data-acc-tab');
        renderAccountingPage(container, state, handlers);
      });
    });

    if (cf) {
      cf.bindFilterControls(container, 'acc', localState, function () {
        renderAccountingPage(container, state, handlers);
      });
    }

    container.querySelectorAll('[data-acc-cli-status]').forEach(function (btn) {
      btn.addEventListener('click', function () {
        localState.clientStatusFilter = btn.getAttribute('data-acc-cli-status');
        renderAccountingPage(container, state, handlers);
      });
    });

    var exportBtn = container.querySelector('#btn-export-accounting-csv');
    if (exportBtn) {
      exportBtn.addEventListener('click', function () {
        exportCsv(storeClientRows, storeSupplierRows, getPeriodLabel(), activeStore.shortName);
        if (handlers && handlers.onNotify) {
          handlers.onNotify('Export CSV généré pour « ' + getPeriodLabel() + ' ».');
        }
      });
    }

    container.querySelectorAll('[data-sup-settle]').forEach(function (btn) {
      btn.addEventListener('click', function () {
        var sid = btn.getAttribute('data-sup-settle');
        var target = allSupplierRows.find(function (s) { return s.id === sid; });
        if (!target || !fb || !fb.localDb) return;
        fb.localDb.update(SUPPLIER_COLLECTION, sid, { paid_mad: target.total_mad, status: 'Payé' }).then(function () {
          if (handlers && handlers.onNotify) {
            handlers.onNotify('Facture ' + target.invoice_ref + ' soldée.');
          }
          renderAccountingPage(container, state, handlers);
        });
      });
    });

    var newSupBtn = container.querySelector('#btn-new-supplier-pay');
    if (newSupBtn) {
      newSupBtn.addEventListener('click', function () {
        localState.supplierModalOpen = true;
        renderAccountingPage(container, state, handlers);
      });
    }

    if (localState.supplierModalOpen) {
      var closeSupModal = function () {
        localState.supplierModalOpen = false;
        renderAccountingPage(container, state, handlers);
      };
      var closeBtn = container.querySelector('#sup-modal-close');
      var cancelBtn = container.querySelector('#sup-modal-cancel');
      var backdrop = container.querySelector('#sup-modal-backdrop');
      if (closeBtn) closeBtn.addEventListener('click', closeSupModal);
      if (cancelBtn) cancelBtn.addEventListener('click', closeSupModal);
      if (backdrop) backdrop.addEventListener('click', function (e) { if (e.target === backdrop) closeSupModal(); });

      var supForm = container.querySelector('#sup-form');
      if (supForm && fb && fb.localDb) {
        supForm.addEventListener('submit', function (e) {
          e.preventDefault();
          var totalMad = Math.max(1, Number(container.querySelector('#sup-total').value || 0));
          var paidMad = Math.max(0, Number(container.querySelector('#sup-paid').value || 0));
          var status = paidMad >= totalMad ? 'Payé' : paidMad > 0 ? 'Partiel' : 'À payer';

          var payload = {
            store_id: container.querySelector('#sup-store').value,
            supplier_name: container.querySelector('#sup-name').value.trim(),
            invoice_ref: container.querySelector('#sup-ref').value.trim().toUpperCase(),
            total_mad: totalMad,
            paid_mad: Math.min(paidMad, totalMad),
            payment_method: container.querySelector('#sup-method').value,
            date: container.querySelector('#sup-date').value,
            status: status
          };

          fb.localDb.create(SUPPLIER_COLLECTION, payload).then(function () {
            localState.supplierModalOpen = false;
            if (handlers && handlers.onNotify) {
              handlers.onNotify('Facture fournisseur « ' + payload.invoice_ref + ' » enregistrée.');
            }
            renderAccountingPage(container, state, handlers);
          });
        });
      }
    }
  }

  window.OPTIGEST_PAGES = window.OPTIGEST_PAGES || {};
  window.OPTIGEST_PAGES.renderAccountingPage = renderAccountingPage;
})();
