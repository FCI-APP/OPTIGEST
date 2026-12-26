/* ==========================================================================
   OPTIGEST v3.0 — Module 04 : Prescriptions
   Archivage administratif des paramètres optiques (OD / OG / EP) issus d'une
   ordonnance externe fournie par le client. Aucun diagnostic médical.
   Stockage local temporaire (localStorage via OPTIGEST_FIREBASE.localDb).
   ========================================================================== */

(function () {
  'use strict';

  var localState = {
    localSearch: '',
    typeFilter: 'Toutes',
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

  function hasAddition(p) {
    var odAdd = String(p.od_addition || '').trim();
    var ogAdd = String(p.og_addition || '').trim();
    return (odAdd && odAdd !== '—' && odAdd !== '0' && odAdd !== '0.00') ||
      (ogAdd && ogAdd !== '—' && ogAdd !== '0' && ogAdd !== '0.00');
  }

  function ensurePrescriptionsSeeded() {
    var fb = window.OPTIGEST_FIREBASE;
    var data = window.OPTIGEST_DATA;
    if (!fb || !fb.localDb) {
      return (data.PRESCRIPTIONS || []).slice();
    }
    var existing = fb.localDb.getAll(fb.COLLECTIONS.PRESCRIPTIONS);
    if (!existing || existing.length === 0) {
      fb.localDb.saveAll(fb.COLLECTIONS.PRESCRIPTIONS, data.PRESCRIPTIONS || []);
      return (data.PRESCRIPTIONS || []).slice();
    }
    return existing;
  }

  function getClientsList() {
    var fb = window.OPTIGEST_FIREBASE;
    var data = window.OPTIGEST_DATA;
    if (!fb || !fb.localDb) {
      return (data.CLIENTS || []).slice();
    }
    var existing = fb.localDb.getAll(fb.COLLECTIONS.CLIENTS);
    if (!existing || existing.length === 0) {
      fb.localDb.saveAll(fb.COLLECTIONS.CLIENTS, data.CLIENTS || []);
      return (data.CLIENTS || []).slice();
    }
    return existing;
  }

  function renderPrescriptionsPage(container, state, handlers) {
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

    var allPrescriptions = ensurePrescriptionsSeeded();
    var allClients = getClientsList();

    var storePrescriptions = allPrescriptions.filter(function (p) {
      return state.storeId === 'ALL' || p.store_id === state.storeId;
    });

    var progressiveCount = storePrescriptions.filter(hasAddition).length;
    var singleVisionCount = storePrescriptions.length - progressiveCount;

    var combinedQuery = (localState.localSearch || state.searchQuery || '').trim().toLowerCase();
    var filteredPrescriptions = storePrescriptions.filter(function (p) {
      var isProg = hasAddition(p);
      var matchType =
        localState.typeFilter === 'Toutes' ||
        (localState.typeFilter === 'Unifocales' && !isProg) ||
        (localState.typeFilter === 'Avec addition' && isProg);

      var matchSearch =
        !combinedQuery ||
        String(p.client_name || '').toLowerCase().indexOf(combinedQuery) !== -1 ||
        String(p.prescriber_name || '').toLowerCase().indexOf(combinedQuery) !== -1 ||
        String(p.prescription_date || '').toLowerCase().indexOf(combinedQuery) !== -1 ||
        String(p.notes || '').toLowerCase().indexOf(combinedQuery) !== -1;

      return matchType && matchSearch;
    });

    var editingItem = localState.editingId
      ? allPrescriptions.find(function (p) {
          return p.id === localState.editingId;
        })
      : null;

    var filterButtonsHtml = ['Toutes', 'Unifocales', 'Avec addition']
      .map(function (label) {
        var cls = localState.typeFilter === label ? ' is-active' : '';
        return (
          '<button type="button" class="filter-pill' +
          cls +
          '" data-prs-filter="' +
          escapeHtml(label) +
          '">' +
          escapeHtml(label) +
          '</button>'
        );
      })
      .join('');

    var rowsHtml = '';
    if (filteredPrescriptions.length === 0) {
      rowsHtml =
        '<tr><td colspan="' +
        (state.storeId === 'ALL' ? '8' : '7') +
        '" class="table-empty">Aucune ordonnance optique archivée ne correspond aux critères.</td></tr>';
    } else {
      rowsHtml = filteredPrescriptions
        .map(function (p) {
          var isProg = hasAddition(p);
          return (
            '<tr>' +
            '<td class="tabular-nums">' +
            escapeHtml(formatDateFr(p.prescription_date)) +
            '</td>' +
            '<td>' +
            '<span class="data-table__client">' +
            escapeHtml(p.client_name || 'Client') +
            '</span>' +
            '<span class="data-table__equip">' +
            escapeHtml(p.prescriber_name || 'Ordonnance externe') +
            '</span>' +
            '</td>' +
            (state.storeId === 'ALL'
              ? '<td>' + escapeHtml(storeMap[p.store_id] || p.store_id) + '</td>'
              : '') +
            '<td class="tabular-nums">' +
            'Sph ' +
            escapeHtml(p.od_sphere || '0.00') +
            ' · Cyl ' +
            escapeHtml(p.od_cylinder || '0.00') +
            '<span class="data-table__equip">Axe ' +
            escapeHtml(p.od_axis || '—') +
            ' · Add ' +
            escapeHtml(p.od_addition || '—') +
            '</span>' +
            '</td>' +
            '<td class="tabular-nums">' +
            'Sph ' +
            escapeHtml(p.og_sphere || '0.00') +
            ' · Cyl ' +
            escapeHtml(p.og_cylinder || '0.00') +
            '<span class="data-table__equip">Axe ' +
            escapeHtml(p.og_axis || '—') +
            ' · Add ' +
            escapeHtml(p.og_addition || '—') +
            '</span>' +
            '</td>' +
            '<td class="tabular-nums">' +
            escapeHtml(p.pupillary_distance || '—') +
            '</td>' +
            '<td><span class="status-badge ' +
            (isProg ? 'status-badge--acompte' : 'status-badge--prete') +
            '"><span class="status-badge__dot" aria-hidden="true"></span>' +
            (isProg ? 'Avec addition' : 'Unifocale') +
            '</span></td>' +
            '<td>' +
            '<div class="table-actions">' +
            '<button type="button" class="btn btn--secondary btn--sm" data-prs-client="' +
            escapeHtml(p.client_id || '') +
            '">Fiche</button>' +
            '<button type="button" class="btn btn--secondary btn--sm" data-prs-edit="' +
            escapeHtml(p.id) +
            '">Modifier</button>' +
            '<button type="button" class="btn btn--danger-outline btn--sm" data-prs-delete="' +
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
        var sel = editingItem && editingItem.client_id === c.id ? ' selected' : '';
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

    var modalHtml = localState.modalOpen
      ? '<div class="modal-backdrop" id="prs-modal-backdrop">' +
        '<div class="modal-card" role="dialog" aria-modal="true" aria-labelledby="prs-modal-title">' +
        '<div class="modal-card__header">' +
        '<h2 class="modal-card__title" id="prs-modal-title">' +
        (editingItem ? 'Modifier la prescription archivée' : 'Nouvelle prescription externe') +
        '</h2>' +
        '<button type="button" class="modal-card__close" id="prs-modal-close" aria-label="Fermer">&times;</button>' +
        '</div>' +
        '<form id="prs-form" class="modal-form">' +
        '<div class="modal-form__grid">' +
        '<div class="auth-form__field">' +
        '<label for="prs-client-id">Client *</label>' +
        '<select id="prs-client-id" required>' +
        clientOptionsHtml +
        '</select>' +
        '</div>' +
        '<div class="auth-form__field">' +
        '<label for="prs-store">Magasin (store_id)</label>' +
        '<select id="prs-store">' +
        storeOptionsHtml +
        '</select>' +
        '</div>' +
        '<div class="auth-form__field">' +
        '<label for="prs-prescriber">Prescripteur externe *</label>' +
        '<input type="text" id="prs-prescriber" required placeholder="Ex. Dr. M. Benjelloun (Externe)" value="' +
        escapeHtml(editingItem ? editingItem.prescriber_name : '') +
        '">' +
        '</div>' +
        '<div class="auth-form__field">' +
        '<label for="prs-date">Date d’ordonnance *</label>' +
        '<input type="date" id="prs-date" required value="' +
        escapeHtml(editingItem ? editingItem.prescription_date : todayYmd()) +
        '">' +
        '</div>' +
        '</div>' +
        '<div class="prs-eye-section">' +
        '<strong class="prs-eye-section__title">Œil Droit (OD)</strong>' +
        '<div class="prs-eye-grid">' +
        '<div class="auth-form__field"><label for="prs-od-sph">Sphère</label><input type="text" id="prs-od-sph" placeholder="-1.50" value="' +
        escapeHtml(editingItem ? editingItem.od_sphere : '') +
        '"></div>' +
        '<div class="auth-form__field"><label for="prs-od-cyl">Cylindre</label><input type="text" id="prs-od-cyl" placeholder="-0.50" value="' +
        escapeHtml(editingItem ? editingItem.od_cylinder : '') +
        '"></div>' +
        '<div class="auth-form__field"><label for="prs-od-axe">Axe</label><input type="text" id="prs-od-axe" placeholder="90°" value="' +
        escapeHtml(editingItem ? editingItem.od_axis : '') +
        '"></div>' +
        '<div class="auth-form__field"><label for="prs-od-add">Addition</label><input type="text" id="prs-od-add" placeholder="— ou +2.00" value="' +
        escapeHtml(editingItem ? editingItem.od_addition : '') +
        '"></div>' +
        '</div>' +
        '</div>' +
        '<div class="prs-eye-section">' +
        '<strong class="prs-eye-section__title">Œil Gauche (OG)</strong>' +
        '<div class="prs-eye-grid">' +
        '<div class="auth-form__field"><label for="prs-og-sph">Sphère</label><input type="text" id="prs-og-sph" placeholder="-1.25" value="' +
        escapeHtml(editingItem ? editingItem.og_sphere : '') +
        '"></div>' +
        '<div class="auth-form__field"><label for="prs-og-cyl">Cylindre</label><input type="text" id="prs-og-cyl" placeholder="-0.25" value="' +
        escapeHtml(editingItem ? editingItem.og_cylinder : '') +
        '"></div>' +
        '<div class="auth-form__field"><label for="prs-og-axe">Axe</label><input type="text" id="prs-og-axe" placeholder="85°" value="' +
        escapeHtml(editingItem ? editingItem.og_axis : '') +
        '"></div>' +
        '<div class="auth-form__field"><label for="prs-og-add">Addition</label><input type="text" id="prs-og-add" placeholder="— ou +2.00" value="' +
        escapeHtml(editingItem ? editingItem.og_addition : '') +
        '"></div>' +
        '</div>' +
        '</div>' +
        '<div class="modal-form__grid">' +
        '<div class="auth-form__field">' +
        '<label for="prs-ep">Écart pupillaire (EP)</label>' +
        '<input type="text" id="prs-ep" placeholder="Ex. 62 mm" value="' +
        escapeHtml(editingItem ? editingItem.pupillary_distance : '') +
        '">' +
        '</div>' +
        '<div class="auth-form__field">' +
        '<label for="prs-notes">Notes techniques de montage</label>' +
        '<input type="text" id="prs-notes" placeholder="Ex. Hauteur de centrage, verre aminci (sans diagnostic)" value="' +
        escapeHtml(editingItem ? editingItem.notes || '' : '') +
        '">' +
        '</div>' +
        '</div>' +
        '<div class="modal-card__footer">' +
        '<button type="button" class="btn btn--secondary" id="prs-modal-cancel">Annuler</button>' +
        '<button type="submit" class="btn btn--primary">' +
        (editingItem ? 'Enregistrer les modifications' : 'Archiver la prescription') +
        '</button>' +
        '</div>' +
        '</form>' +
        '</div>' +
        '</div>'
      : '';

    container.innerHTML =
      '<section aria-labelledby="prescriptions-heading">' +
      '<div class="page-header">' +
      '<div class="page-header__title-group">' +
      '<div class="page-title-row">' +
      '<h1 class="page-title" id="prescriptions-heading">Prescriptions</h1>' +
      '<span class="demo-badge">Module 04 · Stockage local</span>' +
      '</div>' +
      '<p class="page-subtitle">Archivage structuré des paramètres optiques (OD / OG / EP) pour <strong>' +
      escapeHtml(activeStore.name) +
      '</strong>.</p>' +
      '</div>' +
      '<div class="quick-actions">' +
      '<button type="button" class="btn btn--primary" id="btn-new-prescription">+ Nouvelle prescription</button>' +
      '</div>' +
      '</div>' +
      '<div class="scope-notice" role="note">' +
      '<div class="scope-notice__text">' +
      '<span><strong>Garde-fou réglementaire :</strong> cet espace sert uniquement à archiver les paramètres techniques d’ordonnances externes fournies par le client. Aucun diagnostic médical n’est affiché ni suggéré.</span>' +
      '</div>' +
      '</div>' +
      '<div class="kpi-grid kpi-grid--three" aria-label="Résumé des prescriptions">' +
      '<article class="kpi-card kpi-card--primary">' +
      '<div class="kpi-card__top"><span class="kpi-card__label">Ordonnances archivées</span></div>' +
      '<div class="kpi-card__value tabular-nums">' +
      storePrescriptions.length +
      '</div>' +
      '<div class="kpi-card__meta"><span>' +
      escapeHtml(activeStore.shortName) +
      '</span><span class="kpi-card__status kpi-card__status--primary">Dossiers optiques</span></div>' +
      '</article>' +
      '<article class="kpi-card kpi-card--success">' +
      '<div class="kpi-card__top"><span class="kpi-card__label">Unifocales</span></div>' +
      '<div class="kpi-card__value tabular-nums">' +
      singleVisionCount +
      '</div>' +
      '<div class="kpi-card__meta"><span>Sans addition</span><span class="kpi-card__status kpi-card__status--success">Standard</span></div>' +
      '</article>' +
      '<article class="kpi-card kpi-card--accent">' +
      '<div class="kpi-card__top"><span class="kpi-card__label">Avec addition</span></div>' +
      '<div class="kpi-card__value tabular-nums">' +
      progressiveCount +
      '</div>' +
      '<div class="kpi-card__meta"><span>Verres progressifs / mi-distance</span><span class="kpi-card__status kpi-card__status--warning">Addition renseignée</span></div>' +
      '</article>' +
      '</div>' +
      '<section class="panel-card" aria-labelledby="prs-table-title">' +
      '<div class="panel-card__header">' +
      '<div>' +
      '<h2 class="panel-card__title" id="prs-table-title">Registre des prescriptions (' +
      filteredPrescriptions.length +
      ')</h2>' +
      '<p class="panel-card__subtitle">Filtrez par client, prescripteur externe ou type d’équipement.</p>' +
      '</div>' +
      '<div class="clients-toolbar">' +
      '<input type="search" id="prs-local-search" class="clients-toolbar__search" placeholder="Rechercher client ou prescripteur..." value="' +
      escapeHtml(localState.localSearch) +
      '">' +
      '<div class="table-toolbar" role="group" aria-label="Filtrer par type">' +
      filterButtonsHtml +
      '</div>' +
      '</div>' +
      '</div>' +
      '<div class="table-wrap">' +
      '<table class="data-table">' +
      '<thead>' +
      '<tr>' +
      '<th>Date</th>' +
      '<th>Client &amp; Prescripteur</th>' +
      (state.storeId === 'ALL' ? '<th>Magasin</th>' : '') +
      '<th>Œil Droit (OD)</th>' +
      '<th>Œil Gauche (OG)</th>' +
      '<th>EP</th>' +
      '<th>Type</th>' +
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

    var newBtn = container.querySelector('#btn-new-prescription');
    if (newBtn) {
      newBtn.addEventListener('click', function () {
        localState.editingId = null;
        localState.modalOpen = true;
        renderPrescriptionsPage(container, state, handlers);
      });
    }

    var searchInput = container.querySelector('#prs-local-search');
    if (searchInput) {
      searchInput.addEventListener('input', function (e) {
        localState.localSearch = e.target.value;
        renderPrescriptionsPage(container, state, handlers);
        var restored = container.querySelector('#prs-local-search');
        if (restored) {
          restored.focus();
          restored.setSelectionRange(restored.value.length, restored.value.length);
        }
      });
    }

    container.querySelectorAll('[data-prs-filter]').forEach(function (btn) {
      btn.addEventListener('click', function () {
        localState.typeFilter = btn.getAttribute('data-prs-filter');
        renderPrescriptionsPage(container, state, handlers);
      });
    });

    container.querySelectorAll('[data-prs-client]').forEach(function (btn) {
      btn.addEventListener('click', function () {
        var cid = btn.getAttribute('data-prs-client');
        if (cid && handlers && handlers.onOpenClientFile) {
          handlers.onOpenClientFile(cid);
        }
      });
    });

    container.querySelectorAll('[data-prs-edit]').forEach(function (btn) {
      btn.addEventListener('click', function () {
        localState.editingId = btn.getAttribute('data-prs-edit');
        localState.modalOpen = true;
        renderPrescriptionsPage(container, state, handlers);
      });
    });

    container.querySelectorAll('[data-prs-delete]').forEach(function (btn) {
      btn.addEventListener('click', function () {
        var pid = btn.getAttribute('data-prs-delete');
        var target = allPrescriptions.find(function (p) {
          return p.id === pid;
        });
        var label = target ? target.client_name : pid;
        if (window.confirm('Supprimer la prescription de « ' + label + ' » du stockage local ?')) {
          fb.localDb.remove(fb.COLLECTIONS.PRESCRIPTIONS, pid).then(function () {
            if (handlers && handlers.onNotify) {
              handlers.onNotify('Prescription de « ' + label + ' » supprimée.');
            }
            renderPrescriptionsPage(container, state, handlers);
          });
        }
      });
    });

    if (localState.modalOpen) {
      var closeModal = function () {
        localState.modalOpen = false;
        localState.editingId = null;
        renderPrescriptionsPage(container, state, handlers);
      };

      var closeBtn = container.querySelector('#prs-modal-close');
      var cancelBtn = container.querySelector('#prs-modal-cancel');
      var backdrop = container.querySelector('#prs-modal-backdrop');
      if (closeBtn) closeBtn.addEventListener('click', closeModal);
      if (cancelBtn) cancelBtn.addEventListener('click', closeModal);
      if (backdrop) {
        backdrop.addEventListener('click', function (e) {
          if (e.target === backdrop) {
            closeModal();
          }
        });
      }

      var form = container.querySelector('#prs-form');
      if (form) {
        form.addEventListener('submit', function (e) {
          e.preventDefault();
          var selectedClientId = container.querySelector('#prs-client-id').value;
          var clientObj = allClients.find(function (c) {
            return c.id === selectedClientId;
          });

          var payload = {
            client_id: selectedClientId,
            client_name: clientObj ? clientObj.full_name : 'Client',
            store_id: container.querySelector('#prs-store').value,
            prescriber_name: container.querySelector('#prs-prescriber').value.trim(),
            prescription_date: container.querySelector('#prs-date').value || todayYmd(),
            od_sphere: container.querySelector('#prs-od-sph').value.trim() || '0.00',
            od_cylinder: container.querySelector('#prs-od-cyl').value.trim() || '0.00',
            od_axis: container.querySelector('#prs-od-axe').value.trim() || '—',
            od_addition: container.querySelector('#prs-od-add').value.trim() || '—',
            og_sphere: container.querySelector('#prs-og-sph').value.trim() || '0.00',
            og_cylinder: container.querySelector('#prs-og-cyl').value.trim() || '0.00',
            og_axis: container.querySelector('#prs-og-axe').value.trim() || '—',
            og_addition: container.querySelector('#prs-og-add').value.trim() || '—',
            pupillary_distance: container.querySelector('#prs-ep').value.trim() || '—',
            notes: container.querySelector('#prs-notes').value.trim()
          };

          if (localState.editingId) {
            fb.localDb.update(fb.COLLECTIONS.PRESCRIPTIONS, localState.editingId, payload).then(function () {
              localState.modalOpen = false;
              localState.editingId = null;
              if (handlers && handlers.onNotify) {
                handlers.onNotify('Prescription de « ' + payload.client_name + ' » mise à jour.');
              }
              renderPrescriptionsPage(container, state, handlers);
            });
          } else {
            fb.localDb.create(fb.COLLECTIONS.PRESCRIPTIONS, payload).then(function () {
              localState.modalOpen = false;
              if (handlers && handlers.onNotify) {
                handlers.onNotify('Nouvelle prescription archivée pour « ' + payload.client_name + ' ».');
              }
              renderPrescriptionsPage(container, state, handlers);
            });
          }
        });
      }
    }
  }

  window.OPTIGEST_PAGES = window.OPTIGEST_PAGES || {};
  window.OPTIGEST_PAGES.renderPrescriptionsPage = renderPrescriptionsPage;
})();
