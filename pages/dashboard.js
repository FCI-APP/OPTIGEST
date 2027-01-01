/* ==========================================================================
   OPTIGEST v3.0 — Phase 1
   Module 01 : Tableau de bord (mode démo)
   6 KPI, graphique MAD, commandes récentes, raccourcis rapides.
   ========================================================================== */

(function () {
  'use strict';

  var KPI_ICONS = {
    sales: '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><polyline points="23 6 13.5 15.5 8.5 10.5 1 18"/><polyline points="17 6 23 6 23 12"/></svg>',
    cash: '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="2" y="6" width="20" height="12" rx="2"/><circle cx="12" cy="12" r="2.5"/></svg>',
    ready: '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M22 11.08V12a10 10 0 1 1-5.93-9.14"/><polyline points="22 4 12 14.01 9 11.01"/></svg>',
    delivery: '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="1" y="3" width="15" height="13" rx="1"/><polygon points="16 8 20 8 23 11 23 16 16 16 16 8"/><circle cx="5.5" cy="18.5" r="2.5"/><circle cx="18.5" cy="18.5" r="2.5"/></svg>',
    due: '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="10"/><polyline points="12 6 12 12 16 14"/></svg>',
    stock: '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M10.29 3.86L1.82 18a2 2 0 0 0 1.71 3h16.94a2 2 0 0 0 1.71-3L13.71 3.86a2 2 0 0 0-3.42 0z"/><line x1="12" y1="9" x2="12" y2="13"/><line x1="12" y1="17" x2="12.01" y2="17"/></svg>'
  };

  var ORDER_STATUSES = ['Tous', 'En attente', 'Commandée au laboratoire', 'En cours de montage', 'Prête en magasin', 'Livrée'];

  function getStatusClass(status) {
    switch (status) {
      case 'Livrée':
        return 'status-badge--livree';
      case 'Prête':
      case 'Prête en magasin':
      case 'Disponible':
        return 'status-badge--prete';
      case 'En atelier':
      case 'Commandée au laboratoire':
      case 'En cours de montage':
        return 'status-badge--atelier';
      case 'Avance payée':
        return 'status-badge--acompte';
      default:
        return 'status-badge--prete';
    }
  }

  function escapeHtml(str) {
    return String(str == null ? '' : str)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
  }

  function todayYmd() {
    var d = new Date();
    return (
      d.getFullYear() +
      '-' +
      String(d.getMonth() + 1).padStart(2, '0') +
      '-' +
      String(d.getDate()).padStart(2, '0')
    );
  }

  function formatDateFr(ymd) {
    if (!ymd || ymd.length < 10) return ymd || '—';
    if (ymd.indexOf('/') !== -1) return ymd;
    return ymd.slice(8, 10) + '/' + ymd.slice(5, 7) + '/' + ymd.slice(0, 4);
  }

  var localState = {
    selectedClientKey: '',
    selectedDateYmd: ''
  };

  function getBddRecordsForStore(data, fb, storeId) {
    var allBdd =
      fb && fb.localDb && typeof fb.localDb.seedIfEmpty === 'function'
        ? fb.localDb.seedIfEmpty(fb.COLLECTIONS.PRESCRIPTIONS, data.PRESCRIPTIONS || [])
        : (data.PRESCRIPTIONS || []);
    return (allBdd || []).filter(function (p) {
      if (!p) return false;
      var sid = p.store_id || p.storeId || 'MAG-A';
      return storeId === 'ALL' || sid === storeId;
    });
  }

  function computeBddAnalytics(bddRecords, periodDays, data, storeMap) {
    var todayStr = todayYmd();
    var totalSalesMad = 0;
    var totalCollectedMad = 0;
    var totalDueMad = 0;
    var readyCount = 0;
    var deliveredCount = 0;
    var plannedDeliveryCount = 0;
    var overduePaymentCount = 0;
    var stockAlertDossiers = 0;

    var dayTotals = {};
    var mappedDossiers = [];

    bddRecords.forEach(function (p, idx) {
      var wf = p.workflowStatus || {};
      var cmdWf = wf.commande || {};
      var livWf = wf.livraison || {};
      var payWf = wf.paiement || {};

      var totalTtc = Number(p.total_ttc || 0);
      var paidMad = Number(payWf.paidMad != null ? payWf.paidMad : p.advance_paid || 0);
      var dueMad = Number(payWf.dueMad != null ? payWf.dueMad : p.balance_due != null ? p.balance_due : Math.max(0, totalTtc - paidMad));

      var cmdStatus = cmdWf.status || p.order_status || 'En attente';
      var livStatus = livWf.status || (cmdStatus === 'Livrée' ? 'Livrée' : cmdStatus === 'Prête en magasin' ? 'Prête' : 'Planifiée');
      var dCmd = p.datePrevueCommande || cmdWf.datePrevue || p.order_date || p.visit_date || '';
      var dLiv = p.datePrevueLivraison || livWf.datePrevue || p.estimated_delivery_date || '';
      var dPay = p.datePrevuePaiement || payWf.datePrevue || dLiv || '';
      var visitYmd = String(p.visit_date || p.prescription_date || dCmd || todayStr).slice(0, 10);

      totalSalesMad += totalTtc;
      totalCollectedMad += paidMad;
      totalDueMad += Math.max(0, dueMad);

      if (cmdStatus === 'Prête en magasin' || cmdStatus === 'Prête' || cmdStatus === 'Disponible') {
        readyCount += 1;
      }
      if (livStatus === 'Livrée' || cmdStatus === 'Livrée') {
        deliveredCount += 1;
      } else {
        plannedDeliveryCount += 1;
      }
      if (dueMad > 0 && dPay && dPay <= todayStr) {
        overduePaymentCount += 1;
      }
      var hasStockAlert = Boolean(
        (cmdWf.stockDecrementResult && Array.isArray(cmdWf.stockDecrementResult.alerts) && cmdWf.stockDecrementResult.alerts.length > 0) ||
          (livWf.stockDecrementResult && Array.isArray(livWf.stockDecrementResult.alerts) && livWf.stockDecrementResult.alerts.length > 0)
      );
      if (hasStockAlert) {
        stockAlertDossiers += 1;
      }

      dayTotals[visitYmd] = (dayTotals[visitYmd] || 0) + totalTtc;

      var framePart = [p.frame_brand, p.frame_model_ref].filter(Boolean).join(' ');
      var lensPart = [p.lens_type, p.lens_brand, p.lens_range].filter(Boolean).join(' · ');
      var equip = [framePart, lensPart].filter(Boolean).join(' | ') || 'Équipement optique';
      var sid = p.store_id || p.storeId || 'MAG-A';

      mappedDossiers.push({
        ref: 'BDD-' + String(p.id || idx).slice(-6).toUpperCase(),
        client: p.client_name || 'Client',
        equipment: equip,
        storeId: sid,
        storeName: storeMap[sid] || sid,
        totalMad: totalTtc,
        dueMad: Math.max(0, dueMad),
        dueState: dueMad <= 0 ? 'zero' : dPay && dPay < todayStr ? 'blocked' : 'pending',
        date: formatDateFr(visitYmd),
        visit_date: visitYmd,
        datePrevueCommande: dCmd,
        datePrevueLivraison: dLiv,
        datePrevuePaiement: dPay,
        status: cmdStatus
      });
    });

    // Série journalière sur 7j ou 14j exclusivement depuis BDD
    var chartLabels = [];
    var chartValues = [];
    var baseDate = new Date();
    for (var i = periodDays - 1; i >= 0; i--) {
      var d = new Date(baseDate.getTime());
      d.setDate(d.getDate() - i);
      var ymd =
        d.getFullYear() +
        '-' +
        String(d.getMonth() + 1).padStart(2, '0') +
        '-' +
        String(d.getDate()).padStart(2, '0');
      chartLabels.push(ymd.slice(8, 10) + '/' + ymd.slice(5, 7));
      chartValues.push(Math.round(dayTotals[ymd] || 0));
    }

    var kpis = [
      {
        id: 'kpi-bdd-sales',
        label: 'Chiffre d’affaires TTC (BDD)',
        icon: 'sales',
        value: data.formatMad(totalSalesMad),
        detail: bddRecords.length + ' dossier(s) consolidé(s) BDD',
        statusText: 'Source BDD',
        statusTone: 'primary',
        cardTone: 'primary'
      },
      {
        id: 'kpi-bdd-cash',
        label: 'Encaissements reçus',
        icon: 'cash',
        value: data.formatMad(totalCollectedMad),
        detail: 'Avances et règlements BDD',
        statusText: totalSalesMad > 0 ? Math.round((totalCollectedMad / totalSalesMad) * 100) + ' % encaissé' : '0 %',
        statusTone: 'success',
        cardTone: 'success'
      },
      {
        id: 'kpi-bdd-ready',
        label: 'Commandes disponibles',
        icon: 'ready',
        value: String(readyCount),
        detail: 'Prêtes en magasin (workflow BDD)',
        statusText: readyCount > 0 ? 'À retirer' : 'À jour',
        statusTone: readyCount > 0 ? 'warning' : 'success',
        cardTone: 'primary'
      },
      {
        id: 'kpi-bdd-delivery',
        label: 'Livraisons effectuées',
        icon: 'delivery',
        value: String(deliveredCount),
        detail: plannedDeliveryCount + ' livraison(s) planifiée(s)',
        statusText: 'Suivi BDD',
        statusTone: 'success',
        cardTone: 'success'
      },
      {
        id: 'kpi-bdd-due',
        label: 'Soldes restants dus',
        icon: 'due',
        value: data.formatMad(totalDueMad),
        detail: overduePaymentCount + ' échéance(s) due(s) / échue(s)',
        statusText: overduePaymentCount > 0 ? 'Relance requise' : 'Maîtrisé',
        statusTone: overduePaymentCount > 0 ? 'warning' : 'success',
        cardTone: 'warning'
      },
      {
        id: 'kpi-bdd-stock',
        label: 'Alertes stock liées BDD',
        icon: 'stock',
        value: String(stockAlertDossiers),
        detail: 'Dossiers avec rupture / SKU absent',
        statusText: stockAlertDossiers > 0 ? 'À contrôler' : 'Cohérent',
        statusTone: stockAlertDossiers > 0 ? 'warning' : 'success',
        cardTone: 'warning'
      }
    ];

    return {
      kpis: kpis,
      chartLabels: chartLabels,
      chartValues: chartValues,
      dossiers: mappedDossiers
    };
  }

  function renderDashboard(container, state, handlers) {
    var data = window.OPTIGEST_DATA;
    var fb = window.OPTIGEST_FIREBASE;
    var cf = window.OPTIGEST_CLIENT_FILTER;
    var storesList = (state.stores && state.stores.length > 0) ? state.stores : data.STORES;
    var activeStore =
      storesList.find(function (s) {
        return s.id === state.storeId;
      }) || storesList[0];

    var storeMap = {};
    storesList.forEach(function (s) {
      storeMap[s.id] = s.shortName || s.name;
    });

    var periodDays = state.chartPeriod === '14j' ? 14 : 7;
    var bddRecords = getBddRecordsForStore(data, fb, state.storeId);
    var analytics = computeBddAnalytics(bddRecords, periodDays, data, storeMap);

    var kpis = analytics.kpis;
    var chartLabels = analytics.chartLabels;
    var chartValues = analytics.chartValues;
    var periodTotal = chartValues.reduce(function (acc, val) {
      return acc + val;
    }, 0);

    var sourceOrders = analytics.dossiers;
    var searchTerm = (state.searchQuery || '').trim().toLowerCase();
    var filteredOrders = sourceOrders.filter(function (order) {
      var matchStatus = state.orderStatusFilter === 'Tous' || order.status === state.orderStatusFilter;
      var matchClientDate = !cf || cf.matchesRecord(order, localState.selectedClientKey, localState.selectedDateYmd);
      var matchSearch =
        !searchTerm ||
        order.ref.toLowerCase().indexOf(searchTerm) !== -1 ||
        order.client.toLowerCase().indexOf(searchTerm) !== -1 ||
        order.equipment.toLowerCase().indexOf(searchTerm) !== -1 ||
        order.status.toLowerCase().indexOf(searchTerm) !== -1;
      return matchStatus && matchClientDate && matchSearch;
    });

    var kpiCardsHtml = kpis
      .map(function (kpi) {
        return (
          '<article class="kpi-card kpi-card--' +
          kpi.cardTone +
          '" id="' +
          kpi.id +
          '">' +
          '<div class="kpi-card__top">' +
          '<span class="kpi-card__label">' +
          escapeHtml(kpi.label) +
          '</span>' +
          '<span class="kpi-card__icon">' +
          (KPI_ICONS[kpi.icon] || '') +
          '</span>' +
          '</div>' +
          '<div class="kpi-card__value tabular-nums">' +
          escapeHtml(kpi.value) +
          '</div>' +
          '<div class="kpi-card__meta">' +
          '<span>' +
          escapeHtml(kpi.detail) +
          '</span>' +
          '<span class="kpi-card__status kpi-card__status--' +
          kpi.statusTone +
          '">' +
          escapeHtml(kpi.statusText) +
          '</span>' +
          '</div>' +
          '</article>'
        );
      })
      .join('');

    var statusFiltersHtml = ORDER_STATUSES.map(function (st) {
      var activeClass = state.orderStatusFilter === st ? ' is-active' : '';
      return (
        '<button type="button" class="filter-pill' +
        activeClass +
        '" data-status-filter="' +
        escapeHtml(st) +
        '">' +
        escapeHtml(st) +
        '</button>'
      );
    }).join('');

    var orderRowsHtml = '';
    if (filteredOrders.length === 0) {
      orderRowsHtml =
        '<tr><td colspan="' +
        (state.storeId === 'ALL' ? '8' : '7') +
        '" class="table-empty">Aucun dossier BDD ne correspond aux critères sélectionnés. Archivez une prescription pour alimenter le tableau de bord.</td></tr>';
    } else {
      orderRowsHtml = filteredOrders
        .map(function (order) {
          var dueClass =
            order.dueState === 'zero'
              ? 'data-table__due--zero'
              : order.dueState === 'blocked'
              ? 'data-table__due--blocked'
              : 'data-table__due--pending';
          var dueLabel = order.dueMad === 0 ? 'Soldé (0 MAD)' : data.formatMad(order.dueMad);
          if (order.dueState === 'blocked') {
            dueLabel += ' · Échue';
          }

          return (
            '<tr>' +
            '<td><span class="data-table__ref">' +
            escapeHtml(order.ref) +
            '</span></td>' +
            '<td><span class="data-table__client">' +
            escapeHtml(order.client) +
            '</span></td>' +
            '<td>' +
            escapeHtml(order.equipment || '—') +
            '</td>' +
            (state.storeId === 'ALL' ? '<td>' + escapeHtml(order.storeName) + '</td>' : '') +
            '<td class="data-table__amount tabular-nums">' +
            escapeHtml(data.formatMad(order.totalMad)) +
            '</td>' +
            '<td class="tabular-nums ' +
            dueClass +
            '">' +
            escapeHtml(dueLabel) +
            '</td>' +
            '<td class="tabular-nums">' +
            escapeHtml(order.date) +
            '</td>' +
            '<td><span class="status-badge ' +
            getStatusClass(order.status) +
            '"><span class="status-badge__dot" aria-hidden="true"></span>' +
            escapeHtml(order.status) +
            '</span></td>' +
            '</tr>'
          );
        })
        .join('');
    }

    container.innerHTML =
      '<section aria-labelledby="dashboard-heading">' +
      '<div class="page-header">' +
      '<div class="page-header__title-group">' +
      '<div class="page-title-row">' +
      '<h1 class="page-title" id="dashboard-heading">Analyse &amp; Pilotage (TDB)</h1>' +
      '<span class="demo-badge">Source exclusive : BDD (' + bddRecords.length + ')</span>' +
      '</div>' +
      '<p class="page-subtitle">Magasin actif : <strong>' +
      escapeHtml(activeStore.name) +
      '</strong> — Tous les KPI, graphiques et dossiers sont calculés exclusivement depuis la collection BDD (<code>storeId=' +
      escapeHtml(state.storeId) +
      '</code>).</p>' +
      '</div>' +
      '<div class="quick-actions" aria-label="Raccourcis rapides">' +
      '<button type="button" class="btn btn--primary" id="shortcut-new-order">+ Nouvelle Prescription</button>' +
      '<button type="button" class="btn btn--secondary" id="shortcut-new-client">Voir Archives &amp; BDD</button>' +
      '<button type="button" class="btn btn--accent" id="shortcut-ai-agent">Agent IA</button>' +
      '</div>' +
      '</div>' +
      '<div class="kpi-grid" aria-label="Indicateurs clés BDD">' +
      kpiCardsHtml +
      '</div>' +
      '<section class="panel-card" aria-labelledby="sales-chart-title">' +
      '<div class="panel-card__header">' +
      '<div>' +
      '<h2 class="panel-card__title" id="sales-chart-title">Évolution des ventes BDD (MAD)</h2>' +
      '<p class="panel-card__subtitle">Courbe temps réel calculée exclusivement depuis la BDD pour ' +
      escapeHtml(activeStore.shortName) +
      ' · Survolez un point pour le détail.</p>' +
      '</div>' +
      '<div class="segmented-control" role="group" aria-label="Période du graphique">' +
      '<button type="button" class="segmented-control__btn' +
      (periodDays === 7 ? ' is-active' : '') +
      '" data-chart-period="7j">7 jours</button>' +
      '<button type="button" class="segmented-control__btn' +
      (periodDays === 14 ? ' is-active' : '') +
      '" data-chart-period="14j">14 jours</button>' +
      '</div>' +
      '</div>' +
      '<div class="panel-card__body">' +
      '<div class="chart-summary-row">' +
      '<div>' +
      '<span style="display:block;font-size:12px;color:var(--color-text-muted);">Total période BDD (' +
      periodDays +
      ' jours)</span>' +
      '<span class="chart-total tabular-nums">' +
      escapeHtml(data.formatMad(periodTotal)) +
      '</span>' +
      '</div>' +
      '<div class="chart-legend">' +
      '<span class="chart-legend__item"><span class="chart-legend__swatch" style="background:#FC7519;"></span>Ventes journalières BDD (MAD)</span>' +
      '<span class="chart-legend__item"><span class="chart-legend__swatch" style="background:#2E9E63;"></span>Jour en cours</span>' +
      '</div>' +
      '</div>' +
      '<div class="chart-container" id="sales-chart-container"></div>' +
      '</div>' +
      '</section>' +
      '<section class="panel-card" aria-labelledby="recent-orders-title">' +
      '<div class="panel-card__header">' +
      '<div>' +
      '<h2 class="panel-card__title" id="recent-orders-title">Dossiers récents (Source BDD)</h2>' +
      '<p class="panel-card__subtitle">' +
      filteredOrders.length +
      ' dossier(s) BDD affiché(s)' +
      (searchTerm ? ' · filtre recherche : « ' + escapeHtml(state.searchQuery) + ' »' : '') +
      '</p>' +
      '</div>' +
      '<div class="clients-toolbar">' +
      (cf ? cf.renderFilterControlsHtml('dash', state.storeId, localState.selectedClientKey, localState.selectedDateYmd) : '') +
      '</div>' +
      '</div>' +
      '<div class="panel-card__subbar">' +
      '<div class="table-toolbar" role="group" aria-label="Filtrer par statut">' +
      statusFiltersHtml +
      '</div>' +
      '</div>' +
      '<div class="table-wrap">' +
      '<table class="data-table">' +
      '<thead>' +
      '<tr>' +
      '<th>Référence</th>' +
      '<th>Nom &amp; Prénom</th>' +
      '<th>Équipement</th>' +
      (state.storeId === 'ALL' ? '<th>Magasin</th>' : '') +
      '<th>Montant TTC</th>' +
      '<th>Reste dû</th>' +
      '<th>Date de passage</th>' +
      '<th>Statut</th>' +
      '</tr>' +
      '</thead>' +
      '<tbody>' +
      orderRowsHtml +
      '</tbody>' +
      '</table>' +
      '</div>' +
      '</section>' +
      '</section>';

    var chartContainer = container.querySelector('#sales-chart-container');
    window.OPTIGEST_CHART.renderSalesChart(chartContainer, chartLabels, chartValues, activeStore.shortName);

    container.querySelectorAll('[data-chart-period]').forEach(function (btn) {
      btn.addEventListener('click', function () {
        handlers.onChartPeriodChange(btn.getAttribute('data-chart-period'));
      });
    });

    container.querySelectorAll('[data-status-filter]').forEach(function (btn) {
      btn.addEventListener('click', function () {
        handlers.onStatusFilterChange(btn.getAttribute('data-status-filter'));
      });
    });

    if (cf) {
      cf.bindFilterControls(container, 'dash', localState, function () {
        renderDashboard(container, state, handlers);
      });
    }

    var newOrderBtn = container.querySelector('#shortcut-new-order');
    if (newOrderBtn) {
      newOrderBtn.addEventListener('click', function () {
        handlers.onQuickShortcut('prescriptions', 'Ouverture de la feuille Prescriptions.');
      });
    }

    var newClientBtn = container.querySelector('#shortcut-new-client');
    if (newClientBtn) {
      newClientBtn.addEventListener('click', function () {
        handlers.onQuickShortcut('bdd', 'Ouverture des Archives & BDD.');
      });
    }

    var aiShortcutBtn = container.querySelector('#shortcut-ai-agent');
    if (aiShortcutBtn) {
      aiShortcutBtn.addEventListener('click', function () {
        handlers.onOpenAiDrawer();
      });
    }
  }

  window.OPTIGEST_PAGES = window.OPTIGEST_PAGES || {};
  window.OPTIGEST_PAGES.renderDashboard = renderDashboard;
})();
