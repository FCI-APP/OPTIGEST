/* ==========================================================================
   OPTIGEST v3.0 — Contrôleur UI principal
   - Navigation 10 modules V1, sélecteur store_id, recherche rapide, réseau, IA
   - Intégration 100 % Firebase (Auth + Cloud Firestore) lorsque DEMO_MODE=false
   ========================================================================== */

(function () {
  'use strict';

  var data = window.OPTIGEST_DATA;
  var pages = window.OPTIGEST_PAGES;
  var fb = window.OPTIGEST_FIREBASE;

  var bypassAuth = fb ? fb.isBypassAuth() : true;

  var state = {
    bypassAuth: bypassAuth,
    demoMode: fb ? fb.isDemoMode() : true,
    user: bypassAuth && fb ? fb.DEV_PROFILE : null,
    tenantId: bypassAuth && fb ? fb.DEV_PROFILE.tenant_id : null,
    role: bypassAuth && fb ? fb.DEV_PROFILE.role : null,
    status: bypassAuth ? 'active' : null,
    stores: data.STORES,
    liveData: null,
    authLoading: false,
    authError: '',
    activeModuleId: 'dashboard',
    storeId: 'MAG-A',
    chartPeriod: '7j',
    orderStatusFilter: 'Tous',
    searchQuery: '',
    aiDrawerOpen: false,
    mobileSidebarOpen: false
  };

  var elements = {
    sidebar: document.getElementById('sidebar'),
    sidebarBackdrop: document.getElementById('sidebar-backdrop'),
    sidebarCloseBtn: document.getElementById('sidebar-close-btn'),
    menuToggleBtn: document.getElementById('menu-toggle-btn'),
    sidebarNav: document.getElementById('sidebar-nav'),
    storeSelector: document.getElementById('store-selector'),
    searchInput: document.getElementById('quick-search-input'),
    searchClearBtn: document.getElementById('quick-search-clear'),
    networkPill: document.getElementById('network-status'),
    networkText: document.getElementById('network-status-text'),
    refreshBtn: document.getElementById('refresh-app-btn'),
    topbarDemoBtn: document.getElementById('topbar-demo-btn'),
    topbarClearBtn: document.getElementById('topbar-clear-btn'),
    topbarDownloadInvoiceBtn: document.getElementById('topbar-download-invoice-btn'),
    topbarPrintInvoiceBtn: document.getElementById('topbar-print-invoice-btn'),
    topbarDownloadWordBtn: document.getElementById('topbar-download-word-btn'),
    logoutBtn: document.getElementById('logout-btn'),
    mainContent: document.getElementById('main-content'),
    aiFab: document.getElementById('ai-fab'),
    aiDrawer: document.getElementById('ai-drawer'),
    aiBackdrop: document.getElementById('ai-backdrop'),
    aiCloseBtn: document.getElementById('ai-drawer-close'),
    toastRegion: document.getElementById('toast-region')
  };

  var toastTimer = null;

  function showToast(message) {
    if (!elements.toastRegion) {
      return;
    }
    elements.toastRegion.innerHTML = '';
    var toast = document.createElement('div');
    toast.className = 'toast';
    toast.textContent = message;
    elements.toastRegion.appendChild(toast);

    if (toastTimer) {
      window.clearTimeout(toastTimer);
    }
    toastTimer = window.setTimeout(function () {
      elements.toastRegion.innerHTML = '';
    }, 3200);
  }

  function renderStoreOptions() {
    if (!elements.storeSelector) {
      return;
    }
    var list = state.stores && state.stores.length > 0 ? state.stores : data.STORES;
    elements.storeSelector.innerHTML = list
      .map(function (store) {
        return '<option value="' + store.id + '">' + store.name + '</option>';
      })
      .join('');

    var hasCurrent = list.some(function (s) {
      return s.id === state.storeId;
    });
    if (!hasCurrent && list.length > 0) {
      state.storeId = list[0].id;
    }
    elements.storeSelector.value = state.storeId;
    elements.storeSelector.disabled = !state.demoMode && !state.user;
  }

  function renderSidebarNav() {
    if (!elements.sidebarNav) {
      return;
    }
    var alertCounts =
      window.OPTIGEST_COMM && window.OPTIGEST_COMM.computeStoreAlertCounts
        ? window.OPTIGEST_COMM.computeStoreAlertCounts(state.storeId)
        : {};

    elements.sidebarNav.innerHTML = data.MODULES.map(function (mod) {
      var isActive = mod.id === state.activeModuleId;
      var count = Number(alertCounts[mod.id] || 0);
      var alertBadgeHtml =
        count > 0
          ? '<span class="nav-item__alert-badge" title="' +
            count +
            ' alerte(s) / rappel(s)">' +
            count +
            '</span>'
          : '';
      var tagHtml =
        mod.status === 'demo'
          ? '<span class="nav-item__tag nav-item__tag--demo">' + (state.demoMode ? 'Démo' : 'Actif') + '</span>'
          : mod.status === 'active'
          ? '<span class="nav-item__tag nav-item__tag--active">Actif</span>'
          : '<span class="nav-item__tag nav-item__tag--next">' + (mod.id === 'ai-agent' ? 'Ph. 8' : 'Suiv.') + '</span>';

      return (
        '<li>' +
        '<button type="button" class="nav-item' +
        (isActive ? ' is-active' : '') +
        '" data-module-id="' +
        mod.id +
        '" id="nav-' +
        mod.id +
        '"' +
        (isActive ? ' aria-current="page"' : '') +
        '>' +
        mod.icon +
        '<span class="nav-item__label">' +
        mod.label +
        '</span>' +
        alertBadgeHtml +
        tagHtml +
        '</button>' +
        '</li>'
      );
    }).join('');

    elements.sidebarNav.querySelectorAll('[data-module-id]').forEach(function (btn) {
      btn.addEventListener('click', function () {
        navigateTo(btn.getAttribute('data-module-id'));
        setMobileSidebar(false);
      });
    });
  }

  window.OPTIGEST_REFRESH_SIDEBAR_BADGES = renderSidebarNav;

  function renderAuthScreen() {
    if (!elements.mainContent) {
      return;
    }
    var errHtml = state.authError
      ? '<p class="auth-card__error" role="alert">' + state.authError + '</p>'
      : '';

    elements.mainContent.innerHTML =
      '<section class="shell-card auth-card" aria-labelledby="auth-heading">' +
      '<span class="shell-card__module-code">Firebase Auth · optigest-app</span>' +
      '<h1 class="shell-card__heading" id="auth-heading">Connexion OPTIGEST</h1>' +
      '<p class="shell-card__desc">Connectez-vous avec votre compte magasin pour accéder aux données isolées de votre enseigne.</p>' +
      errHtml +
      '<form id="firebase-login-form" class="auth-form">' +
      '<div class="auth-form__field">' +
      '<label for="login-email">Email professionnel</label>' +
      '<input type="email" id="login-email" required autocomplete="username" placeholder="opticien@magasin.ma">' +
      '</div>' +
      '<div class="auth-form__field">' +
      '<label for="login-password">Mot de passe</label>' +
      '<input type="password" id="login-password" required autocomplete="current-password" placeholder="••••••••">' +
      '</div>' +
      '<button type="submit" class="btn btn--primary" ' +
      (state.authLoading ? 'disabled' : '') +
      '>' +
      (state.authLoading ? 'Connexion...' : 'Se connecter') +
      '</button>' +
      '</form>' +
      '</section>';

    var form = document.getElementById('firebase-login-form');
    if (form) {
      form.addEventListener('submit', function (e) {
        e.preventDefault();
        var email = document.getElementById('login-email').value.trim();
        var password = document.getElementById('login-password').value;
        state.authLoading = true;
        state.authError = '';
        renderAuthScreen();

        fb.signInWithEmail(email, password)
          .catch(function (err) {
            state.authLoading = false;
            state.authError = err && err.message ? err.message : 'Identifiants invalides.';
            renderAuthScreen();
          });
      });
    }
  }

  function refreshLiveDashboard() {
    if (state.demoMode || !state.user || !state.tenantId || !fb) {
      return Promise.resolve();
    }
    var days = state.chartPeriod === '14j' ? 14 : 7;
    return fb
      .fetchDashboardData(state.tenantId, state.storeId, days, state.stores)
      .then(function (liveData) {
        state.liveData = liveData;
      })
      .catch(function (err) {
        showToast('Erreur Firestore : ' + (err && err.message ? err.message : 'accès refusé'));
      });
  }

  function renderMainView() {
    if (!elements.mainContent) {
      return;
    }

    if (elements.logoutBtn) {
      var hideLogout = state.bypassAuth || state.demoMode || !state.user;
      elements.logoutBtn.hidden = hideLogout;
      elements.logoutBtn.style.display = hideLogout ? 'none' : '';
    }

    if (!state.bypassAuth && !state.demoMode && !state.user) {
      renderAuthScreen();
      return;
    }

    if (!state.bypassAuth && (state.status === 'pending' || state.status === 'suspended')) {
      elements.mainContent.innerHTML =
        '<section class="shell-card" aria-labelledby="account-status-heading">' +
        '<span class="shell-card__module-code">Accès restreint</span>' +
        '<h1 class="shell-card__heading" id="account-status-heading">' +
        (state.status === 'pending' ? 'Compte en attente de validation' : 'Compte suspendu') +
        '</h1>' +
        '<p class="shell-card__desc">Veuillez contacter le Super Admin OPTIGEST pour activer votre accès.</p>' +
        '</section>';
      return;
    }

    var currentModule =
      data.MODULES.find(function (m) {
        return m.id === state.activeModuleId;
      }) || data.MODULES[0];

    document.title = 'OPTIGEST v3.0 — ' + currentModule.label;

    if (currentModule.id === 'dashboard') {
      pages.renderDashboard(elements.mainContent, state, {
        onChartPeriodChange: function (period) {
          state.chartPeriod = period;
          if (state.demoMode) {
            renderMainView();
          } else {
            refreshLiveDashboard().then(renderMainView);
          }
        },
        onStatusFilterChange: function (status) {
          state.orderStatusFilter = status;
          renderMainView();
        },
        onQuickShortcut: function (targetModuleId, noticeText) {
          if (targetModuleId === 'orders' && pages.openNewOrderModal) {
            pages.openNewOrderModal();
          }
          if (targetModuleId === 'clients') {
            navigateTo('prescriptions');
            showToast('Saisissez et archivez le nouveau client depuis la feuille Prescriptions.');
            return;
          }
          navigateTo(targetModuleId);
          if (noticeText && targetModuleId !== 'orders') {
            showToast(noticeText);
          }
        },
        onOpenAiDrawer: function () {
          setAiDrawer(true);
        }
      });
    } else if (currentModule.id === 'clients' && pages.renderClientsPage) {
      pages.renderClientsPage(elements.mainContent, state, {
        onNotify: function (msg) {
          showToast(msg);
        },
        onOpenClientFile: function (clientId) {
          state.selectedClientId = clientId;
          renderMainView();
        }
      });
    } else if (currentModule.id === 'prescriptions' && pages.renderPrescriptionsPage) {
      pages.renderPrescriptionsPage(elements.mainContent, state, {
        onNotify: function (msg) {
          showToast(msg);
        },
        onOpenClientFile: function (clientId) {
          state.selectedClientId = clientId;
          navigateTo('clients');
        }
      });
    } else if (currentModule.id === 'inventory' && pages.renderInventoryPage) {
      pages.renderInventoryPage(elements.mainContent, state, {
        onNotify: function (msg) {
          showToast(msg);
        }
      });
    } else if (currentModule.id === 'orders' && pages.renderOrdersPage) {
      pages.renderOrdersPage(elements.mainContent, state, {
        onNotify: function (msg) {
          showToast(msg);
        }
      });
    } else if (currentModule.id === 'payments' && pages.renderPaymentsPage) {
      pages.renderPaymentsPage(elements.mainContent, state, {
        onNotify: function (msg) {
          showToast(msg);
        }
      });
    } else if (currentModule.id === 'accounting' && pages.renderAccountingPage) {
      pages.renderAccountingPage(elements.mainContent, state, {
        onNotify: function (msg) {
          showToast(msg);
        }
      });
    } else if (currentModule.id === 'deliveries' && pages.renderDeliveriesPage) {
      pages.renderDeliveriesPage(elements.mainContent, state, {
        onNotify: function (msg) {
          showToast(msg);
        }
      });
    } else if (currentModule.id === 'bdd' && pages.renderBddPage) {
      pages.renderBddPage(elements.mainContent, state, {
        onNotify: function (msg) {
          showToast(msg);
        }
      });
    } else if (currentModule.id === 'reminders' && pages.renderRemindersPage) {
      pages.renderRemindersPage(elements.mainContent, state, {
        onNotify: function (msg) {
          showToast(msg);
        }
      });
    } else if (currentModule.id === 'ai-agent' && pages.renderAiAgentPage) {
      pages.renderAiAgentPage(elements.mainContent, state, {
        onNotify: function (msg) {
          showToast(msg);
        },
        onNavigate: function (targetModuleId) {
          navigateTo(targetModuleId);
        }
      });
    } else {
      pages.renderModuleShell(elements.mainContent, currentModule, state, {
        onNavigate: function (targetModuleId) {
          navigateTo(targetModuleId);
        },
        onOpenAiDrawer: function () {
          setAiDrawer(true);
        }
      });
    }
  }

  function navigateTo(moduleId) {
    var exists = data.MODULES.some(function (m) {
      return m.id === moduleId;
    });
    if (!exists) {
      return;
    }
    state.activeModuleId = moduleId;
    if (window.history && typeof window.history.replaceState === 'function') {
      window.history.replaceState(null, '', window.location.pathname + window.location.search + '#' + moduleId);
    } else {
      window.location.hash = moduleId;
    }
    renderSidebarNav();
    renderMainView();
    window.scrollTo({ top: 0, behavior: 'auto' });
  }

  function setMobileSidebar(isOpen) {
    state.mobileSidebarOpen = Boolean(isOpen);
    if (elements.sidebar) {
      elements.sidebar.classList.toggle('is-open', state.mobileSidebarOpen);
    }
    if (elements.sidebarBackdrop) {
      elements.sidebarBackdrop.classList.toggle('is-open', state.mobileSidebarOpen);
    }
    if (elements.menuToggleBtn) {
      elements.menuToggleBtn.setAttribute('aria-expanded', String(state.mobileSidebarOpen));
    }
  }

  function setAiDrawer(isOpen) {
    state.aiDrawerOpen = Boolean(isOpen);
    if (elements.aiDrawer) {
      elements.aiDrawer.classList.toggle('is-open', state.aiDrawerOpen);
      elements.aiDrawer.setAttribute('aria-hidden', String(!state.aiDrawerOpen));
    }
    if (elements.aiBackdrop) {
      elements.aiBackdrop.classList.toggle('is-open', state.aiDrawerOpen);
    }
    if (elements.aiFab) {
      elements.aiFab.setAttribute('aria-expanded', String(state.aiDrawerOpen));
    }
    if (state.aiDrawerOpen && elements.aiCloseBtn) {
      elements.aiCloseBtn.focus();
    }
  }

  function updateNetworkIndicator() {
    if (!elements.networkPill || !elements.networkText) {
      return;
    }
    var online = typeof navigator !== 'undefined' ? navigator.onLine !== false : true;
    elements.networkPill.classList.toggle('is-offline', !online);
    elements.networkText.textContent = online ? 'En ligne' : 'Hors ligne';
  }

  function bindGlobalEvents() {
    if (elements.storeSelector) {
      elements.storeSelector.addEventListener('change', function (e) {
        state.storeId = e.target.value;
        var list = state.stores && state.stores.length > 0 ? state.stores : data.STORES;
        var selected = list.find(function (s) {
          return s.id === state.storeId;
        });
        if (state.demoMode) {
          renderMainView();
          if (selected) {
            showToast('Aperçu démo basculé sur : ' + selected.name);
          }
        } else {
          refreshLiveDashboard().then(function () {
            renderMainView();
            if (selected) {
              showToast('Magasin actif : ' + selected.name);
            }
          });
        }
      });
    }

    function getLoadedAppVersion() {
      var meta = document.querySelector('meta[name="optigest-version"]');
      return meta ? (meta.getAttribute('content') || '').trim() : '';
    }

    function performHardSync(versionTag) {
      var syncParam = (versionTag ? 'v=' + encodeURIComponent(versionTag) + '&' : '') + 'sync=' + Date.now();
      var targetUrl = window.location.pathname + '?' + syncParam + '#' + state.activeModuleId;

      var clearCachesPromise =
        window.caches && typeof window.caches.keys === 'function'
          ? window.caches
              .keys()
              .then(function (keys) {
                return Promise.all(
                  keys.map(function (k) {
                    return window.caches.delete(k);
                  })
                );
              })
              .catch(function () {})
          : Promise.resolve();

      clearCachesPromise.finally(function () {
        if (typeof window.fetch === 'function' && window.location.protocol !== 'file:') {
          window
            .fetch(window.location.pathname + '?' + syncParam, { cache: 'no-store' })
            .catch(function () {})
            .finally(function () {
              window.location.replace(targetUrl);
            });
        } else {
          window.location.replace(targetUrl);
        }
      });
    }

    function checkForAppUpdate(silent) {
      if (typeof window.fetch !== 'function' || window.location.protocol === 'file:') {
        return;
      }
      var loadedVersion = getLoadedAppVersion();
      var basePath = window.location.pathname.replace(/[^/]*$/, '');
      var versionUrl = basePath + 'version.json?t=' + Date.now();

      window
        .fetch(versionUrl, { cache: 'no-store' })
        .then(function (res) {
          return res.ok ? res.json() : null;
        })
        .then(function (manifest) {
          if (!manifest || !manifest.version) {
            return;
          }
          var remoteVersion = String(manifest.version).trim();
          if (loadedVersion && remoteVersion !== loadedVersion) {
            var guardKey = 'optigest_synced_version';
            var alreadyTried = '';
            try {
              alreadyTried = window.sessionStorage.getItem(guardKey) || '';
            } catch (e) {}

            if (alreadyTried !== remoteVersion) {
              try {
                window.sessionStorage.setItem(guardKey, remoteVersion);
              } catch (e) {}
              if (!silent) {
                showToast('Nouvelle version détectée (' + remoteVersion + '), mise à jour...');
              }
              performHardSync(remoteVersion);
            }
          }
        })
        .catch(function () {});
    }

    if (elements.topbarDemoBtn) {
      elements.topbarDemoBtn.addEventListener('click', function () {
        if (pages.fillPrescriptionsDemo) {
          pages.fillPrescriptionsDemo();
        }
        if (state.activeModuleId !== 'prescriptions') {
          navigateTo('prescriptions');
        } else {
          renderMainView();
        }
        showToast('Dossier de démonstration chargé.');
      });
    }

    if (elements.refreshBtn) {
      elements.refreshBtn.addEventListener('click', function () {
        elements.refreshBtn.disabled = true;
        showToast('Actualisation depuis GitHub en cours...');
        performHardSync('');
      });
    }

    if (elements.topbarClearBtn) {
      elements.topbarClearBtn.addEventListener('click', function () {
        if (state.activeModuleId === 'prescriptions' && pages.clearPrescriptionsForm) {
          pages.clearPrescriptionsForm();
          renderMainView();
          showToast('Tous les champs de la feuille Prescriptions ont été vidés.');
        } else {
          state.searchQuery = '';
          if (elements.searchInput) {
            elements.searchInput.value = '';
          }
          if (elements.searchClearBtn) {
            elements.searchClearBtn.classList.remove('is-visible');
          }
          renderMainView();
          showToast('Champs et filtres réinitialisés.');
        }
      });
    }

    var downloadMenu = document.getElementById('topbar-download-menu');
    var printMenu = document.getElementById('topbar-print-menu');

    function closeInvoiceMenus() {
      if (downloadMenu) {
        downloadMenu.hidden = true;
      }
      if (printMenu) {
        printMenu.hidden = true;
      }
      if (elements.topbarDownloadInvoiceBtn) {
        elements.topbarDownloadInvoiceBtn.setAttribute('aria-expanded', 'false');
      }
      if (elements.topbarPrintInvoiceBtn) {
        elements.topbarPrintInvoiceBtn.setAttribute('aria-expanded', 'false');
      }
    }

    if (elements.topbarDownloadInvoiceBtn && downloadMenu) {
      elements.topbarDownloadInvoiceBtn.addEventListener('click', function (e) {
        e.stopPropagation();
        var willOpen = downloadMenu.hidden;
        closeInvoiceMenus();
        downloadMenu.hidden = !willOpen;
        elements.topbarDownloadInvoiceBtn.setAttribute('aria-expanded', String(willOpen));
      });
    }

    if (elements.topbarPrintInvoiceBtn && printMenu) {
      elements.topbarPrintInvoiceBtn.addEventListener('click', function (e) {
        e.stopPropagation();
        var willOpen = printMenu.hidden;
        closeInvoiceMenus();
        printMenu.hidden = !willOpen;
        elements.topbarPrintInvoiceBtn.setAttribute('aria-expanded', String(willOpen));
      });
    }

    document.querySelectorAll('[data-invoice-action]').forEach(function (item) {
      item.addEventListener('click', function (e) {
        e.stopPropagation();
        var action = item.getAttribute('data-invoice-action');
        var invoiceType = item.getAttribute('data-invoice-type') || 'definitive';
        closeInvoiceMenus();
        if (!window.OPTIGEST_INVOICE) {
          return;
        }
        if (action === 'download' && window.OPTIGEST_INVOICE.downloadInvoicePdf) {
          window.OPTIGEST_INVOICE.downloadInvoicePdf(state, showToast, invoiceType);
        } else if (action === 'print' && window.OPTIGEST_INVOICE.printInvoicePdf) {
          window.OPTIGEST_INVOICE.printInvoicePdf(state, showToast, invoiceType);
        }
      });
    });

    document.addEventListener('click', function (e) {
      if (
        !e.target.closest('#topbar-download-dropdown') &&
        !e.target.closest('#topbar-print-dropdown')
      ) {
        closeInvoiceMenus();
      }
    });

    document.addEventListener('keydown', function (e) {
      if (e.key === 'Escape') {
        closeInvoiceMenus();
      }
    });

    if (elements.topbarDownloadWordBtn) {
      elements.topbarDownloadWordBtn.addEventListener('click', function () {
        if (window.OPTIGEST_WORD && window.OPTIGEST_WORD.downloadActiveSheetWord) {
          window.OPTIGEST_WORD.downloadActiveSheetWord(state, showToast);
        }
      });
    }

    document.addEventListener('visibilitychange', function () {
      if (document.visibilityState === 'visible') {
        checkForAppUpdate(false);
      }
    });

    window.addEventListener('pageshow', function (event) {
      if (event && event.persisted) {
        checkForAppUpdate(false);
      }
    });

    // Vérification légère au démarrage (synchronise PC et téléphone en parallèle)
    window.setTimeout(function () {
      checkForAppUpdate(true);
    }, 1200);

    if (elements.logoutBtn && fb) {
      elements.logoutBtn.addEventListener('click', function () {
        fb.signOut().then(function () {
          showToast('Déconnexion effectuée.');
        });
      });
    }

    var searchableModules = ['dashboard', 'clients', 'prescriptions', 'inventory', 'orders', 'payments', 'accounting', 'deliveries', 'bdd', 'reminders'];

    if (elements.searchInput) {
      elements.searchInput.addEventListener('input', function (e) {
        state.searchQuery = e.target.value;
        if (elements.searchClearBtn) {
          elements.searchClearBtn.classList.toggle('is-visible', state.searchQuery.length > 0);
        }
        if (searchableModules.indexOf(state.activeModuleId) !== -1) {
          renderMainView();
        }
      });

      elements.searchInput.addEventListener('keydown', function (e) {
        if (
          e.key === 'Enter' &&
          searchableModules.indexOf(state.activeModuleId) === -1 &&
          state.searchQuery.trim().length > 0
        ) {
          e.preventDefault();
          navigateTo('dashboard');
          showToast('Filtrage appliqué sur le Tableau de bord.');
        }
      });
    }

    if (elements.searchClearBtn) {
      elements.searchClearBtn.addEventListener('click', function () {
        state.searchQuery = '';
        if (elements.searchInput) {
          elements.searchInput.value = '';
          elements.searchInput.focus();
        }
        elements.searchClearBtn.classList.remove('is-visible');
        if (searchableModules.indexOf(state.activeModuleId) !== -1) {
          renderMainView();
        }
      });
    }

    if (elements.menuToggleBtn) {
      elements.menuToggleBtn.addEventListener('click', function () {
        setMobileSidebar(!state.mobileSidebarOpen);
      });
    }

    if (elements.sidebarCloseBtn) {
      elements.sidebarCloseBtn.addEventListener('click', function () {
        setMobileSidebar(false);
      });
    }

    if (elements.sidebarBackdrop) {
      elements.sidebarBackdrop.addEventListener('click', function () {
        setMobileSidebar(false);
      });
    }

    if (elements.aiFab) {
      elements.aiFab.addEventListener('click', function () {
        setAiDrawer(!state.aiDrawerOpen);
      });
    }

    if (elements.aiCloseBtn) {
      elements.aiCloseBtn.addEventListener('click', function () {
        setAiDrawer(false);
      });
    }

    if (elements.aiBackdrop) {
      elements.aiBackdrop.addEventListener('click', function () {
        setAiDrawer(false);
      });
    }

    document.addEventListener('keydown', function (e) {
      if (e.key === 'Escape') {
        if (state.aiDrawerOpen) {
          setAiDrawer(false);
        } else if (state.mobileSidebarOpen) {
          setMobileSidebar(false);
        }
      }
    });

    window.addEventListener('online', updateNetworkIndicator);
    window.addEventListener('offline', updateNetworkIndicator);
  }

  function init() {
    var hashId = (window.location.hash || '').replace(/^#/, '');
    if (hashId && data.MODULES.some(function (m) { return m.id === hashId; })) {
      state.activeModuleId = hashId;
    }
    renderStoreOptions();
    renderSidebarNav();
    updateNetworkIndicator();
    bindGlobalEvents();

    if (!state.bypassAuth && !state.demoMode && fb) {
      fb.onAuthStateChanged(function (user) {
        state.authLoading = false;
        state.user = user || null;
        if (!user) {
          state.tenantId = null;
          state.role = null;
          state.status = null;
          state.liveData = null;
          state.stores = data.STORES;
          renderStoreOptions();
          renderMainView();
          return;
        }
        fb.loadUserContext(user.uid)
          .then(function (ctx) {
            state.tenantId = ctx.tenantId;
            state.role = ctx.role;
            state.status = ctx.status || 'active';
            state.stores = ctx.stores.length > 0 ? ctx.stores : data.STORES;
            state.storeId = state.stores[0].id;
            renderStoreOptions();
            return refreshLiveDashboard();
          })
          .then(renderMainView)
          .catch(function (err) {
            state.authError = err && err.message ? err.message : 'Erreur de chargement du profil.';
            renderMainView();
          });
      });
    } else {
      renderMainView();
    }
  }

  init();
})();
