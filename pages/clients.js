/* ==========================================================================
   OPTIGEST v3.0 — Gestion des clients
   Répertoire clients synchronisé avec les fiches Prescriptions
   (coordonnées, mutuelle/assurance, visites et soldes restants en MAD).
   ========================================================================== */

(function () {
  'use strict';

  var INSURANCE_OPTIONS = [
    'Aucune',
    'CNOPS',
    'CNSS',
    'AMO',
    'RMA',
    'Wafa Assurance',
    'AXA Assurance',
    'Allianz',
    'Sanlam',
    'AtlantaSanad',
    'Autre'
  ];

  var localState = {
    balanceFilter: 'Tous',
    localSearch: '',
    modalOpen: false,
    editingClientId: null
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

  function ensureClientsSeeded() {
    var fb = window.OPTIGEST_FIREBASE;
    var data = window.OPTIGEST_DATA;
    if (!fb || !fb.localDb) {
      return data.CLIENTS.slice();
    }
    var existing = fb.localDb.getAll(fb.COLLECTIONS.CLIENTS);
    if (!existing || existing.length === 0) {
      fb.localDb.saveAll(fb.COLLECTIONS.CLIENTS, data.CLIENTS);
      return data.CLIENTS.slice();
    }
    return existing;
  }

  function getPrescriptionsList() {
    var fb = window.OPTIGEST_FIREBASE;
    var data = window.OPTIGEST_DATA;
    if (!fb || !fb.localDb) {
      return (data.PRESCRIPTIONS || []).slice();
    }
    var existing = fb.localDb.getAll(fb.COLLECTIONS.PRESCRIPTIONS);
    if (!existing || existing.length === 0) {
      return (data.PRESCRIPTIONS || []).slice();
    }
    return existing;
  }

  function normalizeKey(str) {
    return String(str || '').trim().toLowerCase();
  }

  function generateNextCode(allClients) {
    var year = new Date().getFullYear();
    var maxSeq = 100;
    allClients.forEach(function (c) {
      var match = String(c.code || '').match(/(\d+)$/);
      if (match) {
        var n = parseInt(match[1], 10);
        if (n > maxSeq) {
          maxSeq = n;
        }
      }
    });
    return 'CLI-' + year + '-' + String(maxSeq + 1).padStart(4, '0');
  }

  function enrichClientFromPrescriptions(client, allPrescriptions) {
    var cKey = normalizeKey(client.full_name);
    var matching = allPrescriptions.filter(function (p) {
      return p.client_id === client.id || (cKey && normalizeKey(p.client_name) === cKey);
    });

    matching.sort(function (a, b) {
      var da = a.visit_date || a.prescription_date || '';
      var db = b.visit_date || b.prescription_date || '';
      return String(db).localeCompare(String(da));
    });

    var latest = matching[0] || null;
    var prsDue = matching.reduce(function (sum, p) {
      return sum + Number(p.balance_due || 0);
    }, 0);

    var effectiveDue = matching.some(function (p) {
      return p.balance_due != null;
    })
      ? prsDue
      : Number(client.balance_due_mad || 0);

    var latestVisit = (latest && (latest.visit_date || latest.prescription_date)) || client.last_visit || '';
    var effectiveInsurance = (latest && latest.insurance) || client.insurance || 'Aucune';

    return Object.assign({}, client, {
      insurance: effectiveInsurance,
      last_visit: latestVisit,
      prescriptions_count: matching.length,
      effective_due_mad: effectiveDue,
      latest_order_status: (latest && latest.order_status) || ''
    });
  }

  function renderClientsPage(container, state, handlers) {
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

    var allClients = ensureClientsSeeded();
    var allPrescriptions = getPrescriptionsList();

    var storeClients = allClients
      .filter(function (c) {
        return state.storeId === 'ALL' || c.store_id === state.storeId;
      })
      .map(function (c) {
        return enrichClientFromPrescriptions(c, allPrescriptions);
      });

    var settledCount = storeClients.filter(function (c) {
      return Number(c.effective_due_mad || 0) <= 0;
    }).length;

    var dueClients = storeClients.filter(function (c) {
      return Number(c.effective_due_mad || 0) > 0;
    });

    var totalDueMad = dueClients.reduce(function (sum, c) {
      return sum + Number(c.effective_due_mad || 0);
    }, 0);

    var combinedQuery = (localState.localSearch || state.searchQuery || '').trim().toLowerCase();
    var filteredClients = storeClients.filter(function (c) {
      var due = Number(c.effective_due_mad || 0);
      var matchBalance =
        localState.balanceFilter === 'Tous' ||
        (localState.balanceFilter === 'Soldé' && due <= 0) ||
        (localState.balanceFilter === 'Solde dû' && due > 0);

      var matchSearch =
        !combinedQuery ||
        String(c.code || '').toLowerCase().indexOf(combinedQuery) !== -1 ||
        String(c.full_name || '').toLowerCase().indexOf(combinedQuery) !== -1 ||
        String(c.phone || '').toLowerCase().indexOf(combinedQuery) !== -1 ||
        String(c.email || '').toLowerCase().indexOf(combinedQuery) !== -1 ||
        String(c.insurance || '').toLowerCase().indexOf(combinedQuery) !== -1 ||
        String(c.city || '').toLowerCase().indexOf(combinedQuery) !== -1 ||
        String(c.address || '').toLowerCase().indexOf(combinedQuery) !== -1;

      return matchBalance && matchSearch;
    });

    var editingClient = localState.editingClientId
      ? allClients.find(function (c) {
          return c.id === localState.editingClientId;
        })
      : null;

    var filterButtonsHtml = ['Tous', 'Soldé', 'Solde dû']
      .map(function (label) {
        var cls = localState.balanceFilter === label ? ' is-active' : '';
        return (
          '<button type="button" class="filter-pill' +
          cls +
          '" data-client-filter="' +
          escapeHtml(label) +
          '">' +
          escapeHtml(label) +
          '</button>'
        );
      })
      .join('');

    var rowsHtml = '';
    if (filteredClients.length === 0) {
      rowsHtml =
        '<tr><td colspan="' +
        (state.storeId === 'ALL' ? '9' : '8') +
        '" class="table-empty">Aucun client ne correspond à votre recherche.</td></tr>';
    } else {
      rowsHtml = filteredClients
        .map(function (client) {
          var due = Number(client.effective_due_mad || 0);
          var dueHtml =
            due <= 0
              ? '<span class="data-table__due--zero">Soldé (0 MAD)</span>'
              : '<span class="data-table__due--pending">' + escapeHtml(data.formatMad(due)) + '</span>';

          return (
            '<tr>' +
            '<td><span class="data-table__ref">' +
            escapeHtml(client.code || client.id) +
            '</span></td>' +
            '<td>' +
            '<span class="data-table__client">' +
            escapeHtml(client.full_name) +
            '</span>' +
            '<span class="data-table__equip">' +
            escapeHtml([client.city, client.address].filter(Boolean).join(' · ') || 'Adresse non renseignée') +
            '</span>' +
            '</td>' +
            '<td class="tabular-nums">' +
            escapeHtml(client.phone || '—') +
            '</td>' +
            '<td>' +
            escapeHtml(client.email || '—') +
            '</td>' +
            '<td><span class="status-badge status-badge--prete">' +
            escapeHtml(client.insurance || 'Aucune') +
            '</span></td>' +
            (state.storeId === 'ALL'
              ? '<td>' + escapeHtml(storeMap[client.store_id] || client.store_id) + '</td>'
              : '') +
            '<td class="tabular-nums">' +
            escapeHtml(formatDateFr(client.last_visit)) +
            '<span class="data-table__equip">' +
            client.prescriptions_count +
            ' prescription(s)</span>' +
            '</td>' +
            '<td class="tabular-nums">' +
            dueHtml +
            '</td>' +
            '<td>' +
            '<div class="table-actions">' +
            '<button type="button" class="btn btn--primary btn--sm" data-client-view="' +
            escapeHtml(client.id) +
            '">Fiche</button>' +
            '<button type="button" class="btn btn--secondary btn--sm" data-client-edit="' +
            escapeHtml(client.id) +
            '">Modifier</button>' +
            '<button type="button" class="btn btn--secondary btn--sm" data-client-delete="' +
            escapeHtml(client.id) +
            '">Supprimer</button>' +
            '</div>' +
            '</td>' +
            '</tr>'
          );
        })
        .join('');
    }

    var defaultModalStore =
      editingClient && editingClient.store_id
        ? editingClient.store_id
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

    var insuranceOptionsHtml = INSURANCE_OPTIONS.map(function (ins) {
      var cur = editingClient ? editingClient.insurance || 'Aucune' : 'Aucune';
      var sel = cur === ins ? ' selected' : '';
      return '<option value="' + escapeHtml(ins) + '"' + sel + '>' + escapeHtml(ins) + '</option>';
    }).join('');

    var modalHtml = localState.modalOpen
      ? '<div class="modal-backdrop" id="client-modal-backdrop">' +
        '<div class="modal-card" role="dialog" aria-modal="true" aria-labelledby="client-modal-title">' +
        '<div class="modal-card__header">' +
        '<h2 class="modal-card__title" id="client-modal-title">' +
        (editingClient ? 'Modifier le client' : 'Nouveau client') +
        '</h2>' +
        '<button type="button" class="modal-card__close" id="client-modal-close" aria-label="Fermer">&times;</button>' +
        '</div>' +
        '<form id="client-form" class="modal-form">' +
        '<div class="modal-form__grid">' +
        '<div class="auth-form__field">' +
        '<label for="cli-full-name">Nom &amp; Prénom *</label>' +
        '<input type="text" id="cli-full-name" required placeholder="Ex. Salma Benali" value="' +
        escapeHtml(editingClient ? editingClient.full_name : '') +
        '">' +
        '</div>' +
        '<div class="auth-form__field">' +
        '<label for="cli-phone">N° de téléphone *</label>' +
        '<input type="tel" id="cli-phone" required placeholder="06 61 00 00 00" value="' +
        escapeHtml(editingClient ? editingClient.phone : '') +
        '">' +
        '</div>' +
        '<div class="auth-form__field">' +
        '<label for="cli-email">E-mail</label>' +
        '<input type="email" id="cli-email" placeholder="client@exemple.ma" value="' +
        escapeHtml(editingClient ? editingClient.email : '') +
        '">' +
        '</div>' +
        '<div class="auth-form__field">' +
        '<label for="cli-insurance">Mutuelle ou assurance</label>' +
        '<select id="cli-insurance">' +
        insuranceOptionsHtml +
        '</select>' +
        '</div>' +
        '<div class="auth-form__field">' +
        '<label for="cli-city">Ville</label>' +
        '<input type="text" id="cli-city" placeholder="Casablanca" value="' +
        escapeHtml(editingClient ? editingClient.city : '') +
        '">' +
        '</div>' +
        '<div class="auth-form__field">' +
        '<label for="cli-store">Magasin (store_id)</label>' +
        '<select id="cli-store">' +
        storeOptionsHtml +
        '</select>' +
        '</div>' +
        '</div>' +
        '<div class="auth-form__field">' +
        '<label for="cli-address">Adresse</label>' +
        '<input type="text" id="cli-address" placeholder="Quartier, boulevard..." value="' +
        escapeHtml(editingClient ? editingClient.address : '') +
        '">' +
        '</div>' +
        '<div class="auth-form__field">' +
        '<label for="cli-notes">Notes administratives / préférences monture</label>' +
        '<input type="text" id="cli-notes" placeholder="Ex. Préfère les montures légères (aucun diagnostic médical)" value="' +
        escapeHtml(editingClient ? editingClient.notes : '') +
        '">' +
        '</div>' +
        '<div class="modal-card__footer">' +
        '<button type="button" class="btn btn--secondary" id="client-modal-cancel">Annuler</button>' +
        '<button type="submit" class="btn btn--primary">' +
        (editingClient ? 'Enregistrer les modifications' : 'Créer le client') +
        '</button>' +
        '</div>' +
        '</form>' +
        '</div>' +
        '</div>'
      : '';

    container.innerHTML =
      '<section aria-labelledby="clients-heading">' +
      '<div class="page-header">' +
      '<div class="page-header__title-group">' +
      '<div class="page-title-row">' +
      '<h1 class="page-title" id="clients-heading">Gestion des clients</h1>' +
      '</div>' +
      '<p class="page-subtitle">Répertoire clients synchronisé avec les Prescriptions — <strong>' +
      escapeHtml(activeStore.name) +
      '</strong>.</p>' +
      '</div>' +
      '<div class="quick-actions">' +
      '<button type="button" class="btn btn--primary" id="btn-new-client">+ Nouveau client</button>' +
      '</div>' +
      '</div>' +
      '<div class="kpi-grid kpi-grid--three" aria-label="Résumé clients">' +
      '<article class="kpi-card kpi-card--primary">' +
      '<div class="kpi-card__top"><span class="kpi-card__label">Total clients</span></div>' +
      '<div class="kpi-card__value tabular-nums">' +
      storeClients.length +
      '</div>' +
      '<div class="kpi-card__meta"><span>' +
      escapeHtml(activeStore.shortName) +
      '</span><span class="kpi-card__status kpi-card__status--primary">Dossiers actifs</span></div>' +
      '</article>' +
      '<article class="kpi-card kpi-card--success">' +
      '<div class="kpi-card__top"><span class="kpi-card__label">Dossiers soldés</span></div>' +
      '<div class="kpi-card__value tabular-nums">' +
      settledCount +
      '</div>' +
      '<div class="kpi-card__meta"><span>Aucun reste dû</span><span class="kpi-card__status kpi-card__status--success">À jour</span></div>' +
      '</article>' +
      '<article class="kpi-card kpi-card--warning">' +
      '<div class="kpi-card__top"><span class="kpi-card__label">Soldes dus clients</span></div>' +
      '<div class="kpi-card__value tabular-nums">' +
      escapeHtml(data.formatMad(totalDueMad)) +
      '</div>' +
      '<div class="kpi-card__meta"><span>' +
      dueClients.length +
      ' dossier(s)</span><span class="kpi-card__status kpi-card__status--warning">À recouvrer</span></div>' +
      '</article>' +
      '</div>' +
      '<section class="panel-card" aria-labelledby="clients-table-title">' +
      '<div class="panel-card__header">' +
      '<div>' +
      '<h2 class="panel-card__title" id="clients-table-title">Liste des clients (' +
      filteredClients.length +
      ')</h2>' +
      '<p class="panel-card__subtitle">Recherchez par nom, code, téléphone, email, mutuelle ou adresse.</p>' +
      '</div>' +
      '<div class="clients-toolbar">' +
      '<input type="search" id="clients-local-search" class="clients-toolbar__search" placeholder="Filtrer la liste clients..." value="' +
      escapeHtml(localState.localSearch) +
      '">' +
      '<div class="table-toolbar" role="group" aria-label="Filtrer par situation de paiement">' +
      filterButtonsHtml +
      '</div>' +
      '</div>' +
      '</div>' +
      '<div class="table-wrap">' +
      '<table class="data-table">' +
      '<thead>' +
      '<tr>' +
      '<th>Code</th>' +
      '<th>Client &amp; Adresse</th>' +
      '<th>Téléphone</th>' +
      '<th>E-mail</th>' +
      '<th>Mutuelle</th>' +
      (state.storeId === 'ALL' ? '<th>Magasin</th>' : '') +
      '<th>Dernière visite</th>' +
      '<th>Solde dû</th>' +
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

    var newBtn = container.querySelector('#btn-new-client');
    if (newBtn) {
      newBtn.addEventListener('click', function () {
        localState.editingClientId = null;
        localState.modalOpen = true;
        renderClientsPage(container, state, handlers);
      });
    }

    var localSearchInput = container.querySelector('#clients-local-search');
    if (localSearchInput) {
      localSearchInput.addEventListener('input', function (e) {
        localState.localSearch = e.target.value;
        renderClientsPage(container, state, handlers);
        var restored = container.querySelector('#clients-local-search');
        if (restored) {
          restored.focus();
          restored.setSelectionRange(restored.value.length, restored.value.length);
        }
      });
    }

    container.querySelectorAll('[data-client-filter]').forEach(function (btn) {
      btn.addEventListener('click', function () {
        localState.balanceFilter = btn.getAttribute('data-client-filter');
        renderClientsPage(container, state, handlers);
      });
    });

    container.querySelectorAll('[data-client-view]').forEach(function (btn) {
      btn.addEventListener('click', function () {
        var cid = btn.getAttribute('data-client-view');
        if (handlers && handlers.onOpenClientFile) {
          handlers.onOpenClientFile(cid);
        }
      });
    });

    container.querySelectorAll('[data-client-edit]').forEach(function (btn) {
      btn.addEventListener('click', function () {
        localState.editingClientId = btn.getAttribute('data-client-edit');
        localState.modalOpen = true;
        renderClientsPage(container, state, handlers);
      });
    });

    container.querySelectorAll('[data-client-delete]').forEach(function (btn) {
      btn.addEventListener('click', function () {
        var cid = btn.getAttribute('data-client-delete');
        var target = allClients.find(function (c) {
          return c.id === cid;
        });
        var label = target ? target.full_name : cid;
        if (window.confirm('Supprimer le client « ' + label + ' » ?')) {
          fb.localDb.remove(fb.COLLECTIONS.CLIENTS, cid).then(function () {
            if (handlers && handlers.onNotify) {
              handlers.onNotify('Client « ' + label + ' » supprimé.');
            }
            renderClientsPage(container, state, handlers);
          });
        }
      });
    });

    if (localState.modalOpen) {
      var closeModal = function () {
        localState.modalOpen = false;
        localState.editingClientId = null;
        renderClientsPage(container, state, handlers);
      };

      var closeBtn = container.querySelector('#client-modal-close');
      var cancelBtn = container.querySelector('#client-modal-cancel');
      var backdrop = container.querySelector('#client-modal-backdrop');
      if (closeBtn) closeBtn.addEventListener('click', closeModal);
      if (cancelBtn) cancelBtn.addEventListener('click', closeModal);
      if (backdrop) {
        backdrop.addEventListener('click', function (e) {
          if (e.target === backdrop) {
            closeModal();
          }
        });
      }

      var form = container.querySelector('#client-form');
      if (form) {
        form.addEventListener('submit', function (e) {
          e.preventDefault();
          var payload = {
            full_name: container.querySelector('#cli-full-name').value.trim(),
            phone: container.querySelector('#cli-phone').value.trim(),
            email: container.querySelector('#cli-email').value.trim(),
            insurance: container.querySelector('#cli-insurance').value,
            city: container.querySelector('#cli-city').value.trim(),
            store_id: container.querySelector('#cli-store').value,
            address: container.querySelector('#cli-address').value.trim(),
            notes: container.querySelector('#cli-notes').value.trim(),
            last_visit: todayYmd()
          };

          if (localState.editingClientId) {
            fb.localDb.update(fb.COLLECTIONS.CLIENTS, localState.editingClientId, payload).then(function () {
              localState.modalOpen = false;
              localState.editingClientId = null;
              if (handlers && handlers.onNotify) {
                handlers.onNotify('Client « ' + payload.full_name + ' » mis à jour.');
              }
              renderClientsPage(container, state, handlers);
            });
          } else {
            payload.code = generateNextCode(allClients);
            payload.orders_count = 0;
            payload.balance_due_mad = 0;
            fb.localDb.create(fb.COLLECTIONS.CLIENTS, payload).then(function () {
              localState.modalOpen = false;
              if (handlers && handlers.onNotify) {
                handlers.onNotify('Nouveau client « ' + payload.full_name + ' » enregistré.');
              }
              renderClientsPage(container, state, handlers);
            });
          }
        });
      }
    }
  }

  window.OPTIGEST_PAGES = window.OPTIGEST_PAGES || {};
  window.OPTIGEST_PAGES.renderClientsPage = renderClientsPage;
  window.OPTIGEST_PAGES.openNewClientModal = function () {
    localState.editingClientId = null;
    localState.modalOpen = true;
  };
})();
