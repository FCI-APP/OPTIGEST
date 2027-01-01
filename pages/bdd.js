/* ==========================================================================
   OPTIGEST v3.0 — Archives & BDD
   Base de données complète de toutes les fiches archivées depuis Prescriptions
   (toutes les 7 sections conservées intégralement, sans perte de données).
   Filtres par période (date début / date fin) et par Nom & Prénom du client.
   ========================================================================== */

(function () {
  'use strict';

  var localState = {
    dateStart: '',
    dateEnd: '',
    selectedClientKey: '',
    selectedDateYmd: '',
    selectedRecordId: '',
    archiveDay: '',
    archiveModule: 'ALL',
    lastSubscribedKey: '',
    ghConfigOpen: false,
    ghSyncBusy: false,
    ghFeedbackType: '',
    ghFeedbackText: '',
    confirmClearAllOpen: false,
    confirmClearGitHubOpen: false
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
    if (ymd.indexOf('/') !== -1) return ymd;
    return ymd.slice(8, 10) + '/' + ymd.slice(5, 7) + '/' + ymd.slice(0, 4);
  }

  function ensurePrescriptionsSeeded() {
    var fb = window.OPTIGEST_FIREBASE;
    var data = window.OPTIGEST_DATA;
    if (!fb || !fb.localDb) {
      return (data.PRESCRIPTIONS || []).slice();
    }
    return fb.localDb.seedIfEmpty(fb.COLLECTIONS.PRESCRIPTIONS, data.PRESCRIPTIONS || []);
  }

  function formatEye(p, side) {
    var parts = [
      'Sph ' + (p[side + '_sphere'] || '0.00'),
      'Cyl ' + (p[side + '_cylinder'] || '0.00'),
      'Axe ' + (p[side + '_axis'] || '—'),
      'Add ' + (p[side + '_addition'] || '—')
    ];
    if (p[side + '_prism']) {
      parts.push('Prisme ' + p[side + '_prism'] + (p[side + '_prism_base'] && p[side + '_prism_base'] !== 'Aucune' ? ' (' + p[side + '_prism_base'] + ')' : ''));
    }
    return parts.join(' · ');
  }

  function renderDetailBox(p, data) {
    if (!p) return '';
    var activitiesStr = Array.isArray(p.activities) && p.activities.length ? p.activities.join(', ') : '—';
    var treatmentsStr = Array.isArray(p.lens_treatments) && p.lens_treatments.length ? p.lens_treatments.join(', ') : '—';
    var dimsStr = [p.frame_calibre, p.frame_bridge, p.frame_temple].filter(Boolean).join(' / ') || '—';
    var sigHtml = p.signature_data
      ? '<img src="' + p.signature_data + '" alt="Signature client" style="max-width:240px;max-height:80px;border:1px solid #CBD5E1;border-radius:6px;background:#fff;">'
      : '<span>' + (p.signature_agreed ? 'Bon pour accord coché' : '—') + '</span>';

    return (
      '<article class="panel-card" id="bdd-full-detail" style="margin-top:18px;">' +
      '<div class="panel-card__header">' +
      '<div>' +
      '<h2 class="panel-card__title">Dossier intégral archivé : ' +
      escapeHtml(p.client_name || 'Client') +
      ' (' +
      escapeHtml(formatDateFr(p.visit_date || p.prescription_date)) +
      ')</h2>' +
      '<p class="panel-card__subtitle">Toutes les données saisies dans la feuille Prescriptions (7 sections).</p>' +
      '</div>' +
      '<button type="button" class="btn btn--secondary btn--sm" id="bdd-close-detail">Fermer le détail</button>' +
      '</div>' +
      '<div class="panel-card__body" style="display:grid;gap:14px;">' +
      '<div class="prs-eye-section"><div class="prs-eye-section__title">1. Informations générales du client</div>' +
      '<div class="prs-grid prs-grid--4">' +
      '<div><span class="shell-card__meta-label">Nom &amp; Prénom</span><strong>' + escapeHtml(p.client_name || '—') + '</strong></div>' +
      '<div><span class="shell-card__meta-label">Téléphone</span><strong>' + escapeHtml(p.phone || '—') + '</strong></div>' +
      '<div><span class="shell-card__meta-label">E-mail</span><strong>' + escapeHtml(p.email || '—') + '</strong></div>' +
      '<div><span class="shell-card__meta-label">Mutuelle / Assurance</span><strong>' + escapeHtml(p.insurance || 'Aucune') + '</strong></div>' +
      '<div><span class="shell-card__meta-label">Adresse</span><strong>' + escapeHtml(p.address || '—') + '</strong></div>' +
      '<div><span class="shell-card__meta-label">Date de la visite</span><strong>' + escapeHtml(formatDateFr(p.visit_date || p.prescription_date)) + '</strong></div>' +
      '</div></div>' +
      '<div class="prs-eye-section"><div class="prs-eye-section__title">2. Antécédents et profil visuel</div>' +
      '<div class="prs-grid prs-grid--3">' +
      '<div><span class="shell-card__meta-label">Ancien équipement</span><strong>' + escapeHtml(p.old_equipment || '—') + '</strong></div>' +
      '<div><span class="shell-card__meta-label">Ancienne correction</span><strong>' + escapeHtml(p.old_correction || '—') + '</strong></div>' +
      '<div><span class="shell-card__meta-label">Activités principales</span><strong>' + escapeHtml(activitiesStr) + '</strong></div>' +
      '</div></div>' +
      '<div class="prs-eye-section"><div class="prs-eye-section__title">3. Ordonnance médicale</div>' +
      '<div class="prs-grid prs-grid--3">' +
      '<div><span class="shell-card__meta-label">Prescripteur</span><strong>' + escapeHtml(p.prescriber_name || '—') + ' (' + escapeHtml(p.prescriber_type || '—') + ')</strong></div>' +
      '<div><span class="shell-card__meta-label">Date ordonnance</span><strong>' + escapeHtml(formatDateFr(p.prescription_date)) + '</strong></div>' +
      '<div><span class="shell-card__meta-label">Œil Droit (OD)</span><strong>' + escapeHtml(formatEye(p, 'od')) + '</strong></div>' +
      '<div><span class="shell-card__meta-label">Œil Gauche (OG)</span><strong>' + escapeHtml(formatEye(p, 'og')) + '</strong></div>' +
      '</div></div>' +
      '<div class="prs-eye-section"><div class="prs-eye-section__title">4. Mesures de l’opticien (Centrage et montage)</div>' +
      '<div class="prs-grid prs-grid--4">' +
      '<div><span class="shell-card__meta-label">EP Loin OD / OG</span><strong>' + escapeHtml((p.ep_far_od || '—') + ' / ' + (p.ep_far_og || '—') + ' mm') + '</strong></div>' +
      '<div><span class="shell-card__meta-label">EP Près OD / OG</span><strong>' + escapeHtml((p.ep_near_od || '—') + ' / ' + (p.ep_near_og || '—') + ' mm') + '</strong></div>' +
      '<div><span class="shell-card__meta-label">Hauteur H OD / OG</span><strong>' + escapeHtml((p.height_od || '—') + ' / ' + (p.height_og || '—') + ' mm') + '</strong></div>' +
      '<div><span class="shell-card__meta-label">DVO / Panto / Galbe</span><strong>' + escapeHtml((p.vertex_distance || '—') + ' mm · ' + (p.pantoscopic_angle || '—') + '° · ' + (p.frame_wrap_angle || '—') + '°') + '</strong></div>' +
      '</div></div>' +
      '<div class="prs-eye-section"><div class="prs-eye-section__title">5. Demande de verres</div>' +
      '<div class="prs-grid prs-grid--4">' +
      '<div><span class="shell-card__meta-label">Type de verre</span><strong>' + escapeHtml(p.lens_type || '—') + '</strong></div>' +
      '<div><span class="shell-card__meta-label">Matière et indice</span><strong>' + escapeHtml(p.lens_material || '—') + '</strong></div>' +
      '<div><span class="shell-card__meta-label">Verrier / Gamme</span><strong>' + escapeHtml([p.lens_brand, p.lens_range].filter(Boolean).join(' · ') || '—') + '</strong></div>' +
      '<div><span class="shell-card__meta-label">Traitements &amp; teintes</span><strong>' + escapeHtml(treatmentsStr) + '</strong></div>' +
      '</div></div>' +
      '<div class="prs-eye-section"><div class="prs-eye-section__title">6. Cadre / Monture</div>' +
      '<div class="prs-grid prs-grid--4">' +
      '<div><span class="shell-card__meta-label">Origine &amp; Catégorie</span><strong>' + escapeHtml([p.frame_origin, p.frame_category].filter(Boolean).join(' · ') || '—') + '</strong></div>' +
      '<div><span class="shell-card__meta-label">Marque &amp; Modèle</span><strong>' + escapeHtml([p.frame_brand, p.frame_model_ref, p.frame_color_code].filter(Boolean).join(' ') || '—') + '</strong></div>' +
      '<div><span class="shell-card__meta-label">Matière &amp; Montage</span><strong>' + escapeHtml([p.frame_material, p.frame_mount_type].filter(Boolean).join(' · ') || '—') + '</strong></div>' +
      '<div><span class="shell-card__meta-label">Dimensions (Cal/Pont/Br.)</span><strong>' + escapeHtml(dimsStr) + '</strong></div>' +
      '</div></div>' +
      '<div class="prs-eye-section"><div class="prs-eye-section__title">7. Suivi commercial, dates prévues &amp; workflow</div>' +
      '<div class="prs-grid prs-grid--4">' +
      '<div><span class="shell-card__meta-label">Prix Monture / OD / OG</span><strong>' + escapeHtml(data.formatMad(p.price_frame || 0) + ' / ' + data.formatMad(p.price_lens_od || 0) + ' / ' + data.formatMad(p.price_lens_og || 0)) + '</strong></div>' +
      '<div><span class="shell-card__meta-label">Total TTC</span><strong>' + escapeHtml(data.formatMad(p.total_ttc || 0)) + '</strong></div>' +
      '<div><span class="shell-card__meta-label">Mutuelle / Reste client</span><strong>' + escapeHtml(data.formatMad(p.insurance_coverage || 0) + ' / ' + data.formatMad(p.client_remaining || 0)) + '</strong></div>' +
      '<div><span class="shell-card__meta-label">Avance / Solde restant</span><strong>' + escapeHtml(data.formatMad(p.advance_paid || 0) + ' / ' + data.formatMad(p.balance_due || 0)) + '</strong></div>' +
      '<div><span class="shell-card__meta-label">Date prévue commande</span><strong>' + escapeHtml(formatDateFr(p.datePrevueCommande || p.order_date)) + '</strong></div>' +
      '<div><span class="shell-card__meta-label">Date prévue livraison</span><strong>' + escapeHtml(formatDateFr(p.datePrevueLivraison || p.estimated_delivery_date)) + '</strong></div>' +
      '<div><span class="shell-card__meta-label">Date prévue paiement</span><strong>' + escapeHtml(formatDateFr(p.datePrevuePaiement || p.datePrevueLivraison || p.estimated_delivery_date)) + '</strong></div>' +
      '<div><span class="shell-card__meta-label">Workflow (Cmd / Liv / Pay)</span><strong>' +
      escapeHtml(
        ((p.workflowStatus && p.workflowStatus.commande && p.workflowStatus.commande.status) || p.order_status || 'En attente') +
          ' · ' +
          ((p.workflowStatus && p.workflowStatus.livraison && p.workflowStatus.livraison.status) || 'Planifiée') +
          ' · ' +
          ((p.workflowStatus && p.workflowStatus.paiement && p.workflowStatus.paiement.status) || (Number(p.balance_due || 0) <= 0 ? 'Encaissé' : 'Échéance due'))
      ) +
      '</strong></div>' +
      '<div><span class="shell-card__meta-label">Décrémentation stock</span><strong>' +
      escapeHtml(
        (p.workflowStatus &&
          ((p.workflowStatus.commande && p.workflowStatus.commande.stockDecremented) ||
            (p.workflowStatus.livraison && p.workflowStatus.livraison.stockDecremented)))
          ? 'Effectuée'
          : 'En attente de confirmation'
      ) +
      '</strong></div>' +
      '<div><span class="shell-card__meta-label">Rappels journalisés</span><strong>' +
      escapeHtml(String(Array.isArray(p.remindersLog) ? p.remindersLog.length : 0) + ' envoi(s)') +
      '</strong></div>' +
      '<div><span class="shell-card__meta-label">Signature client</span>' + sigHtml + '</div>' +
      '</div></div>' +
      '</div>' +
      '</article>'
    );
  }

  function renderBddPage(container, state, handlers) {
    var data = window.OPTIGEST_DATA;
    var cf = window.OPTIGEST_CLIENT_FILTER;
    var storesList = state.stores && state.stores.length > 0 ? state.stores : data.STORES;
    var activeStore =
      storesList.find(function (s) {
        return s.id === state.storeId;
      }) || storesList[0];

    var allRecords = ensurePrescriptionsSeeded();
    var storeRecords = allRecords.filter(function (p) {
      return state.storeId === 'ALL' || p.store_id === state.storeId;
    });

    var combinedQuery = (state.searchQuery || '').trim().toLowerCase();
    var filtered = storeRecords.filter(function (p) {
      var ymd = (p.visit_date || p.prescription_date || '').slice(0, 10);
      if (localState.dateStart && ymd && ymd < localState.dateStart) return false;
      if (localState.dateEnd && ymd && ymd > localState.dateEnd) return false;
      if (cf && !cf.matchesRecord(p, localState.selectedClientKey, localState.selectedDateYmd)) return false;
      if (combinedQuery) {
        var hay = [p.client_name, p.phone, p.prescriber_name, p.frame_brand, p.lens_brand, p.order_status].join(' ').toLowerCase();
        if (hay.indexOf(combinedQuery) === -1) return false;
      }
      return true;
    });

    var totalTtcSum = filtered.reduce(function (s, p) { return s + Number(p.total_ttc || 0); }, 0);
    var totalBalanceSum = filtered.reduce(function (s, p) { return s + Number(p.balance_due || 0); }, 0);

    var selectedRecord = localState.selectedRecordId
      ? filtered.find(function (p) { return p.id === localState.selectedRecordId; }) || null
      : null;

    var rowsHtml = '';
    if (filtered.length === 0) {
      rowsHtml =
        '<tr><td colspan="10" class="table-empty">Aucune fiche archivée ne correspond aux filtres sélectionnés.</td></tr>';
    } else {
      rowsHtml = filtered
        .map(function (p) {
          var ymd = p.visit_date || p.prescription_date;
          var verresSummary = [p.lens_type, p.lens_material, p.lens_brand, p.lens_range].filter(Boolean).join(' · ') || '—';
          var montureSummary = [p.frame_brand, p.frame_model_ref, p.frame_material].filter(Boolean).join(' · ') || '—';
          return (
            '<tr>' +
            '<td class="tabular-nums">' + escapeHtml(formatDateFr(ymd)) + '</td>' +
            '<td><span class="data-table__client">' + escapeHtml(p.client_name || '—') + '</span></td>' +
            '<td>' + escapeHtml(p.phone || '—') + '<span class="data-table__equip">' + escapeHtml(p.insurance || 'Aucune') + '</span></td>' +
            '<td class="tabular-nums">' + escapeHtml(formatEye(p, 'od')) + '</td>' +
            '<td class="tabular-nums">' + escapeHtml(formatEye(p, 'og')) + '</td>' +
            '<td>' + escapeHtml(verresSummary) + '</td>' +
            '<td>' + escapeHtml(montureSummary) + '</td>' +
            '<td class="data-table__amount tabular-nums">' + escapeHtml(data.formatMad(p.total_ttc || 0)) + '</td>' +
            '<td class="tabular-nums">' + escapeHtml(data.formatMad(p.balance_due || 0)) + '</td>' +
            '<td><button type="button" class="btn btn--primary btn--sm" data-bdd-view="' + escapeHtml(p.id) + '">Voir tout</button></td>' +
            '</tr>'
          );
        })
        .join('');
    }

    var arch = window.OPTIGEST_ARCHIVE;
    var concreteStoreId = state.storeId && state.storeId !== 'ALL' ? state.storeId : 'MAG-A';
    if (!localState.archiveDay) {
      localState.archiveDay = arch ? arch.formatTodayYmd() : new Date().toISOString().slice(0, 10);
    }
    var dayParts = arch ? arch.parseYmdParts(localState.archiveDay) : {
      yyyy: localState.archiveDay.slice(0, 4),
      mm: localState.archiveDay.slice(5, 7),
      dd: localState.archiveDay.slice(8, 10),
      ymd: localState.archiveDay
    };

    if (arch && typeof arch.subscribeDayArchives === 'function') {
      var subKey = concreteStoreId + '/' + dayParts.ymd;
      if (localState.lastSubscribedKey !== subKey) {
        localState.lastSubscribedKey = subKey;
        arch.subscribeDayArchives(concreteStoreId, dayParts.ymd, function () {
          if (state.activeModuleId === 'bdd') {
            renderBddPage(container, state, handlers);
          }
        });
      }
    }

    var dayArchivesAll = arch ? arch.getDayArchiveEntries(concreteStoreId, dayParts.ymd, 'ALL') : [];
    var dayArchivesFiltered = arch
      ? arch.getDayArchiveEntries(concreteStoreId, dayParts.ymd, localState.archiveModule)
      : [];

    var moduleCounts = { prescriptions: 0, orders: 0, inventory: 0, deliveries: 0, payments: 0 };
    dayArchivesAll.forEach(function (entry) {
      if (moduleCounts[entry.module] != null) {
        moduleCounts[entry.module] += 1;
      }
    });

    var ghCfg = arch && arch.loadGitHubConfig ? arch.loadGitHubConfig() : {
      repo: 'FCI-APP/OPTIGEST-Archives',
      branch: 'main',
      folder: 'archives',
      autoPush: true,
      token: '',
      rememberLocal: false
    };
    var ghLog = arch && arch.readGitHubSyncLog ? arch.readGitHubSyncLog() : {};
    var ghRuntime = arch && arch.getGitHubRuntimeState ? arch.getGitHubRuntimeState() : {};
    var hasGhToken = Boolean(ghCfg.token);
    var ghFolderPrefix = ghCfg.folder ? ghCfg.folder + '/' : '';
    var ghRepoTreeUrl =
      'https://github.com/' +
      ghCfg.repo +
      '/tree/' +
      encodeURIComponent(ghCfg.branch || 'main') +
      '/' +
      (ghCfg.folder || 'archives');

    var moduleExportButtonsHtml = (arch ? arch.ARCHIVE_MODULES : ['prescriptions', 'orders', 'inventory', 'deliveries', 'payments'])
      .map(function (mod) {
        var cnt = moduleCounts[mod] || 0;
        var ghFilePath = arch
          ? arch.buildGitHubFilePath(concreteStoreId, dayParts, mod, ghCfg.folder)
          : ghFolderPrefix + concreteStoreId + '/' + dayParts.yyyy + '/' + dayParts.mm + '/' + dayParts.dd + '/' + mod + '.json';
        var isSyncedGh = Boolean(ghLog[ghFilePath] && ghLog[ghFilePath].status === 'synced');
        return (
          '<button type="button" class="btn btn--secondary btn--sm" data-archive-export-mod="' +
          escapeHtml(mod) +
          '" title="Exporter ' +
          escapeHtml(ghFilePath) +
          '">' +
          escapeHtml(mod + '.json') +
          ' (' +
          cnt +
          ')' +
          (isSyncedGh ? ' ✓' : '') +
          '</button>'
        );
      })
      .join('');

    var archiveRowsHtml =
      dayArchivesFiltered.length === 0
        ? '<tr><td colspan="6" class="table-empty">Aucune archive JSON enregistrée pour ' +
          escapeHtml(concreteStoreId + '/' + dayParts.yyyy + '/' + dayParts.mm + '/' + dayParts.dd) +
          '. Enregistrez ou modifiez une fiche dans Prescriptions, Commandes, Stock, Livraisons ou Paiements.</td></tr>'
        : dayArchivesFiltered
            .slice(0, 40)
            .map(function (entry) {
              var d = entry.data || {};
              var summary =
                d.client_name ||
                d.client ||
                d.name ||
                d.order_ref ||
                d.invoice_ref ||
                d.sku ||
                entry.record_id;
              var entryGhPath = arch
                ? arch.buildGitHubFilePath(concreteStoreId, entry.operation_date || dayParts.ymd, entry.module, ghCfg.folder)
                : ghFolderPrefix + concreteStoreId + '/' + dayParts.yyyy + '/' + dayParts.mm + '/' + dayParts.dd + '/' + entry.module + '.json';
              var logEntry = ghLog[entryGhPath];
              var ghCellHtml = logEntry && logEntry.status === 'synced'
                ? '<a href="' +
                  escapeHtml(logEntry.html_url || ghRepoTreeUrl) +
                  '" target="_blank" rel="noopener noreferrer" class="status-badge status-badge--livree" style="text-decoration:none;">GitHub ✓</a>'
                : hasGhToken && ghCfg.autoPush
                ? '<span class="status-badge status-badge--atelier">En attente auto</span>'
                : '<span class="status-badge status-badge--acompte">Local / Firestore</span>';
              return (
                '<tr>' +
                '<td class="tabular-nums">' + escapeHtml(entry.operation_date || dayParts.ymd) + '</td>' +
                '<td><span class="status-badge status-badge--prete">' + escapeHtml(entry.module) + '</span></td>' +
                '<td><code style="font-size:11.5px;word-break:break-all;">' + escapeHtml(entry.archive_path || '') + '</code></td>' +
                '<td><strong>' + escapeHtml(summary) + '</strong></td>' +
                '<td>' + ghCellHtml + '</td>' +
                '<td class="tabular-nums">' + escapeHtml((entry.archived_at || '').slice(11, 19) || '—') + '</td>' +
                '</tr>'
              );
            })
            .join('');

    var ghStatusBadgeHtml = hasGhToken && ghCfg.autoPush
      ? '<span class="status-badge status-badge--livree">Auto-GitHub actif</span>'
      : hasGhToken
      ? '<span class="status-badge status-badge--prete">GitHub prêt (manuel)</span>'
      : '<span class="status-badge status-badge--atelier">Jeton GitHub requis (local)</span>';

    var ghFeedbackHtml = localState.ghFeedbackText
      ? '<div class="prs-feedback prs-feedback--' +
        (localState.ghFeedbackType === 'error' ? 'error' : 'success') +
        '" style="margin:10px 16px 0;">' +
        '<span>' + escapeHtml(localState.ghFeedbackText) + '</span>' +
        '<button type="button" class="prs-feedback__close" id="bdd-gh-feedback-close" aria-label="Fermer">&times;</button>' +
        '</div>'
      : '';

    var ghConfigPanelHtml = localState.ghConfigOpen
      ? '<form id="bdd-gh-config-form" style="padding:14px 16px;background:#F0F9FF;border-bottom:1px solid var(--color-border);display:grid;gap:10px;">' +
        '<div style="font-size:12.5px;color:var(--color-text-muted);">' +
        '<strong>Sécurité :</strong> votre jeton GitHub (PAT Fine-Grained avec droit <code>Contents: Read &amp; Write</code> sur <code>' +
        escapeHtml(ghCfg.repo) +
        '</code>) reste stocké <strong>uniquement dans ce navigateur</strong> et n’est jamais inclus dans le code source ni dans Firestore.' +
        '</div>' +
        '<div class="prs-grid prs-grid--3">' +
        '<div class="prs-field"><label for="bdd-gh-repo">Dépôt GitHub d’archives</label><input type="text" id="bdd-gh-repo" value="' + escapeHtml(ghCfg.repo) + '" placeholder="FCI-APP/OPTIGEST-Archives" required></div>' +
        '<div class="prs-field"><label for="bdd-gh-folder">Dossier cible GitHub</label><input type="text" id="bdd-gh-folder" value="' + escapeHtml(ghCfg.folder) + '" placeholder="archives"></div>' +
        '<div class="prs-field"><label for="bdd-gh-branch">Branche</label><input type="text" id="bdd-gh-branch" value="' + escapeHtml(ghCfg.branch) + '" placeholder="main" required></div>' +
        '</div>' +
        '<div class="prs-grid prs-grid--2">' +
        '<div class="prs-field"><label for="bdd-gh-token">Jeton GitHub (PAT Fine-Grained, stockage local uniquement)</label><input type="password" id="bdd-gh-token" value="' + escapeHtml(ghCfg.token) + '" placeholder="github_pat_..." autocomplete="off"></div>' +
        '<div style="display:flex;flex-direction:column;justify-content:flex-end;gap:6px;">' +
        '<label style="display:inline-flex;align-items:center;gap:8px;font-size:12.5px;font-weight:600;cursor:pointer;"><input type="checkbox" id="bdd-gh-autopush"' + (ghCfg.autoPush ? ' checked' : '') + '> Envoyer automatiquement dans GitHub à chaque archivage</label>' +
        '<label style="display:inline-flex;align-items:center;gap:8px;font-size:12.5px;cursor:pointer;"><input type="checkbox" id="bdd-gh-remember"' + (ghCfg.rememberLocal ? ' checked' : '') + '> Mémoriser le jeton sur cet appareil (localStorage)</label>' +
        '</div>' +
        '</div>' +
        '<div style="display:flex;gap:8px;flex-wrap:wrap;">' +
        '<button type="submit" class="btn btn--primary btn--sm" id="bdd-gh-save-test-btn">Enregistrer &amp; Tester la connexion</button>' +
        '<button type="button" class="btn btn--secondary btn--sm" id="bdd-gh-clear-token-btn">Effacer le jeton</button>' +
        '<button type="button" class="btn btn--secondary btn--sm" id="bdd-gh-close-cfg-btn">Fermer</button>' +
        '</div>' +
        '</form>'
      : '';

    container.innerHTML =
      '<section aria-labelledby="bdd-heading">' +
      '<div class="page-header">' +
      '<div class="page-header__title-group">' +
      '<div class="page-title-row">' +
      '<h1 class="page-title" id="bdd-heading">Archives &amp; BDD</h1>' +
      '</div>' +
      '<p class="page-subtitle">Archives 100 % texte hiérarchiques (<code>storeId/YYYY/MM/DD</code>), stockage auto GitHub &amp; base complète — <strong>' +
      escapeHtml(activeStore.name) +
      '</strong>.</p>' +
      '</div>' +
      '<div class="page-header__actions">' +
      '<button type="button" class="btn btn--primary" id="bdd-sync-day-gh-top-btn"' + (localState.ghSyncBusy ? ' disabled' : '') + '>' +
      (localState.ghSyncBusy ? 'Envoi GitHub...' : 'Synchroniser vers GitHub') +
      '</button>' +
      '<button type="button" class="btn btn--secondary" id="bdd-export-day-top-btn">Exporter l’archive du jour (JSON)</button>' +
      '<button type="button" class="btn btn--secondary" id="bdd-clear-all-btn" title="Vider toutes les données archivées et repartir à zéro">Vider BDD (Repartir à zéro)</button>' +
      '</div>' +
      '</div>' +
      '<div class="kpi-grid kpi-grid--four" aria-label="Indicateurs Archives BDD">' +
      '<article class="kpi-card kpi-card--primary">' +
      '<div class="kpi-card__top"><span class="kpi-card__label">Total fiches BDD</span></div>' +
      '<div class="kpi-card__value tabular-nums">' + storeRecords.length + '</div>' +
      '<div class="kpi-card__meta"><span>Toutes données conservées</span><span class="kpi-card__status kpi-card__status--primary">Archives</span></div>' +
      '</article>' +
      '<article class="kpi-card kpi-card--success">' +
      '<div class="kpi-card__top"><span class="kpi-card__label">Archives JSON du jour</span></div>' +
      '<div class="kpi-card__value tabular-nums">' + dayArchivesAll.length + '</div>' +
      '<div class="kpi-card__meta"><span>' + escapeHtml(concreteStoreId + '/' + dayParts.yyyy + '/' + dayParts.mm + '/' + dayParts.dd) + '</span><span class="kpi-card__status kpi-card__status--success">100 % Texte</span></div>' +
      '</article>' +
      '<article class="kpi-card kpi-card--primary">' +
      '<div class="kpi-card__top"><span class="kpi-card__label">Volume Total TTC</span></div>' +
      '<div class="kpi-card__value tabular-nums">' + escapeHtml(data.formatMad(totalTtcSum)) + '</div>' +
      '<div class="kpi-card__meta"><span>Fiches filtrées (' + filtered.length + ')</span><span class="kpi-card__status kpi-card__status--primary">MAD</span></div>' +
      '</article>' +
      '<article class="kpi-card kpi-card--warning">' +
      '<div class="kpi-card__top"><span class="kpi-card__label">Soldes restants dus</span></div>' +
      '<div class="kpi-card__value tabular-nums">' + escapeHtml(data.formatMad(totalBalanceSum)) + '</div>' +
      '<div class="kpi-card__meta"><span>À encaisser</span><span class="kpi-card__status kpi-card__status--warning">Suivi</span></div>' +
      '</article>' +
      '</div>' +
      '<section class="panel-card" aria-labelledby="bdd-json-archive-title" style="margin-bottom:18px;">' +
      '<div class="panel-card__header">' +
      '<div>' +
      '<h2 class="panel-card__title" id="bdd-json-archive-title">Archives 100 % Texte — Hiérarchie storeId / Année / Mois / Jour</h2>' +
      '<p class="panel-card__subtitle">Chemin Firestore : <code>archives/' +
      escapeHtml(concreteStoreId + '/' + dayParts.yyyy + '/' + dayParts.mm + '/' + dayParts.dd) +
      '/{module}_{recordId}</code> · Dossier GitHub (<code>' +
      escapeHtml(ghCfg.repo) +
      '</code>) : <code>' +
      escapeHtml(ghFolderPrefix + concreteStoreId + '/' + dayParts.yyyy + '/' + dayParts.mm + '/' + dayParts.dd) +
      '/{module}.json</code> (zéro PDF, zéro image).</p>' +
      '</div>' +
      '<div class="clients-toolbar">' +
      '<input type="date" id="bdd-archive-day" class="clients-toolbar__search" aria-label="Jour de l’archive JSON" value="' + escapeHtml(dayParts.ymd) + '">' +
      '<select id="bdd-archive-module" class="clients-toolbar__search" aria-label="Filtrer par module">' +
      '<option value="ALL"' + (localState.archiveModule === 'ALL' ? ' selected' : '') + '>Tous les modules (5)</option>' +
      '<option value="prescriptions"' + (localState.archiveModule === 'prescriptions' ? ' selected' : '') + '>prescriptions</option>' +
      '<option value="orders"' + (localState.archiveModule === 'orders' ? ' selected' : '') + '>orders</option>' +
      '<option value="inventory"' + (localState.archiveModule === 'inventory' ? ' selected' : '') + '>inventory</option>' +
      '<option value="deliveries"' + (localState.archiveModule === 'deliveries' ? ' selected' : '') + '>deliveries</option>' +
      '<option value="payments"' + (localState.archiveModule === 'payments' ? ' selected' : '') + '>payments</option>' +
      '</select>' +
      '<button type="button" class="btn btn--primary btn--sm" id="bdd-export-day-btn">Exporter l’archive du jour</button>' +
      '</div>' +
      '</div>' +
      '<div style="padding:10px 16px;border-bottom:1px solid var(--color-border);display:flex;align-items:center;justify-content:space-between;gap:10px;flex-wrap:wrap;background:#EFF6FF;">' +
      '<div style="display:flex;align-items:center;gap:8px;flex-wrap:wrap;">' +
      '<strong style="font-size:12.5px;">Stockage automatique GitHub :</strong>' +
      ghStatusBadgeHtml +
      '<a href="' + escapeHtml(ghRepoTreeUrl) + '" target="_blank" rel="noopener noreferrer" style="font-size:12px;font-weight:600;color:#0369A1;">' +
      escapeHtml(ghCfg.repo + '/' + (ghCfg.folder || 'archives')) +
      ' ↗</a>' +
      (ghRuntime.lastMessage ? '<span style="font-size:11.5px;color:var(--color-text-muted);">· ' + escapeHtml(ghRuntime.lastMessage) + '</span>' : '') +
      '</div>' +
      '<div style="display:flex;align-items:center;gap:8px;flex-wrap:wrap;">' +
      '<button type="button" class="btn btn--secondary btn--sm" id="bdd-gh-toggle-cfg-btn">' + (localState.ghConfigOpen ? 'Masquer config GitHub' : 'Configurer GitHub') + '</button>' +
      '<button type="button" class="btn btn--primary btn--sm" id="bdd-sync-day-gh-btn"' + (localState.ghSyncBusy ? ' disabled' : '') + '>Envoyer ce jour sur GitHub</button>' +
      '<button type="button" class="btn btn--secondary btn--sm" id="bdd-sync-all-gh-btn"' + (localState.ghSyncBusy ? ' disabled' : '') + '>Tout synchroniser vers GitHub</button>' +
      '<button type="button" class="btn btn--secondary btn--sm" id="bdd-clear-github-btn"' + (localState.ghSyncBusy ? ' disabled' : '') + ' title="Supprimer les fichiers JSON d’archives de ce magasin sur GitHub">Vider les archives GitHub</button>' +
      '</div>' +
      '</div>' +
      ghConfigPanelHtml +
      ghFeedbackHtml +
      '<div style="padding:10px 16px;border-bottom:1px solid var(--color-border);display:flex;align-items:center;gap:8px;flex-wrap:wrap;background:#F8FAFC;">' +
      '<span style="font-size:12px;font-weight:700;color:var(--color-text-muted);">Export direct par fichier (<code>' + escapeHtml(ghCfg.repo) + '</code>) :</span>' +
      moduleExportButtonsHtml +
      '</div>' +
      '<div class="table-wrap">' +
      '<table class="data-table">' +
      '<thead>' +
      '<tr>' +
      '<th>Date</th>' +
      '<th>Module</th>' +
      '<th>Chemin Firestore (100 % texte)</th>' +
      '<th>Libellé / Client</th>' +
      '<th>Statut GitHub</th>' +
      '<th>Archivé à</th>' +
      '</tr>' +
      '</thead>' +
      '<tbody>' +
      archiveRowsHtml +
      '</tbody>' +
      '</table>' +
      '</div>' +
      '</section>' +
      '<section class="panel-card" aria-labelledby="bdd-table-title">' +
      '<div class="panel-card__header">' +
      '<div>' +
      '<h2 class="panel-card__title" id="bdd-table-title">Base de données complète (' + filtered.length + ')</h2>' +
      '<p class="panel-card__subtitle">Filtrez par période (date début / fin) et par Nom &amp; Prénom du client.</p>' +
      '</div>' +
      '<div class="clients-toolbar">' +
      '<input type="date" id="bdd-date-start" class="clients-toolbar__search" aria-label="Date de début" title="Date de début" value="' + escapeHtml(localState.dateStart) + '">' +
      '<input type="date" id="bdd-date-end" class="clients-toolbar__search" aria-label="Date de fin" title="Date de fin" value="' + escapeHtml(localState.dateEnd) + '">' +
      (cf ? cf.renderFilterControlsHtml('bdd', state.storeId, localState.selectedClientKey, localState.selectedDateYmd) : '') +
      '<button type="button" class="btn btn--secondary btn--sm" id="bdd-reset-filters">Réinitialiser</button>' +
      '</div>' +
      '</div>' +
      '<div class="table-wrap">' +
      '<table class="data-table">' +
      '<thead>' +
      '<tr>' +
      '<th>Date de passage</th>' +
      '<th>Nom &amp; Prénom</th>' +
      '<th>Tél &amp; Mutuelle</th>' +
      '<th>Œil Droit (OD)</th>' +
      '<th>Œil Gauche (OG)</th>' +
      '<th>Verres</th>' +
      '<th>Monture</th>' +
      '<th>Total TTC</th>' +
      '<th>Solde dû</th>' +
      '<th>Détail</th>' +
      '</tr>' +
      '</thead>' +
      '<tbody>' +
      rowsHtml +
      '</tbody>' +
      '</table>' +
      '</div>' +
      '</section>' +
      renderDetailBox(selectedRecord, data) +
      (localState.confirmClearAllOpen
        ? '<div class="modal-backdrop" id="bdd-clear-all-backdrop">' +
          '<div class="modal-card" role="dialog" aria-modal="true" aria-labelledby="bdd-clear-modal-title">' +
          '<div class="modal-card__header">' +
          '<h2 class="modal-card__title" id="bdd-clear-modal-title">Vider toutes les données archivées ?</h2>' +
          '<button type="button" class="btn btn--secondary btn--sm" id="bdd-clear-cancel-x" aria-label="Fermer">&times;</button>' +
          '</div>' +
          '<div class="modal-card__body" style="display:grid;gap:12px;">' +
          '<p style="margin:0;font-size:13.5px;line-height:1.5;">' +
          'Vous allez vider <strong>toutes les feuilles en parallèle</strong> (Prescriptions, Clients, Commandes, Produits et stock, Livraisons, Paiements, Comptabilité, Rappels WhatsApp &amp; SMS, Agent Opticien IA et Archives &amp; BDD) ainsi que <strong>le compteur de badges de toutes les feuilles</strong> pour <strong>' +
          escapeHtml(activeStore.name) +
          '</strong> afin de repartir à zéro (PC et téléphone synchronisés).' +
          '</p>' +
          '<p style="margin:0;font-size:12.5px;color:var(--color-text-muted);">' +
          'C’est le seul bouton qui vide toutes les feuilles et tous leurs compteurs en une seule action. Vos réglages locaux (jeton GitHub Archives, clé API Gemini et numéros expéditeurs) restent conservés.' +
          '</p>' +
          '<div style="display:flex;gap:10px;justify-content:flex-end;flex-wrap:wrap;margin-top:6px;">' +
          '<button type="button" class="btn btn--secondary" id="bdd-clear-cancel">Annuler</button>' +
          '<button type="button" class="btn btn--primary" id="bdd-clear-confirm">Oui, tout vider et repartir à zéro</button>' +
          '</div>' +
          '</div>' +
          '</div>' +
          '</div>'
        : '') +
      (localState.confirmClearGitHubOpen
        ? '<div class="modal-backdrop" id="bdd-clear-gh-backdrop">' +
          '<div class="modal-card" role="dialog" aria-modal="true" aria-labelledby="bdd-clear-gh-title">' +
          '<div class="modal-card__header">' +
          '<h2 class="modal-card__title" id="bdd-clear-gh-title">Vider les archives sur GitHub ?</h2>' +
          '<button type="button" class="btn btn--secondary btn--sm" id="bdd-clear-gh-cancel-x" aria-label="Fermer">&times;</button>' +
          '</div>' +
          '<div class="modal-card__body" style="display:grid;gap:12px;">' +
          '<p style="margin:0;font-size:13.5px;line-height:1.5;">' +
          'Vous allez supprimer tous les fichiers d’archives <code>.json</code> présents dans le dossier GitHub <code>' +
          escapeHtml(ghCfg.repo + '/' + ghFolderPrefix + (state.storeId === 'ALL' ? '' : concreteStoreId + '/')) +
          '</code> (branche <code>' +
          escapeHtml(ghCfg.branch || 'main') +
          '</code>).' +
          '</p>' +
          '<p style="margin:0;font-size:12.5px;color:var(--color-text-muted);">' +
          'Le fichier <code>README.md</code>, les autres magasins et votre jeton GitHub local restent intacts.' +
          '</p>' +
          '<div style="display:flex;gap:10px;justify-content:flex-end;flex-wrap:wrap;margin-top:6px;">' +
          '<button type="button" class="btn btn--secondary" id="bdd-clear-gh-cancel">Annuler</button>' +
          '<button type="button" class="btn btn--primary" id="bdd-clear-gh-confirm">Oui, vider les archives GitHub</button>' +
          '</div>' +
          '</div>' +
          '</div>' +
          '</div>'
        : '') +
      '</section>';

    var archiveDayInput = container.querySelector('#bdd-archive-day');
    if (archiveDayInput) {
      archiveDayInput.addEventListener('change', function (e) {
        localState.archiveDay = e.target.value || (arch ? arch.formatTodayYmd() : '');
        renderBddPage(container, state, handlers);
      });
    }

    var archiveModSelect = container.querySelector('#bdd-archive-module');
    if (archiveModSelect) {
      archiveModSelect.addEventListener('change', function (e) {
        localState.archiveModule = e.target.value || 'ALL';
        renderBddPage(container, state, handlers);
      });
    }

    var ghToggleBtn = container.querySelector('#bdd-gh-toggle-cfg-btn');
    if (ghToggleBtn) {
      ghToggleBtn.addEventListener('click', function () {
        localState.ghConfigOpen = !localState.ghConfigOpen;
        renderBddPage(container, state, handlers);
      });
    }

    var ghCloseCfgBtn = container.querySelector('#bdd-gh-close-cfg-btn');
    if (ghCloseCfgBtn) {
      ghCloseCfgBtn.addEventListener('click', function () {
        localState.ghConfigOpen = false;
        renderBddPage(container, state, handlers);
      });
    }

    var ghFeedbackClose = container.querySelector('#bdd-gh-feedback-close');
    if (ghFeedbackClose) {
      ghFeedbackClose.addEventListener('click', function () {
        localState.ghFeedbackText = '';
        renderBddPage(container, state, handlers);
      });
    }

    var ghConfigForm = container.querySelector('#bdd-gh-config-form');
    if (ghConfigForm && arch) {
      ghConfigForm.addEventListener('submit', function (e) {
        e.preventDefault();
        var repoVal = (container.querySelector('#bdd-gh-repo').value || '').trim();
        var folderVal = (container.querySelector('#bdd-gh-folder').value || '').trim();
        var branchVal = (container.querySelector('#bdd-gh-branch').value || '').trim();
        var tokenVal = (container.querySelector('#bdd-gh-token').value || '').trim();
        var autoPushVal = Boolean(container.querySelector('#bdd-gh-autopush').checked);
        var rememberVal = Boolean(container.querySelector('#bdd-gh-remember').checked);

        arch.saveGitHubConfig({
          repo: repoVal,
          folder: folderVal,
          branch: branchVal,
          token: tokenVal,
          autoPush: autoPushVal,
          rememberLocal: rememberVal
        });

        localState.ghSyncBusy = true;
        localState.ghFeedbackType = 'success';
        localState.ghFeedbackText = 'Vérification de la connexion au dépôt GitHub...';
        renderBddPage(container, state, handlers);

        arch.testGitHubConnection().then(function (res) {
          localState.ghSyncBusy = false;
          if (res && res.ok) {
            localState.ghFeedbackType = 'success';
            localState.ghFeedbackText =
              'Connexion GitHub réussie : ' +
              res.fullName +
              (res.isPrivate ? ' (privé)' : '') +
              '. L’archivage automatique vers ' +
              (folderVal || 'archives') +
              '/ est actif.';
            localState.ghConfigOpen = false;
            if (handlers && handlers.onNotify) {
              handlers.onNotify('Connexion GitHub Archives activée (' + res.fullName + ').');
            }
          } else {
            localState.ghFeedbackType = 'error';
            localState.ghFeedbackText = (res && res.error) || 'Impossible de joindre le dépôt GitHub.';
          }
          renderBddPage(container, state, handlers);
        });
      });
    }

    var ghClearTokenBtn = container.querySelector('#bdd-gh-clear-token-btn');
    if (ghClearTokenBtn && arch) {
      ghClearTokenBtn.addEventListener('click', function () {
        arch.saveGitHubConfig({ token: '', rememberLocal: false });
        localState.ghFeedbackType = 'success';
        localState.ghFeedbackText = 'Jeton GitHub effacé du navigateur.';
        renderBddPage(container, state, handlers);
      });
    }

    function triggerSyncDayToGitHub() {
      if (!arch || typeof arch.syncDayToGitHub !== 'function') return;
      if (!hasGhToken) {
        localState.ghConfigOpen = true;
        localState.ghFeedbackType = 'error';
        localState.ghFeedbackText = 'Saisissez votre jeton GitHub (PAT) ci-dessus pour activer l’envoi automatique vers le dossier archives/.';
        renderBddPage(container, state, handlers);
        return;
      }
      localState.ghSyncBusy = true;
      localState.ghFeedbackType = 'success';
      localState.ghFeedbackText = 'Envoi des archives JSON du ' + dayParts.ymd + ' vers GitHub...';
      renderBddPage(container, state, handlers);

      arch.syncDayToGitHub(concreteStoreId, dayParts.ymd).then(function (res) {
        localState.ghSyncBusy = false;
        if (res && res.ok) {
          localState.ghFeedbackType = 'success';
          localState.ghFeedbackText =
            res.pushed > 0
              ? res.pushed + ' fichier(s) JSON stocké(s) dans ' + ghCfg.repo + '/' + ghFolderPrefix + concreteStoreId + '/' + dayParts.yyyy + '/' + dayParts.mm + '/' + dayParts.dd + '/.'
              : res.message || 'Aucune fiche à envoyer pour cette date.';
          if (handlers && handlers.onNotify) {
            handlers.onNotify(localState.ghFeedbackText);
          }
        } else {
          localState.ghFeedbackType = 'error';
          localState.ghFeedbackText =
            (res && (res.error || (res.errors && res.errors.join(' · ')))) || 'Erreur lors de l’envoi vers GitHub.';
        }
        renderBddPage(container, state, handlers);
      });
    }

    function triggerSyncAllBddToGitHub() {
      if (!arch || typeof arch.syncAllBddArchivesToGitHub !== 'function') return;
      if (!hasGhToken) {
        localState.ghConfigOpen = true;
        localState.ghFeedbackType = 'error';
        localState.ghFeedbackText = 'Saisissez votre jeton GitHub (PAT) ci-dessus pour synchroniser toutes les archives BDD vers GitHub.';
        renderBddPage(container, state, handlers);
        return;
      }
      localState.ghSyncBusy = true;
      localState.ghFeedbackType = 'success';
      localState.ghFeedbackText = 'Synchronisation complète de toutes les archives BDD (' + concreteStoreId + ') vers GitHub...';
      renderBddPage(container, state, handlers);

      arch.syncAllBddArchivesToGitHub(concreteStoreId).then(function (res) {
        localState.ghSyncBusy = false;
        if (res && res.ok) {
          localState.ghFeedbackType = 'success';
          localState.ghFeedbackText =
            res.pushed + '/' + res.total + ' fichier(s) JSON BDD stocké(s) automatiquement dans ' + ghCfg.repo + '/' + (ghCfg.folder || 'archives') + '/.';
          if (handlers && handlers.onNotify) {
            handlers.onNotify(localState.ghFeedbackText);
          }
        } else {
          localState.ghFeedbackType = 'error';
          localState.ghFeedbackText =
            (res && (res.error || (res.errors && res.errors.join(' · ')))) || 'Erreur lors de la synchronisation complète.';
        }
        renderBddPage(container, state, handlers);
      });
    }

    var syncDayTopBtn = container.querySelector('#bdd-sync-day-gh-top-btn');
    var syncDayBtn = container.querySelector('#bdd-sync-day-gh-btn');
    var syncAllBtn = container.querySelector('#bdd-sync-all-gh-btn');
    if (syncDayTopBtn) syncDayTopBtn.addEventListener('click', triggerSyncDayToGitHub);
    if (syncDayBtn) syncDayBtn.addEventListener('click', triggerSyncDayToGitHub);
    if (syncAllBtn) syncAllBtn.addEventListener('click', triggerSyncAllBddToGitHub);

    function triggerDayExport() {
      if (!arch || typeof arch.exportDailyArchiveBundle !== 'function') {
        return;
      }
      var res = arch.exportDailyArchiveBundle(concreteStoreId, dayParts.ymd);
      if (handlers && handlers.onNotify) {
        handlers.onNotify(
          'Archive JSON du jour exportée (' + res.totalRecords + ' fiche(s) · ' + res.hierarchy + ').'
        );
      }
    }

    var exportDayTopBtn = container.querySelector('#bdd-export-day-top-btn');
    var exportDayBtn = container.querySelector('#bdd-export-day-btn');
    if (exportDayTopBtn) exportDayTopBtn.addEventListener('click', triggerDayExport);
    if (exportDayBtn) exportDayBtn.addEventListener('click', triggerDayExport);

    container.querySelectorAll('[data-archive-export-mod]').forEach(function (btn) {
      btn.addEventListener('click', function () {
        var mod = btn.getAttribute('data-archive-export-mod');
        if (!arch || !mod) return;
        var res = arch.exportSingleModuleArchive(concreteStoreId, dayParts.ymd, mod);
        if (handlers && handlers.onNotify) {
          handlers.onNotify(
            'Fichier ' + res.filename + ' exporté (' + res.count + ' fiche(s) → ' + res.targetPath + ').'
          );
        }
      });
    });

    var startEl = container.querySelector('#bdd-date-start');
    var endEl = container.querySelector('#bdd-date-end');
    if (startEl) {
      startEl.addEventListener('change', function (e) {
        localState.dateStart = e.target.value;
        renderBddPage(container, state, handlers);
      });
    }
    if (endEl) {
      endEl.addEventListener('change', function (e) {
        localState.dateEnd = e.target.value;
        renderBddPage(container, state, handlers);
      });
    }

    if (cf) {
      cf.bindFilterControls(container, 'bdd', localState, function () {
        renderBddPage(container, state, handlers);
      });
    }

    var resetBtn = container.querySelector('#bdd-reset-filters');
    if (resetBtn) {
      resetBtn.addEventListener('click', function () {
        localState.dateStart = '';
        localState.dateEnd = '';
        localState.selectedClientKey = '';
        localState.selectedDateYmd = '';
        localState.selectedRecordId = '';
        renderBddPage(container, state, handlers);
      });
    }

    container.querySelectorAll('[data-bdd-view]').forEach(function (btn) {
      btn.addEventListener('click', function () {
        localState.selectedRecordId = btn.getAttribute('data-bdd-view');
        renderBddPage(container, state, handlers);
        var box = container.querySelector('#bdd-full-detail');
        if (box && box.scrollIntoView) {
          box.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
        }
      });
    });

    var closeDetailBtn = container.querySelector('#bdd-close-detail');
    if (closeDetailBtn) {
      closeDetailBtn.addEventListener('click', function () {
        localState.selectedRecordId = '';
        renderBddPage(container, state, handlers);
      });
    }

    var clearAllBtn = container.querySelector('#bdd-clear-all-btn');
    if (clearAllBtn) {
      clearAllBtn.addEventListener('click', function () {
        localState.confirmClearAllOpen = true;
        renderBddPage(container, state, handlers);
      });
    }

    var closeClearModal = function () {
      localState.confirmClearAllOpen = false;
      renderBddPage(container, state, handlers);
    };

    var clearCancelBtn = container.querySelector('#bdd-clear-cancel');
    var clearCancelX = container.querySelector('#bdd-clear-cancel-x');
    var clearBackdrop = container.querySelector('#bdd-clear-all-backdrop');
    if (clearCancelBtn) clearCancelBtn.addEventListener('click', closeClearModal);
    if (clearCancelX) clearCancelX.addEventListener('click', closeClearModal);
    if (clearBackdrop) {
      clearBackdrop.addEventListener('click', function (e) {
        if (e.target === clearBackdrop) closeClearModal();
      });
    }

    var clearConfirmBtn = container.querySelector('#bdd-clear-confirm');
    if (clearConfirmBtn) {
      clearConfirmBtn.addEventListener('click', function () {
        var fb = window.OPTIGEST_FIREBASE;
        var pages = window.OPTIGEST_PAGES || {};
        localState.confirmClearAllOpen = false;
        localState.dateStart = '';
        localState.dateEnd = '';
        localState.selectedClientKey = '';
        localState.selectedDateYmd = '';
        localState.selectedRecordId = '';
        localState.lastSubscribedKey = '';

        if (typeof pages.clearPrescriptionsForm === 'function') {
          pages.clearPrescriptionsForm();
        }
        if (typeof pages.clearAiAgentSheet === 'function') {
          pages.clearAiAgentSheet(state.storeId);
        }

        var doNotify = function () {
          localState.ghFeedbackType = 'success';
          localState.ghFeedbackText =
            'Toutes les feuilles et tous les compteurs de badges de « ' +
            activeStore.name +
            ' » ont été vidés en parallèle. Vous repartez à zéro.';
          if (typeof window.OPTIGEST_REFRESH_SIDEBAR_BADGES === 'function') {
            window.OPTIGEST_REFRESH_SIDEBAR_BADGES();
          }
          renderBddPage(container, state, handlers);
          if (handlers && handlers.onNotify) {
            handlers.onNotify('Toutes les feuilles, la BDD et tous les compteurs de badges ont été vidés.');
          }
        };

        if (fb && typeof fb.clearAllStoreData === 'function') {
          fb.clearAllStoreData(state.storeId).finally(doNotify);
        } else {
          doNotify();
        }
      });
    }

    var clearGhBtn = container.querySelector('#bdd-clear-github-btn');
    if (clearGhBtn) {
      clearGhBtn.addEventListener('click', function () {
        if (!hasGhToken) {
          localState.ghConfigOpen = true;
          localState.ghFeedbackType = 'error';
          localState.ghFeedbackText =
            'Saisissez votre jeton GitHub (PAT) ci-dessus pour pouvoir vider les archives sur GitHub.';
          renderBddPage(container, state, handlers);
          return;
        }
        localState.confirmClearGitHubOpen = true;
        renderBddPage(container, state, handlers);
      });
    }

    var closeClearGhModal = function () {
      localState.confirmClearGitHubOpen = false;
      renderBddPage(container, state, handlers);
    };

    var clearGhCancelBtn = container.querySelector('#bdd-clear-gh-cancel');
    var clearGhCancelX = container.querySelector('#bdd-clear-gh-cancel-x');
    var clearGhBackdrop = container.querySelector('#bdd-clear-gh-backdrop');
    if (clearGhCancelBtn) clearGhCancelBtn.addEventListener('click', closeClearGhModal);
    if (clearGhCancelX) clearGhCancelX.addEventListener('click', closeClearGhModal);
    if (clearGhBackdrop) {
      clearGhBackdrop.addEventListener('click', function (e) {
        if (e.target === clearGhBackdrop) closeClearGhModal();
      });
    }

    var clearGhConfirmBtn = container.querySelector('#bdd-clear-gh-confirm');
    if (clearGhConfirmBtn && arch) {
      clearGhConfirmBtn.addEventListener('click', function () {
        localState.confirmClearGitHubOpen = false;
        localState.ghSyncBusy = true;
        localState.ghFeedbackType = 'success';
        localState.ghFeedbackText = 'Suppression des fichiers d’archives JSON sur GitHub en cours...';
        renderBddPage(container, state, handlers);

        arch.clearGitHubArchives(state.storeId).then(function (res) {
          localState.ghSyncBusy = false;
          if (res && res.ok) {
            localState.ghFeedbackType = 'success';
            localState.ghFeedbackText =
              res.deleted > 0
                ? res.deleted + ' fichier(s) JSON supprimé(s) dans ' + ghCfg.repo + '/' + (res.targetPrefix || '') + '.'
                : 'Aucune archive JSON présente sur GitHub à supprimer.';
            if (handlers && handlers.onNotify) {
              handlers.onNotify(localState.ghFeedbackText);
            }
          } else {
            localState.ghFeedbackType = 'error';
            localState.ghFeedbackText =
              (res && (res.error || (res.errors && res.errors.join(' · ')))) ||
              'Erreur lors de la suppression des archives GitHub.';
          }
          renderBddPage(container, state, handlers);
        });
      });
    }
  }

  function openClearBddModal() {
    localState.confirmClearAllOpen = true;
  }

  window.OPTIGEST_PAGES = window.OPTIGEST_PAGES || {};
  window.OPTIGEST_PAGES.renderBddPage = renderBddPage;
  window.OPTIGEST_PAGES.openClearBddModal = openClearBddModal;
})();
