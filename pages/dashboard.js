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

  var ORDER_STATUSES = ['Tous', 'Prête', 'En atelier', 'Livrée', 'Avance payée'];

  function getStatusClass(status) {
    switch (status) {
      case 'Livrée':
        return 'status-badge--livree';
      case 'Prête':
        return 'status-badge--prete';
      case 'En atelier':
        return 'status-badge--atelier';
      case 'Avance payée':
        return 'status-badge--acompte';
      default:
        return 'status-badge--prete';
    }
  }

  function escapeHtml(str) {
    return String(str)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
  }

  var localState = {
    selectedClientKey: '',
    selectedDateYmd: ''
  };

  function getLiveOrders(data, fb, state) {
    var raw = fb && fb.localDb ? fb.localDb.getAll(fb.COLLECTIONS.ORDERS) : [];
    var list = raw && raw.length > 0 ? raw : (data.ORDERS || []);
    return list.map(function (o) {
      return {
        ref: o.ref || o.order_ref || o.id,
        client: o.client || o.client_name || 'Client',
        equipment: o.equipment || o.equipment_summary || '',
        storeId: o.store_id || o.storeId || 'MAG-A',
        storeName: o.storeName || o.store_id || o.storeId || 'Magasin A',
        totalMad: Number(o.totalMad != null ? o.totalMad : o.total_mad || 0),
        dueMad: Number(o.dueMad != null ? o.dueMad : o.due_mad || 0),
        dueState: o.dueState || (Number(o.dueMad || 0) <= 0 ? 'zero' : 'pending'),
        date: o.date || o.order_date || '',
        visit_date: o.visit_date || o.date || o.order_date || '',
        status: o.status || 'En attente'
      };
    });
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

    var isLive = Boolean(state.liveData && !state.demoMode);
    var kpis = isLive
      ? state.liveData.kpis
      : (data.KPI_BY_STORE[state.storeId] || data.KPI_BY_STORE['MAG-A']);

    var periodDays = state.chartPeriod === '14j' ? 14 : 7;
    var chartLabels;
    var chartValues;
    if (isLive) {
      chartLabels = state.liveData.chartLabels;
      chartValues = state.liveData.chartValues;
    } else {
      var fullLabels = data.SALES_SERIES.labels14;
      var fullValues = data.SALES_SERIES[state.storeId] || data.SALES_SERIES['MAG-A'];
      chartLabels = fullLabels.slice(fullLabels.length - periodDays);
      chartValues = fullValues.slice(fullValues.length - periodDays);
    }

    var periodTotal = chartValues.reduce(function (acc, val) {
      return acc + val;
    }, 0);

    var sourceOrders = isLive ? state.liveData.orders : getLiveOrders(data, fb, state);
    var searchTerm = (state.searchQuery || '').trim().toLowerCase();
    var filteredOrders = sourceOrders.filter(function (order) {
      var matchStore = isLive || state.storeId === 'ALL' || order.storeId === state.storeId;
      var matchStatus = state.orderStatusFilter === 'Tous' || order.status === state.orderStatusFilter;
      var matchClientDate = !cf || cf.matchesRecord(order, localState.selectedClientKey, localState.selectedDateYmd);
      var matchSearch =
        !searchTerm ||
        order.ref.toLowerCase().indexOf(searchTerm) !== -1 ||
        order.client.toLowerCase().indexOf(searchTerm) !== -1 ||
        order.equipment.toLowerCase().indexOf(searchTerm) !== -1 ||
        order.status.toLowerCase().indexOf(searchTerm) !== -1;
      return matchStore && matchStatus && matchClientDate && matchSearch;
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
        (state.storeId === 'ALL' ? '7' : '6') +
        '" class="table-empty">Aucune commande démo ne correspond aux critères sélectionnés.</td></tr>';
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
            dueLabel += ' · Bloqué';
          }

          return (
            '<tr>' +
            '<td><span class="data-table__ref">' +
            escapeHtml(order.ref) +
            '</span></td>' +
            '<td>' +
            '<span class="data-table__client">' +
            escapeHtml(order.client) +
            '</span>' +
            '<span class="data-table__equip">' +
            escapeHtml(order.equipment) +
            '</span>' +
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
      '<h1 class="page-title" id="dashboard-heading">Tableau de bord</h1>' +
      '<span class="demo-badge">Mode Démo · Phase 1</span>' +
      '</div>' +
      '<p class="page-subtitle">Magasin actif : <strong>' +
      escapeHtml(activeStore.name) +
      '</strong> — Données de démonstration en MAD, sans connexion base de données.</p>' +
      '</div>' +
      '<div class="quick-actions" aria-label="Raccourcis rapides">' +
      '<button type="button" class="btn btn--primary" id="shortcut-new-order">+ Nouvelle Commande</button>' +
      '<button type="button" class="btn btn--secondary" id="shortcut-new-client">Nouveau client</button>' +
      '<button type="button" class="btn btn--accent" id="shortcut-ai-agent">Agent IA</button>' +
      '</div>' +
      '</div>' +
      '<div class="scope-notice" role="note">' +
      '<div class="scope-notice__text">' +
      '<span><strong>Périmètre Phase 1 :</strong> aperçu visuel uniquement. Les permissions par rôle et l’isolation multi-magasins (<code style="font-family:var(--font-mono);">store_id</code>) seront appliquées côté serveur et base de données aux phases suivantes.</span>' +
      '</div>' +
      '<span class="scope-notice__store">' +
      escapeHtml(activeStore.scopeLabel) +
      '</span>' +
      '</div>' +
      '<div class="kpi-grid" aria-label="Indicateurs clés du jour">' +
      kpiCardsHtml +
      '</div>' +
      '<section class="panel-card" aria-labelledby="sales-chart-title">' +
      '<div class="panel-card__header">' +
      '<div>' +
      '<h2 class="panel-card__title" id="sales-chart-title">Évolution des ventes (MAD)</h2>' +
      '<p class="panel-card__subtitle">Courbe démo des ventes journalières pour ' +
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
      '<span style="display:block;font-size:12px;color:var(--color-text-muted);">Total période (' +
      periodDays +
      ' jours)</span>' +
      '<span class="chart-total tabular-nums">' +
      escapeHtml(data.formatMad(periodTotal)) +
      '</span>' +
      '</div>' +
      '<div class="chart-legend">' +
      '<span class="chart-legend__item"><span class="chart-legend__swatch" style="background:#FC7519;"></span>Ventes journalières (MAD)</span>' +
      '<span class="chart-legend__item"><span class="chart-legend__swatch" style="background:#2E9E63;"></span>Jour en cours</span>' +
      '</div>' +
      '</div>' +
      '<div class="chart-container" id="sales-chart-container"></div>' +
      '</div>' +
      '</section>' +
      '<section class="panel-card" aria-labelledby="recent-orders-title">' +
      '<div class="panel-card__header">' +
      '<div>' +
      '<h2 class="panel-card__title" id="recent-orders-title">Commandes récentes</h2>' +
      '<p class="panel-card__subtitle">' +
      filteredOrders.length +
      ' commande(s) affichée(s)' +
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
      '<th>Client &amp; Équipement</th>' +
      (state.storeId === 'ALL' ? '<th>Magasin</th>' : '') +
      '<th>Montant</th>' +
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
      '<aside class="roadmap-strip" aria-label="Avancement du projet OPTIGEST v3.0">' +
      '<div class="roadmap-strip__col">' +
      '<span class="roadmap-strip__tag roadmap-strip__tag--done">Réalisé · Phase 1</span>' +
      '<p class="roadmap-strip__desc">Identité Prisme &amp; Atelier, navigation 10 modules, sélecteur magasin UI, Tableau de bord démo et coquille Agent IA.</p>' +
      '</div>' +
      '<div class="roadmap-strip__col">' +
      '<span class="roadmap-strip__tag roadmap-strip__tag--next">En cours / Phases suivantes</span>' +
      '<p class="roadmap-strip__desc">Déploiement des Modules 02 à 09, base de données, authentification et isolation serveur par store_id.</p>' +
      '</div>' +
      '<div class="roadmap-strip__col">' +
      '<span class="roadmap-strip__tag roadmap-strip__tag--later">Prévu · Phase 8</span>' +
      '<p class="roadmap-strip__desc">Activation de l’Agent Opticien IA en Mode Hybride (Google Gemini + garde-fou sans diagnostic médical + ai_logs).</p>' +
      '</div>' +
      '</aside>' +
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
        handlers.onQuickShortcut('orders', 'Création de commande disponible en phase suivante (Module 06).');
      });
    }

    var newClientBtn = container.querySelector('#shortcut-new-client');
    if (newClientBtn) {
      newClientBtn.addEventListener('click', function () {
        handlers.onQuickShortcut('clients', 'Création client disponible en phase suivante (Module 02).');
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
