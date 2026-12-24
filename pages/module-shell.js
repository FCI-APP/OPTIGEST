/* ==========================================================================
   OPTIGEST v3.0 — Phase 1
   Coquilles propres des Modules 02 à 10 (« Module en cours de préparation — Phase suivante »)
   ========================================================================== */

(function () {
  'use strict';

  function escapeHtml(str) {
    return String(str)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
  }

  function renderModuleShell(container, moduleInfo, state, handlers) {
    var stores = window.OPTIGEST_DATA.STORES;
    var activeStore =
      stores.find(function (s) {
        return s.id === state.storeId;
      }) || stores[0];

    var isAiModule = moduleInfo.id === 'ai-agent';

    container.innerHTML =
      '<section class="shell-card" aria-labelledby="module-shell-heading">' +
      '<div class="shell-card__icon" aria-hidden="true">' +
      moduleInfo.icon +
      '</div>' +
      '<span class="shell-card__module-code">' +
      escapeHtml(moduleInfo.code) +
      ' · ' +
      escapeHtml(moduleInfo.label) +
      '</span>' +
      '<h1 class="shell-card__heading" id="module-shell-heading">Module en cours de préparation — Phase suivante</h1>' +
      '<p class="shell-card__status">' +
      escapeHtml(moduleInfo.plannedPhase) +
      '</p>' +
      '<p class="shell-card__desc">' +
      escapeHtml(moduleInfo.description) +
      '</p>' +
      '<div class="shell-card__meta">' +
      '<div>' +
      '<span class="shell-card__meta-label">État Phase 1</span>' +
      '<span>Coquille UI validée uniquement — aucune logique métier finale, aucun appel base de données ni API externe.</span>' +
      '</div>' +
      '<div>' +
      '<span class="shell-card__meta-label">Isolation &amp; Sécurité</span>' +
      '<span>Magasin sélectionné : <strong>' +
      escapeHtml(activeStore.shortName) +
      '</strong>. Les droits et le cloisonnement <code style="font-family:var(--font-mono);">store_id</code> seront appliqués côté serveur.</span>' +
      '</div>' +
      '</div>' +
      '<div class="shell-card__actions">' +
      '<button type="button" class="btn btn--primary" id="shell-back-dashboard">Retour au Tableau de bord</button>' +
      (isAiModule
        ? '<button type="button" class="btn btn--accent" id="shell-open-ai-drawer">Ouvrir le panneau Agent IA</button>'
        : '') +
      '</div>' +
      '</section>';

    var backBtn = container.querySelector('#shell-back-dashboard');
    if (backBtn) {
      backBtn.addEventListener('click', function () {
        handlers.onNavigate('dashboard');
      });
    }

    var openAiBtn = container.querySelector('#shell-open-ai-drawer');
    if (openAiBtn) {
      openAiBtn.addEventListener('click', function () {
        handlers.onOpenAiDrawer();
      });
    }
  }

  window.OPTIGEST_PAGES = window.OPTIGEST_PAGES || {};
  window.OPTIGEST_PAGES.renderModuleShell = renderModuleShell;
})();
