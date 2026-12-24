/* ==========================================================================
   OPTIGEST v3.0 — Phase 1
   Contrôleur UI principal (navigation 10 modules, store_id, recherche démo,
   statut réseau, tiroir Agent IA). Aucun appel réseau ni base de données.
   ========================================================================== */

(function () {
  'use strict';

  var data = window.OPTIGEST_DATA;
  var pages = window.OPTIGEST_PAGES;

  var state = {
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
    elements.storeSelector.innerHTML = data.STORES.map(function (store) {
      return '<option value="' + store.id + '">' + store.name + '</option>';
    }).join('');
    elements.storeSelector.value = state.storeId;
  }

  function renderSidebarNav() {
    if (!elements.sidebarNav) {
      return;
    }
    elements.sidebarNav.innerHTML = data.MODULES.map(function (mod) {
      var isActive = mod.id === state.activeModuleId;
      var tagHtml =
        mod.status === 'demo'
          ? '<span class="nav-item__tag nav-item__tag--demo">Démo</span>'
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

  function renderMainView() {
    if (!elements.mainContent) {
      return;
    }

    var currentModule =
      data.MODULES.find(function (m) {
        return m.id === state.activeModuleId;
      }) || data.MODULES[0];

    document.title = 'OPTIGEST v3.0 — ' + currentModule.label + ' (Phase 1)';

    if (currentModule.id === 'dashboard') {
      pages.renderDashboard(elements.mainContent, state, {
        onChartPeriodChange: function (period) {
          state.chartPeriod = period;
          renderMainView();
        },
        onStatusFilterChange: function (status) {
          state.orderStatusFilter = status;
          renderMainView();
        },
        onQuickShortcut: function (targetModuleId, noticeText) {
          navigateTo(targetModuleId);
          showToast(noticeText);
        },
        onOpenAiDrawer: function () {
          setAiDrawer(true);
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
        var selected = data.STORES.find(function (s) {
          return s.id === state.storeId;
        });
        renderMainView();
        if (selected) {
          showToast('Aperçu démo basculé sur : ' + selected.name);
        }
      });
    }

    if (elements.searchInput) {
      elements.searchInput.addEventListener('input', function (e) {
        state.searchQuery = e.target.value;
        if (elements.searchClearBtn) {
          elements.searchClearBtn.classList.toggle('is-visible', state.searchQuery.length > 0);
        }
        if (state.activeModuleId === 'dashboard') {
          renderMainView();
        }
      });

      elements.searchInput.addEventListener('keydown', function (e) {
        if (e.key === 'Enter' && state.activeModuleId !== 'dashboard' && state.searchQuery.trim().length > 0) {
          e.preventDefault();
          navigateTo('dashboard');
          showToast('Filtrage démo appliqué sur le Tableau de bord.');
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
        if (state.activeModuleId === 'dashboard') {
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
    renderStoreOptions();
    renderSidebarNav();
    updateNetworkIndicator();
    bindGlobalEvents();
    renderMainView();
  }

  init();
})();
