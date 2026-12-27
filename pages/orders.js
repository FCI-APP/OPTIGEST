/* ==========================================================================
   OPTIGEST v3.0 — Module 06 : Commandes
   Création et suivi de bout en bout des commandes optiques en MAD
   (Avance payée -> En atelier -> Prête -> Livrée), stockage local.
   ========================================================================== */

(function () {
  'use strict';

  var STATUSES = ['Toutes', 'Avance payée', 'En atelier', 'Prête', 'Livrée'];

  var localState = {
    statusFilter: 'Toutes',
    localSearch: '',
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

  function todayFr() {
    var d = new Date();
    var y = d.getFullYear();
    var m = String(d.getMonth() + 1).padStart(2, '0');
    var day = String(d.getDate()).padStart(2, '0');
    return day + '/' + m + '/' + y;
  }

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

  function getNextStatus(current) {
    switch (current) {
      case 'Avance payée':
        return 'En atelier';
      case 'En atelier':
        return 'Prête';
      case 'Prête':
        return 'Livrée';
      default:
        return null;
    }
  }

  function normalizeOrder(o, idx) {
    var total = Number(o.total_mad != null ? o.total_mad : o.totalMad || 0);
    var due = o.due_mad != null ? Number(o.due_mad) : Number(o.dueMad || 0);
    var paid = o.paid_mad != null ? Number(o.paid_mad) : Math.max(total - due, 0);
    var isBlocked = o.is_blocked != null ? Boolean(o.is_blocked) : o.dueState === 'blocked';
    return {
      id: o.id || 'ord_' + String(idx + 1).padStart(3, '0'),
      tenant_id: o.tenant_id || 'demo-tenant',
      store_id: o.store_id || o.storeId || 'MAG-A',
      storeName: o.storeName || o.store_id || o.storeId || 'Magasin A',
      ref: o.ref || o.order_ref || 'CMD-2026-' + (1050 + idx),
      client_id: o.client_id || '',
      client: o.client || o.client_name || 'Client',
      equipment: o.equipment || o.equipment_summary || '',
      totalMad: total,
      paidMad: paid,
      dueMad: due,
      dueState: due <= 0 ? 'zero' : isBlocked ? 'blocked' : 'pending',
      date: o.date || o.order_date || todayFr(),
      status: o.status || 'Avance payée'
    };
  }

  function ensureOrdersSeeded() {
    var fb = window.OPTIGEST_FIREBASE;
    var data = window.OPTIGEST_DATA;
    if (!fb || !fb.localDb) {
      return (data.ORDERS || []).map(normalizeOrder);
    }
    var existing = fb.localDb.getAll(fb.COLLECTIONS.ORDERS);
    if (!existing || existing.length === 0) {
      var seeded = (data.ORDERS || []).map(normalizeOrder);
      fb.localDb.saveAll(fb.COLLECTIONS.ORDERS, seeded);
      return seeded;
    }
    return existing.map(normalizeOrder);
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

  function generateNextOrderRef(allOrders) {
    var year = new Date().getFullYear();
    var maxSeq = 1048;
    allOrders.forEach(function (o) {
      var match = String(o.ref || '').match(/(\d+)$/);
      if (match) {
        var n = parseInt(match[1], 10);
        if (n > maxSeq) {
          maxSeq = n;
        }
      }
    });
    return 'CMD-' + year + '-' + String(maxSeq + 1);
  }

  function renderOrdersPage(container, state, handlers) {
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

    var allOrders = ensureOrdersSeeded();
    var allClients = getClientsList();
    var storeOrders = allOrders.filter(function (o) {
      return state.storeId === 'ALL' || o.store_id === state.storeId;
    });

    var workshopCount = storeOrders.filter(function (o) {
      return o.status === 'En atelier' || o.status === 'Avance payée';
    }).length;

    var readyCount = storeOrders.filter(function (o) {
      return o.status === 'Prête';
    }).length;

    var totalAmountMad = storeOrders.reduce(function (sum, o) {
      return sum + Number(o.totalMad || 0);
    }, 0);

    var combinedQuery = (localState.localSearch || state.searchQuery || '').trim().toLowerCase();
    var filteredOrders = storeOrders.filter(function (o) {
      var matchStatus = localState.statusFilter === 'Toutes' || o.status === localState.statusFilter;
      var matchSearch =
        !combinedQuery ||
        String(o.ref || '').toLowerCase().indexOf(combinedQuery) !== -1 ||
        String(o.client || '').toLowerCase().indexOf(combinedQuery) !== -1 ||
        String(o.equipment || '').toLowerCase().indexOf(combinedQuery) !== -1 ||
        String(o.status || '').toLowerCase().indexOf(combinedQuery) !== -1;
      return matchStatus && matchSearch;
    });

    var editingItem = localState.editingId
      ? allOrders.find(function (o) {
          return o.id === localState.editingId;
        })
      : null;

    var filterButtonsHtml = STATUSES.map(function (st) {
      var cls = localState.statusFilter === st ? ' is-active' : '';
      return (
        '<button type="button" class="filter-pill' +
        cls +
        '" data-ord-filter="' +
        escapeHtml(st) +
        '">' +
        escapeHtml(st) +
        '</button>'
      );
    }).join('');

    var rowsHtml = '';
    if (filteredOrders.length === 0) {
      rowsHtml =
        '<tr><td colspan="' +
        (state.storeId === 'ALL' ? '8' : '7') +
        '" class="table-empty">Aucune commande ne correspond aux critères sélectionnés.</td></tr>';
    } else {
      rowsHtml = filteredOrders
        .map(function (o) {
          var nextStatus = getNextStatus(o.status);
          var dueCls =
            o.dueState === 'zero'
              ? 'data-table__due--zero'
              : o.dueState === 'blocked'
              ? 'data-table__due--blocked'
              : 'data-table__due--pending';
          var dueLabel = o.dueMad <= 0 ? 'Soldé (0 MAD)' : data.formatMad(o.dueMad);
          if (o.dueState === 'blocked') {
            dueLabel += ' · Bloqué';
          }

          return (
            '<tr>' +
            '<td><span class="data-table__ref">' +
            escapeHtml(o.ref) +
            '</span></td>' +
            '<td>' +
            '<span class="data-table__client">' +
            escapeHtml(o.client) +
            '</span>' +
            '<span class="data-table__equip">' +
            escapeHtml(o.equipment) +
            '</span>' +
            '</td>' +
            (state.storeId === 'ALL'
              ? '<td>' + escapeHtml(storeMap[o.store_id] || o.storeName || o.store_id) + '</td>'
              : '') +
            '<td class="data-table__amount tabular-nums">' +
            escapeHtml(data.formatMad(o.totalMad)) +
            '</td>' +
            '<td class="tabular-nums ' +
            dueCls +
            '">' +
            escapeHtml(dueLabel) +
            '</td>' +
            '<td class="tabular-nums">' +
            escapeHtml(o.date) +
            '</td>' +
            '<td><span class="status-badge ' +
            getStatusClass(o.status) +
            '"><span class="status-badge__dot" aria-hidden="true"></span>' +
            escapeHtml(o.status) +
            '</span></td>' +
            '<td>' +
            '<div class="table-actions">' +
            (nextStatus
              ? '<button type="button" class="btn btn--primary btn--sm" data-ord-advance="' +
                escapeHtml(o.id) +
                '">&rarr; ' +
                escapeHtml(nextStatus) +
                '</button>'
              : '') +
            '<button type="button" class="btn btn--secondary btn--sm" data-ord-edit="' +
            escapeHtml(o.id) +
            '">Modifier</button>' +
            '<button type="button" class="btn btn--danger-outline btn--sm" data-ord-delete="' +
            escapeHtml(o.id) +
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
        var sel = editingItem && (editingItem.client_id === c.id || editingItem.client === c.full_name) ? ' selected' : '';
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

    var statusOptionsHtml = STATUSES.slice(1)
      .map(function (st) {
        var sel = editingItem && editingItem.status === st ? ' selected' : '';
        return '<option value="' + escapeHtml(st) + '"' + sel + '>' + escapeHtml(st) + '</option>';
      })
      .join('');

    var modalHtml = localState.modalOpen
      ? '<div class="modal-backdrop" id="ord-modal-backdrop">' +
        '<div class="modal-card" role="dialog" aria-modal="true" aria-labelledby="ord-modal-title">' +
        '<div class="modal-card__header">' +
        '<h2 class="modal-card__title" id="ord-modal-title">' +
        (editingItem ? 'Modifier la commande ' + escapeHtml(editingItem.ref) : 'Nouvelle commande optique') +
        '</h2>' +
        '<button type="button" class="modal-card__close" id="ord-modal-close" aria-label="Fermer">&times;</button>' +
        '</div>' +
        '<form id="ord-form" class="modal-form">' +
        '<div class="modal-form__grid">' +
        '<div class="auth-form__field">' +
        '<label for="ord-client-id">Client *</label>' +
        '<select id="ord-client-id" required>' +
        clientOptionsHtml +
        '</select>' +
        '</div>' +
        '<div class="auth-form__field">' +
        '<label for="ord-store">Magasin (store_id)</label>' +
        '<select id="ord-store">' +
        storeOptionsHtml +
        '</select>' +
        '</div>' +
        '<div class="auth-form__field">' +
        '<label for="ord-total">Montant total (MAD) *</label>' +
        '<input type="number" id="ord-total" required min="0" step="1" placeholder="2800" value="' +
        escapeHtml(editingItem ? editingItem.totalMad : '') +
        '">' +
        '</div>' +
        '<div class="auth-form__field">' +
        '<label for="ord-paid">Avance / Montant payé (MAD) *</label>' +
        '<input type="number" id="ord-paid" required min="0" step="1" placeholder="1000" value="' +
        escapeHtml(editingItem ? editingItem.paidMad : '0') +
        '">' +
        '</div>' +
        '<div class="auth-form__field">' +
        '<label for="ord-status">Statut</label>' +
        '<select id="ord-status">' +
        statusOptionsHtml +
        '</select>' +
        '</div>' +
        '<div class="auth-form__field">' +
        '<label for="ord-blocked" style="display:flex;align-items:center;gap:8px;margin-top:24px;cursor:pointer;">' +
        '<input type="checkbox" id="ord-blocked" style="width:16px;height:16px;" ' +
        (editingItem && editingItem.dueState === 'blocked' ? 'checked' : '') +
        '>' +
        '<span>Solde bloqué / retard</span>' +
        '</label>' +
        '</div>' +
        '</div>' +
        '<div class="auth-form__field">' +
        '<label for="ord-equipment">Équipement (monture + verres) *</label>' +
        '<input type="text" id="ord-equipment" required placeholder="Ex. Monture acétate + Verres anti-reflet bleu" value="' +
        escapeHtml(editingItem ? editingItem.equipment : '') +
        '">' +
        '</div>' +
        '<div class="modal-card__footer">' +
        '<button type="button" class="btn btn--secondary" id="ord-modal-cancel">Annuler</button>' +
        '<button type="submit" class="btn btn--primary">' +
        (editingItem ? 'Enregistrer les modifications' : 'Créer la commande') +
        '</button>' +
        '</div>' +
        '</form>' +
        '</div>' +
        '</div>'
      : '';

    container.innerHTML =
      '<section aria-labelledby="orders-heading">' +
      '<div class="page-header">' +
      '<div class="page-header__title-group">' +
      '<div class="page-title-row">' +
      '<h1 class="page-title" id="orders-heading">Commandes</h1>' +
      '<span class="demo-badge">Module 06 · Stockage local</span>' +
      '</div>' +
      '<p class="page-subtitle">Suivi des commandes optiques et avancement atelier pour <strong>' +
      escapeHtml(activeStore.name) +
      '</strong> (devise MAD).</p>' +
      '</div>' +
      '<div class="quick-actions">' +
      '<button type="button" class="btn btn--primary" id="btn-new-order">+ Nouvelle commande</button>' +
      '</div>' +
      '</div>' +
      '<div class="kpi-grid kpi-grid--four" aria-label="Indicateurs commandes">' +
      '<article class="kpi-card kpi-card--primary">' +
      '<div class="kpi-card__top"><span class="kpi-card__label">Total commandes</span></div>' +
      '<div class="kpi-card__value tabular-nums">' +
      storeOrders.length +
      '</div>' +
      '<div class="kpi-card__meta"><span>' +
      escapeHtml(activeStore.shortName) +
      '</span><span class="kpi-card__status kpi-card__status--primary">Dossiers actifs</span></div>' +
      '</article>' +
      '<article class="kpi-card kpi-card--warning">' +
      '<div class="kpi-card__top"><span class="kpi-card__label">En cours / Atelier</span></div>' +
      '<div class="kpi-card__value tabular-nums">' +
      workshopCount +
      '</div>' +
      '<div class="kpi-card__meta"><span>Avance payée &amp; atelier</span><span class="kpi-card__status kpi-card__status--warning">À préparer</span></div>' +
      '</article>' +
      '<article class="kpi-card kpi-card--success">' +
      '<div class="kpi-card__top"><span class="kpi-card__label">Prêtes au retrait</span></div>' +
      '<div class="kpi-card__value tabular-nums">' +
      readyCount +
      '</div>' +
      '<div class="kpi-card__meta"><span>Contrôle validé</span><span class="kpi-card__status kpi-card__status--success">Disponibles</span></div>' +
      '</article>' +
      '<article class="kpi-card kpi-card--accent">' +
      '<div class="kpi-card__top"><span class="kpi-card__label">Volume commandes</span></div>' +
      '<div class="kpi-card__value tabular-nums">' +
      escapeHtml(data.formatMad(totalAmountMad)) +
      '</div>' +
      '<div class="kpi-card__meta"><span>Chiffre cumulé</span><span class="kpi-card__status kpi-card__status--primary">MAD</span></div>' +
      '</article>' +
      '</div>' +
      '<section class="panel-card" aria-labelledby="ord-table-title">' +
      '<div class="panel-card__header">' +
      '<div>' +
      '<h2 class="panel-card__title" id="ord-table-title">Suivi des commandes (' +
      filteredOrders.length +
      ')</h2>' +
      '<p class="panel-card__subtitle">Faites avancer le statut en 1 clic ou modifiez le dossier.</p>' +
      '</div>' +
      '<div class="clients-toolbar">' +
      '<input type="search" id="ord-local-search" class="clients-toolbar__search" placeholder="Réf., client, équipement..." value="' +
      escapeHtml(localState.localSearch) +
      '">' +
      '</div>' +
      '</div>' +
      '<div class="panel-card__subbar">' +
      '<div class="table-toolbar" role="group" aria-label="Filtrer par statut">' +
      filterButtonsHtml +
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
      '<th>Date</th>' +
      '<th>Statut</th>' +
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

    var newBtn = container.querySelector('#btn-new-order');
    if (newBtn) {
      newBtn.addEventListener('click', function () {
        localState.editingId = null;
        localState.modalOpen = true;
        renderOrdersPage(container, state, handlers);
      });
    }

    var searchInput = container.querySelector('#ord-local-search');
    if (searchInput) {
      searchInput.addEventListener('input', function (e) {
        localState.localSearch = e.target.value;
        renderOrdersPage(container, state, handlers);
        var restored = container.querySelector('#ord-local-search');
        if (restored) {
          restored.focus();
          restored.setSelectionRange(restored.value.length, restored.value.length);
        }
      });
    }

    container.querySelectorAll('[data-ord-filter]').forEach(function (btn) {
      btn.addEventListener('click', function () {
        localState.statusFilter = btn.getAttribute('data-ord-filter');
        renderOrdersPage(container, state, handlers);
      });
    });

    container.querySelectorAll('[data-ord-advance]').forEach(function (btn) {
      btn.addEventListener('click', function () {
        var oid = btn.getAttribute('data-ord-advance');
        var target = allOrders.find(function (o) {
          return o.id === oid;
        });
        var nextSt = target ? getNextStatus(target.status) : null;
        if (!target || !nextSt) {
          return;
        }
        fb.localDb.update(fb.COLLECTIONS.ORDERS, oid, { status: nextSt }).then(function () {
          if (handlers && handlers.onNotify) {
            handlers.onNotify(target.ref + ' passée au statut « ' + nextSt + ' ».');
          }
          renderOrdersPage(container, state, handlers);
        });
      });
    });

    container.querySelectorAll('[data-ord-edit]').forEach(function (btn) {
      btn.addEventListener('click', function () {
        localState.editingId = btn.getAttribute('data-ord-edit');
        localState.modalOpen = true;
        renderOrdersPage(container, state, handlers);
      });
    });

    container.querySelectorAll('[data-ord-delete]').forEach(function (btn) {
      btn.addEventListener('click', function () {
        var oid = btn.getAttribute('data-ord-delete');
        var target = allOrders.find(function (o) {
          return o.id === oid;
        });
        var label = target ? target.ref : oid;
        if (window.confirm('Supprimer la commande « ' + label + ' » du stockage local ?')) {
          fb.localDb.remove(fb.COLLECTIONS.ORDERS, oid).then(function () {
            if (handlers && handlers.onNotify) {
              handlers.onNotify('Commande « ' + label + ' » supprimée.');
            }
            renderOrdersPage(container, state, handlers);
          });
        }
      });
    });

    if (localState.modalOpen) {
      var closeModal = function () {
        localState.modalOpen = false;
        localState.editingId = null;
        renderOrdersPage(container, state, handlers);
      };

      var closeBtn = container.querySelector('#ord-modal-close');
      var cancelBtn = container.querySelector('#ord-modal-cancel');
      var backdrop = container.querySelector('#ord-modal-backdrop');
      if (closeBtn) closeBtn.addEventListener('click', closeModal);
      if (cancelBtn) cancelBtn.addEventListener('click', closeModal);
      if (backdrop) {
        backdrop.addEventListener('click', function (e) {
          if (e.target === backdrop) {
            closeModal();
          }
        });
      }

      var form = container.querySelector('#ord-form');
      if (form) {
        form.addEventListener('submit', function (e) {
          e.preventDefault();
          var clientId = container.querySelector('#ord-client-id').value;
          var clientObj = allClients.find(function (c) {
            return c.id === clientId;
          });
          var storeId = container.querySelector('#ord-store').value;
          var totalMad = Math.max(0, Number(container.querySelector('#ord-total').value || 0));
          var paidMad = Math.max(0, Number(container.querySelector('#ord-paid').value || 0));
          var dueMad = Math.max(0, totalMad - paidMad);
          var isBlocked = container.querySelector('#ord-blocked').checked;

          var payload = {
            client_id: clientId,
            client: clientObj ? clientObj.full_name : 'Client',
            store_id: storeId,
            storeName: storeMap[storeId] || storeId,
            equipment: container.querySelector('#ord-equipment').value.trim(),
            totalMad: totalMad,
            paidMad: paidMad,
            dueMad: dueMad,
            dueState: dueMad <= 0 ? 'zero' : isBlocked ? 'blocked' : 'pending',
            is_blocked: isBlocked,
            status: container.querySelector('#ord-status').value,
            date: editingItem ? editingItem.date : todayFr()
          };

          if (localState.editingId) {
            fb.localDb.update(fb.COLLECTIONS.ORDERS, localState.editingId, payload).then(function () {
              localState.modalOpen = false;
              localState.editingId = null;
              if (handlers && handlers.onNotify) {
                handlers.onNotify('Commande « ' + editingItem.ref + ' » mise à jour.');
              }
              renderOrdersPage(container, state, handlers);
            });
          } else {
            payload.ref = generateNextOrderRef(allOrders);
            fb.localDb.create(fb.COLLECTIONS.ORDERS, payload).then(function () {
              localState.modalOpen = false;
              if (handlers && handlers.onNotify) {
                handlers.onNotify('Commande « ' + payload.ref + ' » créée.');
              }
              renderOrdersPage(container, state, handlers);
            });
          }
        });
      }
    }
  }

  window.OPTIGEST_PAGES = window.OPTIGEST_PAGES || {};
  window.OPTIGEST_PAGES.renderOrdersPage = renderOrdersPage;
  window.OPTIGEST_PAGES.openNewOrderModal = function () {
    localState.editingId = null;
    localState.modalOpen = true;
  };
})();
