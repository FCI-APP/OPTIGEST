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
    selectedRecordId: ''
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
    var existing = fb.localDb.getAll(fb.COLLECTIONS.PRESCRIPTIONS);
    if (!existing || existing.length === 0) {
      fb.localDb.saveAll(fb.COLLECTIONS.PRESCRIPTIONS, data.PRESCRIPTIONS || [], { localOnly: true });
      return (data.PRESCRIPTIONS || []).slice();
    }
    return existing;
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
      '<div class="prs-eye-section"><div class="prs-eye-section__title">7. Suivi commercial et atelier</div>' +
      '<div class="prs-grid prs-grid--4">' +
      '<div><span class="shell-card__meta-label">Prix Monture / OD / OG</span><strong>' + escapeHtml(data.formatMad(p.price_frame || 0) + ' / ' + data.formatMad(p.price_lens_od || 0) + ' / ' + data.formatMad(p.price_lens_og || 0)) + '</strong></div>' +
      '<div><span class="shell-card__meta-label">Total TTC</span><strong>' + escapeHtml(data.formatMad(p.total_ttc || 0)) + '</strong></div>' +
      '<div><span class="shell-card__meta-label">Mutuelle / Reste client</span><strong>' + escapeHtml(data.formatMad(p.insurance_coverage || 0) + ' / ' + data.formatMad(p.client_remaining || 0)) + '</strong></div>' +
      '<div><span class="shell-card__meta-label">Avance / Solde restant</span><strong>' + escapeHtml(data.formatMad(p.advance_paid || 0) + ' / ' + data.formatMad(p.balance_due || 0)) + '</strong></div>' +
      '<div><span class="shell-card__meta-label">Date commande / Livraison</span><strong>' + escapeHtml(formatDateFr(p.order_date) + ' → ' + formatDateFr(p.estimated_delivery_date)) + '</strong></div>' +
      '<div><span class="shell-card__meta-label">Statut commande</span><strong>' + escapeHtml(p.order_status || '—') + '</strong></div>' +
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

    container.innerHTML =
      '<section aria-labelledby="bdd-heading">' +
      '<div class="page-header">' +
      '<div class="page-header__title-group">' +
      '<div class="page-title-row">' +
      '<h1 class="page-title" id="bdd-heading">Archives &amp; BDD</h1>' +
      '</div>' +
      '<p class="page-subtitle">Base de données intégrale de toutes les fiches archivées depuis Prescriptions — <strong>' +
      escapeHtml(activeStore.name) +
      '</strong>.</p>' +
      '</div>' +
      '</div>' +
      '<div class="kpi-grid kpi-grid--four" aria-label="Indicateurs Archives BDD">' +
      '<article class="kpi-card kpi-card--primary">' +
      '<div class="kpi-card__top"><span class="kpi-card__label">Total fiches BDD</span></div>' +
      '<div class="kpi-card__value tabular-nums">' + storeRecords.length + '</div>' +
      '<div class="kpi-card__meta"><span>Toutes données conservées</span><span class="kpi-card__status kpi-card__status--primary">Archives</span></div>' +
      '</article>' +
      '<article class="kpi-card kpi-card--success">' +
      '<div class="kpi-card__top"><span class="kpi-card__label">Fiches filtrées</span></div>' +
      '<div class="kpi-card__value tabular-nums">' + filtered.length + '</div>' +
      '<div class="kpi-card__meta"><span>Selon période &amp; client</span><span class="kpi-card__status kpi-card__status--success">Affichées</span></div>' +
      '</article>' +
      '<article class="kpi-card kpi-card--primary">' +
      '<div class="kpi-card__top"><span class="kpi-card__label">Volume Total TTC</span></div>' +
      '<div class="kpi-card__value tabular-nums">' + escapeHtml(data.formatMad(totalTtcSum)) + '</div>' +
      '<div class="kpi-card__meta"><span>Fiches filtrées</span><span class="kpi-card__status kpi-card__status--primary">MAD</span></div>' +
      '</article>' +
      '<article class="kpi-card kpi-card--warning">' +
      '<div class="kpi-card__top"><span class="kpi-card__label">Soldes restants dus</span></div>' +
      '<div class="kpi-card__value tabular-nums">' + escapeHtml(data.formatMad(totalBalanceSum)) + '</div>' +
      '<div class="kpi-card__meta"><span>À encaisser</span><span class="kpi-card__status kpi-card__status--warning">Suivi</span></div>' +
      '</article>' +
      '</div>' +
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
      '</section>';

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
  }

  window.OPTIGEST_PAGES = window.OPTIGEST_PAGES || {};
  window.OPTIGEST_PAGES.renderBddPage = renderBddPage;
})();
