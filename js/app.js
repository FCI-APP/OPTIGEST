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
    toastRegion: document.getElementById('toast-region'),
    appUpdateBanner: document.getElementById('app-update-banner'),
    appUpdateBannerText: document.getElementById('app-update-banner-text'),
    appUpdateReloadBtn: document.getElementById('app-update-reload-btn'),
    appUpdateDismissBtn: document.getElementById('app-update-dismiss-btn')
  };

  var toastTimer = null;
  var realtimeRenderTimer = null;
  var pendingRealtimeRender = false;
  var pendingUpdateVersion = '';
  var swRegistrationRef = null;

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

  function updateNetworkIndicator(syncDetail) {
    if (!elements.networkPill || !elements.networkText) {
      return;
    }
    var online = typeof navigator !== 'undefined' ? navigator.onLine !== false : true;
    var syncInfo = syncDetail || (fb && fb.getSyncStatus ? fb.getSyncStatus() : null);

    elements.networkPill.classList.remove('is-offline', 'is-syncing', 'is-local');

    if (!online) {
      elements.networkPill.classList.add('is-offline');
      elements.networkText.textContent = 'Hors ligne';
      elements.networkPill.title = 'Connexion réseau coupée — cache local actif';
      return;
    }

    if (syncInfo && syncInfo.status === 'connected') {
      elements.networkText.textContent = 'Sync temps réel';
      elements.networkPill.title =
        'Firestore onSnapshot actif (' +
        (syncInfo.storeId || state.storeId) +
        ')' +
        (syncInfo.lastSyncAt ? ' · Dernière synchro : ' + syncInfo.lastSyncAt.slice(11, 19) : '');
    } else if (syncInfo && syncInfo.status === 'connecting') {
      elements.networkPill.classList.add('is-syncing');
      elements.networkText.textContent = 'Connexion sync...';
      elements.networkPill.title = 'Connexion aux écouteurs temps réel Firestore...';
    } else if (syncInfo && syncInfo.status === 'permission-denied') {
      elements.networkPill.classList.add('is-local');
      elements.networkText.textContent = 'Mode local';
      elements.networkPill.title =
        syncInfo.errorMessage || 'Règles Firestore : authentification requise pour la synchro cloud.';
    } else {
      elements.networkText.textContent = 'En ligne';
      elements.networkPill.title = 'En ligne';
    }
  }

  function isUserEditingMainContent() {
    var active = document.activeElement;
    if (!elements.mainContent) {
      return false;
    }
    if (active && elements.mainContent.contains(active)) {
      var tag = (active.tagName || '').toUpperCase();
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || active.isContentEditable) {
        return true;
      }
    }
    if (elements.mainContent.querySelector('.modal-backdrop:not([hidden])')) {
      return true;
    }
    return false;
  }

  function handleRealtimeDataSync(detail) {
    if (!detail || !detail.changed) {
      return;
    }
    if (realtimeRenderTimer) {
      window.clearTimeout(realtimeRenderTimer);
    }
    realtimeRenderTimer = window.setTimeout(function () {
      realtimeRenderTimer = null;
      if (!state.demoMode && fb && fb.computeDashboardDataFromCache) {
        var days = state.chartPeriod === '14j' ? 14 : 7;
        state.liveData = fb.computeDashboardDataFromCache(
          state.tenantId,
          state.storeId,
          days,
          state.stores
        );
      }
      renderSidebarNav();
      if (isUserEditingMainContent()) {
        pendingRealtimeRender = true;
        return;
      }
      pendingRealtimeRender = false;
      renderMainView();
    }, 140);
  }

  function startRealtimeSync() {
    if (!fb || typeof fb.subscribeStoreCollections !== 'function') {
      return;
    }
    var tenantId = state.tenantId || (fb.DEV_PROFILE && fb.DEV_PROFILE.tenant_id) || 'demo-tenant';
    fb.subscribeStoreCollections(tenantId, state.storeId, handleRealtimeDataSync);
  }

  function showUpdateBanner(versionTag) {
    if (!elements.appUpdateBanner) {
      return;
    }
    pendingUpdateVersion = versionTag || pendingUpdateVersion || '';
    if (elements.appUpdateBannerText) {
      elements.appUpdateBannerText.textContent = pendingUpdateVersion
        ? 'Nouvelle version disponible (v' + pendingUpdateVersion + ') — Actualiser'
        : 'Nouvelle version disponible — Actualiser';
    }
    elements.appUpdateBanner.hidden = false;
  }

  function hideUpdateBanner() {
    if (elements.appUpdateBanner) {
      elements.appUpdateBanner.hidden = true;
    }
  }

  function bindGlobalEvents() {
    if (elements.mainContent) {
      elements.mainContent.addEventListener('focusout', function () {
        if (!pendingRealtimeRender) {
          return;
        }
        window.setTimeout(function () {
          if (pendingRealtimeRender && !isUserEditingMainContent()) {
            pendingRealtimeRender = false;
            renderMainView();
          }
        }, 120);
      });
    }

    if (elements.storeSelector) {
      elements.storeSelector.addEventListener('change', function (e) {
        state.storeId = e.target.value;
        var list = state.stores && state.stores.length > 0 ? state.stores : data.STORES;
        var selected = list.find(function (s) {
          return s.id === state.storeId;
        });
        startRealtimeSync();
        if (state.demoMode) {
          renderSidebarNav();
          renderMainView();
          if (selected) {
            showToast('Magasin actif : ' + selected.name + ' (synchro temps réel)');
          }
        } else {
          refreshLiveDashboard().then(function () {
            renderSidebarNav();
            renderMainView();
            if (selected) {
              showToast('Magasin actif : ' + selected.name);
            }
          });
        }
      });
    }

    function getLoadedAppVersion() {
      if (window.APP_VERSION) {
        return String(window.APP_VERSION).trim();
      }
      if (window.OPTIGEST_APP_VERSION) {
        return String(window.OPTIGEST_APP_VERSION).trim();
      }
      var meta = document.querySelector('meta[name="optigest-version"]');
      return meta ? (meta.getAttribute('content') || '').trim() : '';
    }

    function performHardSync(versionTag) {
      var syncParam = (versionTag ? 'v=' + encodeURIComponent(versionTag) + '&' : '') + 'sync=' + Date.now();
      var targetUrl = window.location.pathname + '?' + syncParam + '#' + state.activeModuleId;

      if (swRegistrationRef && swRegistrationRef.waiting) {
        try {
          swRegistrationRef.waiting.postMessage({ type: 'SKIP_WAITING' });
        } catch (e) {}
      }
      if (navigator.serviceWorker && navigator.serviceWorker.controller) {
        try {
          navigator.serviceWorker.controller.postMessage({ type: 'CLEAR_CACHES' });
        } catch (e2) {}
      }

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

    var AUTO_SYNC_GUARD_KEY = 'optigest_auto_sync_ver_v1';
    var autoSyncScheduled = false;

    function triggerAutoUpdateIfSafe(remoteVersion) {
      var targetVer = String(remoteVersion || '').trim();
      if (!targetVer || autoSyncScheduled) {
        return;
      }
      try {
        if (window.sessionStorage && window.sessionStorage.getItem(AUTO_SYNC_GUARD_KEY) === targetVer) {
          showUpdateBanner(targetVer);
          return;
        }
      } catch (e) {}

      if (isUserEditingMainContent()) {
        pendingUpdateVersion = targetVer;
        showUpdateBanner(targetVer);
        return;
      }

      autoSyncScheduled = true;
      try {
        if (window.sessionStorage) {
          window.sessionStorage.setItem(AUTO_SYNC_GUARD_KEY, targetVer);
        }
      } catch (e2) {}
      showToast('Mise à jour automatique vers v' + targetVer + '...');
      window.setTimeout(function () {
        performHardSync(targetVer);
      }, 600);
    }

    function checkForAppUpdate(silent) {
      if (typeof window.fetch !== 'function' || window.location.protocol === 'file:') {
        return;
      }
      if (swRegistrationRef && typeof swRegistrationRef.update === 'function') {
        swRegistrationRef.update().catch(function () {});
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
            pendingUpdateVersion = remoteVersion;
            if (silent) {
              triggerAutoUpdateIfSafe(remoteVersion);
            } else {
              showUpdateBanner(remoteVersion);
              showToast('Nouvelle version disponible (v' + remoteVersion + ') — cliquez sur Actualiser.');
            }
          }
        })
        .catch(function () {});
    }

    function registerServiceWorker() {
      if (!('serviceWorker' in navigator) || window.location.protocol === 'file:') {
        return;
      }
      var isSecure =
        window.location.protocol === 'https:' ||
        window.location.hostname === 'localhost' ||
        window.location.hostname === '127.0.0.1';
      if (!isSecure) {
        return;
      }
      var ver = getLoadedAppVersion() || '20270101-53';
      var swUrl = './sw.js?v=' + encodeURIComponent(ver);
      var hadController = Boolean(navigator.serviceWorker.controller);

      navigator.serviceWorker.addEventListener('controllerchange', function () {
        if (!hadController) {
          hadController = true;
          return;
        }
        checkForAppUpdate(true);
      });

      navigator.serviceWorker
        .register(swUrl, { updateViaCache: 'none' })
        .then(function (registration) {
          swRegistrationRef = registration;

          if (registration.waiting && navigator.serviceWorker.controller) {
            checkForAppUpdate(true);
          }

          registration.addEventListener('updatefound', function () {
            var installing = registration.installing;
            if (!installing) {
              return;
            }
            installing.addEventListener('statechange', function () {
              if (installing.state === 'installed' && navigator.serviceWorker.controller) {
                checkForAppUpdate(true);
              }
            });
          });
        })
        .catch(function () {
          // Service Worker non critique : repli vers la vérification version.json
        });
    }

    if (elements.appUpdateReloadBtn) {
      elements.appUpdateReloadBtn.addEventListener('click', function () {
        elements.appUpdateReloadBtn.disabled = true;
        showToast('Mise à jour de OPTIGEST en cours...');
        performHardSync(pendingUpdateVersion);
      });
    }

    if (elements.appUpdateDismissBtn) {
      elements.appUpdateDismissBtn.addEventListener('click', hideUpdateBanner);
    }

    registerServiceWorker();

    // Vérification automatique des mises à jour (démarrage, retour sur téléphone/onglet, toutes les 45 s)
    window.setTimeout(function () {
      checkForAppUpdate(true);
    }, 1500);

    document.addEventListener('visibilitychange', function () {
      if (document.visibilityState === 'visible') {
        checkForAppUpdate(true);
      }
    });

    window.addEventListener('pageshow', function (evt) {
      if (evt && evt.persisted) {
        checkForAppUpdate(true);
      }
    });

    window.setInterval(function () {
      if (document.visibilityState === 'visible') {
        checkForAppUpdate(true);
      }
    }, 45000);

    if (elements.topbarDemoBtn) {
      elements.topbarDemoBtn.addEventListener('click', function () {
        var demoInfo = null;
        if (pages.fillPrescriptionsDemo) {
          demoInfo = pages.fillPrescriptionsDemo();
        }
        if (state.activeModuleId !== 'prescriptions') {
          navigateTo('prescriptions');
        } else {
          renderMainView();
        }
        if (demoInfo) {
          showToast('Démo ' + (demoInfo.index + 1) + '/' + demoInfo.total + ' : ' + demoInfo.clientName + ' (' + demoInfo.summary + ')');
        } else {
          showToast('Dossier de démonstration chargé.');
        }
      });
    }

    if (elements.refreshBtn) {
      elements.refreshBtn.addEventListener('click', function () {
        elements.refreshBtn.disabled = true;
        showToast('Actualisation de OPTIGEST en cours...');
        performHardSync(pendingUpdateVersion);
      });
    }

    function openClearSheetModal(sheetConfig) {
      var existing = document.getElementById('sheet-clear-modal');
      if (existing) {
        existing.remove();
      }
      var list = state.stores && state.stores.length > 0 ? state.stores : data.STORES;
      var activeStore =
        list.find(function (s) {
          return s.id === state.storeId;
        }) || list[0];
      var storeLabel = activeStore ? activeStore.name : state.storeId;

      var modal = document.createElement('div');
      modal.id = 'sheet-clear-modal';
      modal.className = 'modal-backdrop';
      modal.innerHTML =
        '<div class="modal-card" role="dialog" aria-modal="true" aria-labelledby="sheet-clear-title">' +
        '<div class="modal-card__header">' +
        '<h2 class="modal-card__title" id="sheet-clear-title">Vider la feuille « ' + sheetConfig.label + ' » ?</h2>' +
        '<button type="button" class="btn btn--secondary btn--sm" id="sheet-clear-close" aria-label="Fermer">&times;</button>' +
        '</div>' +
        '<div class="modal-card__body" style="display:grid;gap:12px;">' +
        '<p style="margin:0;font-size:13.5px;line-height:1.5;">' +
        sheetConfig.description +
        ' pour <strong>' + storeLabel + '</strong> (PC et téléphone synchronisés).' +
        '</p>' +
        '<p style="margin:0;font-size:12.5px;color:var(--color-text-muted);">' +
        'Les autres feuilles ainsi que votre clé API Gemini locale restent intactes.' +
        '</p>' +
        '<div style="display:flex;gap:10px;justify-content:flex-end;flex-wrap:wrap;margin-top:4px;">' +
        '<button type="button" class="btn btn--secondary" id="sheet-clear-cancel">Annuler</button>' +
        '<button type="button" class="btn btn--primary" id="sheet-clear-confirm">Oui, vider cette feuille</button>' +
        '</div>' +
        '</div>' +
        '</div>';

      document.body.appendChild(modal);

      var closeModal = function () {
        modal.remove();
      };
      modal.addEventListener('click', function (e) {
        if (e.target === modal) closeModal();
      });
      var closeBtn = document.getElementById('sheet-clear-close');
      var cancelBtn = document.getElementById('sheet-clear-cancel');
      if (closeBtn) closeBtn.addEventListener('click', closeModal);
      if (cancelBtn) cancelBtn.addEventListener('click', closeModal);

      var confirmBtn = document.getElementById('sheet-clear-confirm');
      if (confirmBtn) {
        confirmBtn.addEventListener('click', function () {
          confirmBtn.disabled = true;
          state.searchQuery = '';
          if (elements.searchInput) {
            elements.searchInput.value = '';
          }
          if (elements.searchClearBtn) {
            elements.searchClearBtn.classList.remove('is-visible');
          }

          var finish = function () {
            closeModal();
            if (!state.demoMode && fb && fb.computeDashboardDataFromCache) {
              var days = state.chartPeriod === '14j' ? 14 : 7;
              state.liveData = fb.computeDashboardDataFromCache(
                state.tenantId,
                state.storeId,
                days,
                state.stores
              );
            }
            renderSidebarNav();
            renderMainView();
            showToast('Données de la feuille « ' + sheetConfig.label + ' » vidées.');
          };

          if (typeof sheetConfig.onConfirm === 'function') {
            Promise.resolve(sheetConfig.onConfirm()).finally(finish);
          } else if (fb && typeof fb.clearStoreCollections === 'function' && sheetConfig.collections) {
            fb.clearStoreCollections(state.storeId, sheetConfig.collections).finally(finish);
          } else {
            finish();
          }
        });
      }
    }

    if (elements.topbarClearBtn) {
      elements.topbarClearBtn.addEventListener('click', function () {
        var mod = state.activeModuleId;
        if (mod === 'prescriptions' && pages.clearPrescriptionsForm) {
          pages.clearPrescriptionsForm();
          renderSidebarNav();
          renderMainView();
          showToast('Tous les champs de la feuille Prescriptions ont été vidés.');
          return;
        }
        if (mod === 'bdd' && pages.openClearBddModal) {
          pages.openClearBddModal();
          renderMainView();
          return;
        }

        var SHEET_CLEAR_MAP = {
          clients: {
            label: 'Gestion des clients',
            collections: [fb ? fb.COLLECTIONS.CLIENTS : 'clients'],
            description: 'Vous allez supprimer tous les dossiers clients affichés dans cette feuille'
          },
          orders: {
            label: 'Commandes',
            collections: [fb ? fb.COLLECTIONS.ORDERS : 'orders'],
            description: 'Vous allez supprimer toutes les commandes de cette feuille'
          },
          inventory: {
            label: 'Produits et stock',
            collections: [fb ? fb.COLLECTIONS.PRODUCTS : 'products'],
            description: 'Vous allez supprimer tous les produits, montures et verres du stock de cette feuille'
          },
          deliveries: {
            label: 'Livraisons',
            collections: [fb ? fb.COLLECTIONS.DELIVERIES : 'deliveries'],
            description: 'Vous allez supprimer toutes les livraisons planifiées et réalisées de cette feuille'
          },
          payments: {
            label: 'Paiements et factures',
            collections: [fb ? fb.COLLECTIONS.PAYMENTS : 'payments'],
            description: 'Vous allez supprimer tous les paiements et échéances de cette feuille'
          },
          accounting: {
            label: 'Comptabilité & Trésorerie',
            collections: ['client_ledger', 'supplier_payments'],
            description: 'Vous allez supprimer toutes les écritures clients et paiements fournisseurs de la comptabilité'
          },
          dashboard: {
            label: 'Analyse & Pilotage',
            description: 'Vous allez réinitialiser les filtres et la période d’affichage du tableau de bord (sans supprimer les données ni les compteurs des autres feuilles)',
            onConfirm: function () {
              state.chartPeriod = '7j';
              state.orderStatusFilter = 'Tous';
            }
          },
          reminders: {
            label: 'Rappels WhatsApp & SMS',
            collections: [fb ? fb.COLLECTIONS.REMINDERS : 'reminders'],
            description: 'Vous allez supprimer tous les rappels WhatsApp & SMS de cette feuille'
          },
          'ai-agent': {
            label: 'Agent Opticien IA',
            description: 'Vous allez effacer la conversation en cours et tout l’historique IA de cette feuille (les compteurs globaux restent synchronisés jusqu’au vidage via Archives & BDD)',
            onConfirm: function () {
              if (pages.clearAiAgentSheet) {
                pages.clearAiAgentSheet(state.storeId);
              }
            }
          }
        };

        var cfg = SHEET_CLEAR_MAP[mod];
        if (cfg) {
          openClearSheetModal(cfg);
          return;
        }

        state.searchQuery = '';
        if (elements.searchInput) {
          elements.searchInput.value = '';
        }
        if (elements.searchClearBtn) {
          elements.searchClearBtn.classList.remove('is-visible');
        }
        renderMainView();
        showToast('Champs et filtres réinitialisés.');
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

    // Vérification au démarrage + contrôle périodique (60 s) quand l'onglet est visible
    window.setTimeout(function () {
      checkForAppUpdate(true);
    }, 1200);

    window.setInterval(function () {
      if (document.visibilityState === 'visible') {
        checkForAppUpdate(true);
      }
    }, 60000);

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

    window.addEventListener('hashchange', function () {
      var nextId = (window.location.hash || '').replace(/^#/, '');
      if (
        nextId &&
        nextId !== state.activeModuleId &&
        data.MODULES.some(function (m) {
          return m.id === nextId;
        })
      ) {
        state.activeModuleId = nextId;
        renderSidebarNav();
        renderMainView();
        window.scrollTo({ top: 0, behavior: 'auto' });
      }
    });

    function openCloudSyncModal() {
      var existing = document.getElementById('cloud-sync-modal');
      if (existing) {
        existing.remove();
      }
      var syncInfo = fb && fb.getSyncStatus ? fb.getSyncStatus() : {};
      var cloudUser = fb && fb.getCloudUser ? fb.getCloudUser() : null;
      var modal = document.createElement('div');
      modal.id = 'cloud-sync-modal';
      modal.className = 'modal-backdrop';
      modal.innerHTML =
        '<div class="modal-card" role="dialog" aria-modal="true" aria-labelledby="cloud-sync-title">' +
        '<div class="modal-card__header">' +
        '<h2 class="modal-card__title" id="cloud-sync-title">Synchronisation temps réel Firestore</h2>' +
        '<button type="button" class="btn btn--secondary btn--sm" id="cloud-sync-close" aria-label="Fermer">&times;</button>' +
        '</div>' +
        '<div class="modal-card__body">' +
        '<p class="shell-card__desc" style="margin-bottom:12px;">' +
        (cloudUser
          ? 'Connecté à Firebase Auth : <strong>' + (cloudUser.email || cloudUser.uid) + '</strong>. Magasin actif : <strong>' + state.storeId + '</strong>.'
          : 'État actuel : <strong>' +
            (syncInfo.status === 'connected' ? 'Sync temps réel active' : 'Mode local (règles Firestore actives)') +
            '</strong>. Connectez votre compte opticien Firebase (une seule fois sur PC et téléphone) pour activer la synchronisation instantanée PC ↔ mobile sous les règles de sécurité strictes.') +
        '</p>' +
        (cloudUser
          ? '<div style="display:flex;gap:8px;flex-wrap:wrap;">' +
            '<button type="button" class="btn btn--primary btn--sm" id="cloud-sync-reconnect">Reconnecter les écouteurs</button>' +
            '<button type="button" class="btn btn--secondary btn--sm" id="cloud-sync-logout">Se déconnecter du Cloud</button>' +
            '</div>'
          : '<form id="cloud-sync-form" class="auth-form">' +
            '<p id="cloud-sync-err" class="auth-card__error" hidden></p>' +
            '<div class="auth-form__field"><label for="cloud-sync-email">Email Firebase OPTIGEST</label><input type="email" id="cloud-sync-email" required autocomplete="username" placeholder="opticien@magasin.ma"></div>' +
            '<div class="auth-form__field"><label for="cloud-sync-password">Mot de passe</label><input type="password" id="cloud-sync-password" required autocomplete="current-password" placeholder="••••••••"></div>' +
            '<div style="display:flex;gap:8px;flex-wrap:wrap;margin-top:8px;">' +
            '<button type="submit" class="btn btn--primary btn--sm" id="cloud-sync-submit">Activer Sync temps réel</button>' +
            '<button type="button" class="btn btn--secondary btn--sm" id="cloud-sync-cancel">Continuer en mode local</button>' +
            '</div>' +
            '</form>') +
        '</div>' +
        '</div>';

      document.body.appendChild(modal);

      var closeModal = function () {
        modal.remove();
      };
      modal.addEventListener('click', function (e) {
        if (e.target === modal) closeModal();
      });
      var closeBtn = document.getElementById('cloud-sync-close');
      if (closeBtn) closeBtn.addEventListener('click', closeModal);
      var cancelBtn = document.getElementById('cloud-sync-cancel');
      if (cancelBtn) cancelBtn.addEventListener('click', closeModal);

      var reconnectBtn = document.getElementById('cloud-sync-reconnect');
      if (reconnectBtn) {
        reconnectBtn.addEventListener('click', function () {
          startRealtimeSync();
          showToast('Écouteurs Firestore temps réel relancés.');
          closeModal();
        });
      }

      var logoutCloudBtn = document.getElementById('cloud-sync-logout');
      if (logoutCloudBtn && fb && fb.signOutCloudSync) {
        logoutCloudBtn.addEventListener('click', function () {
          fb.signOutCloudSync().then(function () {
            showToast('Session Cloud Firebase déconnectée.');
            closeModal();
          });
        });
      }

      var form = document.getElementById('cloud-sync-form');
      if (form && fb && fb.signInCloudSync) {
        form.addEventListener('submit', function (e) {
          e.preventDefault();
          var email = (document.getElementById('cloud-sync-email').value || '').trim();
          var password = document.getElementById('cloud-sync-password').value || '';
          var submitBtn = document.getElementById('cloud-sync-submit');
          var errBox = document.getElementById('cloud-sync-err');
          if (submitBtn) {
            submitBtn.disabled = true;
            submitBtn.textContent = 'Connexion...';
          }
          if (errBox) errBox.hidden = true;
          fb.signInCloudSync(email, password)
            .then(function () {
              startRealtimeSync();
              showToast('Synchronisation Firestore temps réel activée.');
              closeModal();
            })
            .catch(function (err) {
              if (submitBtn) {
                submitBtn.disabled = false;
                submitBtn.textContent = 'Activer Sync temps réel';
              }
              if (errBox) {
                errBox.textContent = (err && err.message) || 'Identifiants Firebase invalides.';
                errBox.hidden = false;
              }
            });
        });
      }
    }

    if (elements.networkPill) {
      elements.networkPill.addEventListener('click', function () {
        if (!fb) return;
        openCloudSyncModal();
      });
    }

    window.addEventListener('online', function () {
      updateNetworkIndicator();
      checkForAppUpdate(true);
    });
    window.addEventListener('offline', function () {
      updateNetworkIndicator();
    });
    window.addEventListener('optigest:sync-status', function (event) {
      updateNetworkIndicator(event && event.detail ? event.detail : null);
    });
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
          if (fb.unsubscribeAllCollections) {
            fb.unsubscribeAllCollections();
          }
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
            startRealtimeSync();
            return refreshLiveDashboard();
          })
          .then(renderMainView)
          .catch(function (err) {
            state.authError = err && err.message ? err.message : 'Erreur de chargement du profil.';
            renderMainView();
          });
      });
    } else {
      if (fb && typeof fb.onCloudAuthStateChanged === 'function') {
        fb.onCloudAuthStateChanged(function (cloudUser) {
          if (cloudUser) {
            startRealtimeSync();
          }
        });
      }
      startRealtimeSync();
      renderMainView();
    }
  }

  init();
})();
