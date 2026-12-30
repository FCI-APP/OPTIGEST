/* ==========================================================================
   OPTIGEST v3.0 — Module 08 : Livraisons
   Planification des retraits en magasin, contrôle qualité avant remise
   et suivi des livraisons clients. Stockage local temporaire.
   ========================================================================== */

(function () {
  'use strict';

  var STATUSES = ['Toutes', 'Planifiée', 'Prête', 'Livrée'];

  var localState = {
    statusFilter: 'Toutes',
    selectedClientKey: '',
    selectedDateYmd: '',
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

  function getStatusClass(status) {
    switch (status) {
      case 'Livrée':
        return 'status-badge--livree';
      case 'Prête':
        return 'status-badge--prete';
      case 'Planifiée':
        return 'status-badge--atelier';
      default:
        return 'status-badge--prete';
    }
  }

  function ensureDeliveriesSeeded() {
    var fb = window.OPTIGEST_FIREBASE;
    var data = window.OPTIGEST_DATA;
    if (!fb || !fb.localDb) {
      return (data.DELIVERIES || []).slice();
    }
    var existing = fb.localDb.getAll(fb.COLLECTIONS.DELIVERIES);
    if (!existing || existing.length === 0) {
      fb.localDb.saveAll(fb.COLLECTIONS.DELIVERIES, data.DELIVERIES || [], { localOnly: true });
      return (data.DELIVERIES || []).slice();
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
      fb.localDb.saveAll(fb.COLLECTIONS.CLIENTS, data.CLIENTS || [], { localOnly: true });
      return (data.CLIENTS || []).slice();
    }
    return existing;
  }

  function renderDeliveriesPage(container, state, handlers) {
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

    var allDeliveries = ensureDeliveriesSeeded();
    var allClients = getClientsList();
    var storeDeliveries = allDeliveries.filter(function (d) {
      return state.storeId === 'ALL' || d.store_id === state.storeId;
    });

    var plannedCount = storeDeliveries.filter(function (d) {
      return d.status === 'Planifiée';
    }).length;

    var readyCount = storeDeliveries.filter(function (d) {
      return d.status === 'Prête';
    }).length;

    var deliveredCount = storeDeliveries.filter(function (d) {
      return d.status === 'Livrée';
    }).length;

    var qualityOkCount = storeDeliveries.filter(function (d) {
      return Boolean(d.quality_checked);
    }).length;

    var cf = window.OPTIGEST_CLIENT_FILTER;
    var combinedQuery = (state.searchQuery || '').trim().toLowerCase();
    var filteredDeliveries = storeDeliveries.filter(function (d) {
      var matchStatus = localState.statusFilter === 'Toutes' || d.status === localState.statusFilter;
      var matchClientDate = !cf || cf.matchesRecord(d, localState.selectedClientKey, localState.selectedDateYmd);
      var matchSearch =
        !combinedQuery ||
        String(d.order_ref || '').toLowerCase().indexOf(combinedQuery) !== -1 ||
        String(d.client_name || '').toLowerCase().indexOf(combinedQuery) !== -1 ||
        String(d.equipment_summary || '').toLowerCase().indexOf(combinedQuery) !== -1;
      return matchStatus && matchClientDate && matchSearch;
    });

    var editingItem = localState.editingId
      ? allDeliveries.find(function (d) {
          return d.id === localState.editingId;
        })
      : null;

    var filterButtonsHtml = STATUSES.map(function (st) {
      var cls = localState.statusFilter === st ? ' is-active' : '';
      return (
        '<button type="button" class="filter-pill' +
        cls +
        '" data-del-filter="' +
        escapeHtml(st) +
        '">' +
        escapeHtml(st) +
        '</button>'
      );
    }).join('');

    var rowsHtml = '';
    if (filteredDeliveries.length === 0) {
      rowsHtml =
        '<tr><td colspan="' +
        (state.storeId === 'ALL' ? '9' : '8') +
        '" class="table-empty">Aucune livraison ne correspond aux critères sélectionnés.</td></tr>';
    } else {
      rowsHtml = filteredDeliveries
        .map(function (d) {
          return (
            '<tr>' +
            '<td><span class="data-table__ref">' +
            escapeHtml(d.order_ref) +
            '</span></td>' +
            '<td><span class="data-table__client">' +
            escapeHtml(d.client_name) +
            '</span></td>' +
            '<td>' +
            escapeHtml(d.equipment_summary || '—') +
            '</td>' +
            (state.storeId === 'ALL'
              ? '<td>' + escapeHtml(storeMap[d.store_id] || d.store_id) + '</td>'
              : '') +
            '<td class="tabular-nums">' +
            escapeHtml(formatDateFr(d.scheduled_date)) +
            (d.visit_date ? '<span class="data-table__equip">Passage : ' + escapeHtml(formatDateFr(d.visit_date)) + '</span>' : '') +
            '</td>' +
            '<td>' +
            '<button type="button" class="filter-pill' +
            (d.quality_checked ? ' is-active' : '') +
            '" data-del-qc="' +
            escapeHtml(d.id) +
            '">' +
            (d.quality_checked ? 'Contrôle OK' : 'À contrôler') +
            '</button>' +
            '</td>' +
            '<td><span class="status-badge ' +
            getStatusClass(d.status) +
            '"><span class="status-badge__dot" aria-hidden="true"></span>' +
            escapeHtml(d.status) +
            '</span>' +
            (window.OPTIGEST_COMM
              ? '<div style="margin-top:4px;">' +
                window.OPTIGEST_COMM.renderReminderBadgeHtml(d.order_ref, d.client_name, d.store_id || state.storeId) +
                '</div>'
              : '') +
            '</td>' +
            '<td>' +
            '<div class="table-actions">' +
            (d.status !== 'Livrée'
              ? '<button type="button" class="btn btn--primary btn--sm" data-del-deliver="' +
                escapeHtml(d.id) +
                '">Marquer Livrée</button>'
              : '') +
            '<button type="button" class="btn btn--primary btn--sm" data-del-wa="' +
            escapeHtml(d.id) +
            '">WhatsApp</button>' +
            '<button type="button" class="btn btn--secondary btn--sm" data-del-sms="' +
            escapeHtml(d.id) +
            '">SMS</button>' +
            '<button type="button" class="btn btn--secondary btn--sm" data-del-edit="' +
            escapeHtml(d.id) +
            '">Modifier</button>' +
            '<button type="button" class="btn btn--danger-outline btn--sm" data-del-delete="' +
            escapeHtml(d.id) +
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
        var sel = editingItem && (editingItem.client_id === c.id || editingItem.client_name === c.full_name) ? ' selected' : '';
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
      ? '<div class="modal-backdrop" id="del-modal-backdrop">' +
        '<div class="modal-card" role="dialog" aria-modal="true" aria-labelledby="del-modal-title">' +
        '<div class="modal-card__header">' +
        '<h2 class="modal-card__title" id="del-modal-title">' +
        (editingItem ? 'Modifier la livraison' : 'Planifier une livraison') +
        '</h2>' +
        '<button type="button" class="modal-card__close" id="del-modal-close" aria-label="Fermer">&times;</button>' +
        '</div>' +
        '<form id="del-form" class="modal-form">' +
        '<div class="modal-form__grid">' +
        '<div class="auth-form__field">' +
        '<label for="del-client-id">Client *</label>' +
        '<select id="del-client-id" required>' +
        clientOptionsHtml +
        '</select>' +
        '</div>' +
        '<div class="auth-form__field">' +
        '<label for="del-store">Magasin (store_id)</label>' +
        '<select id="del-store">' +
        storeOptionsHtml +
        '</select>' +
        '</div>' +
        '<div class="auth-form__field">' +
        '<label for="del-order-ref">Réf. commande *</label>' +
        '<input type="text" id="del-order-ref" required placeholder="Ex. CMD-2026-1048" value="' +
        escapeHtml(editingItem ? editingItem.order_ref : '') +
        '">' +
        '</div>' +
        '<div class="auth-form__field">' +
        '<label for="del-date">Date prévue *</label>' +
        '<input type="date" id="del-date" required value="' +
        escapeHtml(editingItem ? editingItem.scheduled_date : todayYmd()) +
        '">' +
        '</div>' +
        '<div class="auth-form__field">' +
        '<label for="del-status">Statut</label>' +
        '<select id="del-status">' +
        statusOptionsHtml +
        '</select>' +
        '</div>' +
        '<div class="auth-form__field">' +
        '<label for="del-qc" style="display:flex;align-items:center;gap:8px;margin-top:24px;cursor:pointer;">' +
        '<input type="checkbox" id="del-qc" style="width:16px;height:16px;" ' +
        (editingItem && editingItem.quality_checked ? 'checked' : '') +
        '>' +
        '<span>Contrôle qualité atelier validé</span>' +
        '</label>' +
        '</div>' +
        '</div>' +
        '<div class="auth-form__field">' +
        '<label for="del-equipment">Équipement à remettre *</label>' +
        '<input type="text" id="del-equipment" required placeholder="Ex. Monture acétate + Verres anti-reflet" value="' +
        escapeHtml(editingItem ? editingItem.equipment_summary : '') +
        '">' +
        '</div>' +
        '<div class="auth-form__field">' +
        '<label for="del-notes">Notes de remise</label>' +
        '<input type="text" id="del-notes" placeholder="Ex. Ajustage branches vérifié" value="' +
        escapeHtml(editingItem ? editingItem.notes || '' : '') +
        '">' +
        '</div>' +
        '<div class="modal-card__footer">' +
        '<button type="button" class="btn btn--secondary" id="del-modal-cancel">Annuler</button>' +
        '<button type="submit" class="btn btn--primary">' +
        (editingItem ? 'Enregistrer les modifications' : 'Planifier la livraison') +
        '</button>' +
        '</div>' +
        '</form>' +
        '</div>' +
        '</div>'
      : '';

    var todayStr = todayYmd();
    var alertDeliveries = storeDeliveries.filter(function (d) {
      return d.status === 'Prête' && Boolean(d.quality_checked) && (!d.scheduled_date || d.scheduled_date <= todayStr);
    });

    var deliveryAlertsHtml =
      '<section class="alerts-box" aria-label="Alertes livraisons prêtes">' +
      '<div class="alerts-box__header">' +
      '<h2 class="alerts-box__title">Alertes Livraisons (' +
      alertDeliveries.length +
      ' équipement(s) prêt(s) à remettre)</h2>' +
      '</div>' +
      (window.OPTIGEST_COMM ? window.OPTIGEST_COMM.renderSenderBarHtml(state.storeId, 'del') : '') +
      (alertDeliveries.length > 0
        ? '<div class="alerts-box__list">' +
          alertDeliveries
            .slice(0, 5)
            .map(function (d) {
              return (
                '<div class="alerts-box__item">' +
                '<div style="display:flex;align-items:center;gap:8px;flex-wrap:wrap;"><strong>' +
                escapeHtml(d.order_ref) +
                ' — ' +
                escapeHtml(d.client_name) +
                '</strong> · Prévue : ' +
                escapeHtml(formatDateFr(d.scheduled_date)) +
                ' · <span class="status-badge status-badge--livree">Contrôle OK</span>' +
                (window.OPTIGEST_COMM
                  ? window.OPTIGEST_COMM.renderReminderBadgeHtml(d.order_ref, d.client_name, d.store_id || state.storeId)
                  : '') +
                '</div>' +
                '<div style="display:flex;gap:6px;">' +
                '<button type="button" class="btn btn--primary btn--sm" data-del-wa="' +
                escapeHtml(d.id) +
                '">WhatsApp</button>' +
                '<button type="button" class="btn btn--secondary btn--sm" data-del-sms="' +
                escapeHtml(d.id) +
                '">SMS</button>' +
                '</div>' +
                '</div>'
              );
            })
            .join('') +
          '</div>'
        : '<div style="font-size:13px;color:var(--color-text-secondary);">Aucune livraison prête en attente de remise actuellement.</div>') +
      '</section>';

    container.innerHTML =
      '<section aria-labelledby="deliveries-heading">' +
      '<div class="page-header">' +
      '<div class="page-header__title-group">' +
      '<div class="page-title-row">' +
      '<h1 class="page-title" id="deliveries-heading">Livraisons</h1>' +
      '</div>' +
      '<p class="page-subtitle">Retraits en magasin, contrôle qualité et remises clients pour <strong>' +
      escapeHtml(activeStore.name) +
      '</strong>.</p>' +
      '</div>' +
      '<div class="quick-actions">' +
      '<button type="button" class="btn btn--primary" id="btn-new-delivery">+ Planifier une livraison</button>' +
      '</div>' +
      '</div>' +
      (window.OPTIGEST_AI_BANNER
        ? window.OPTIGEST_AI_BANNER.renderHtml({
            sheetId: 'deliveries',
            sheetLabel: 'Livraisons',
            storeId: state.storeId
          })
        : '') +
      deliveryAlertsHtml +
      '<div class="kpi-grid kpi-grid--four" aria-label="Indicateurs livraisons">' +
      '<article class="kpi-card kpi-card--warning">' +
      '<div class="kpi-card__top"><span class="kpi-card__label">Planifiées</span></div>' +
      '<div class="kpi-card__value tabular-nums">' +
      plannedCount +
      '</div>' +
      '<div class="kpi-card__meta"><span>En préparation</span><span class="kpi-card__status kpi-card__status--warning">À finaliser</span></div>' +
      '</article>' +
      '<article class="kpi-card kpi-card--primary">' +
      '<div class="kpi-card__top"><span class="kpi-card__label">Prêtes au retrait</span></div>' +
      '<div class="kpi-card__value tabular-nums">' +
      readyCount +
      '</div>' +
      '<div class="kpi-card__meta"><span>En magasin</span><span class="kpi-card__status kpi-card__status--primary">Client à prévenir</span></div>' +
      '</article>' +
      '<article class="kpi-card kpi-card--success">' +
      '<div class="kpi-card__top"><span class="kpi-card__label">Livrées</span></div>' +
      '<div class="kpi-card__value tabular-nums">' +
      deliveredCount +
      '</div>' +
      '<div class="kpi-card__meta"><span>Remises effectuées</span><span class="kpi-card__status kpi-card__status--success">Clôturées</span></div>' +
      '</article>' +
      '<article class="kpi-card kpi-card--accent">' +
      '<div class="kpi-card__top"><span class="kpi-card__label">Contrôle qualité OK</span></div>' +
      '<div class="kpi-card__value tabular-nums">' +
      qualityOkCount +
      ' / ' +
      storeDeliveries.length +
      '</div>' +
      '<div class="kpi-card__meta"><span>Vérification atelier</span><span class="kpi-card__status kpi-card__status--primary">Qualité</span></div>' +
      '</article>' +
      '</div>' +
      '<section class="panel-card" aria-labelledby="del-table-title">' +
      '<div class="panel-card__header">' +
      '<div>' +
      '<h2 class="panel-card__title" id="del-table-title">Planning des livraisons (' +
      filteredDeliveries.length +
      ')</h2>' +
      '<p class="panel-card__subtitle">Validez le contrôle qualité ou marquez une commande comme livrée en 1 clic.</p>' +
      '</div>' +
      '<div class="clients-toolbar">' +
      (cf ? cf.renderFilterControlsHtml('del', state.storeId, localState.selectedClientKey, localState.selectedDateYmd) : '') +
      '</div>' +
      '</div>' +
      '<div class="panel-card__subbar">' +
      '<div class="table-toolbar" role="group" aria-label="Filtrer par statut de livraison">' +
      filterButtonsHtml +
      '</div>' +
      '</div>' +
      '<div class="table-wrap">' +
      '<table class="data-table">' +
      '<thead>' +
      '<tr>' +
      '<th>Commande</th>' +
      '<th>Nom &amp; Prénom</th>' +
      '<th>Équipement</th>' +
      (state.storeId === 'ALL' ? '<th>Magasin</th>' : '') +
      '<th>Date prévue / Passage</th>' +
      '<th>Contrôle qualité</th>' +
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

    var newBtn = container.querySelector('#btn-new-delivery');
    if (newBtn) {
      newBtn.addEventListener('click', function () {
        localState.editingId = null;
        localState.modalOpen = true;
        renderDeliveriesPage(container, state, handlers);
      });
    }

    if (cf) {
      cf.bindFilterControls(container, 'del', localState, function () {
        renderDeliveriesPage(container, state, handlers);
      });
    }

    container.querySelectorAll('[data-del-filter]').forEach(function (btn) {
      btn.addEventListener('click', function () {
        localState.statusFilter = btn.getAttribute('data-del-filter');
        renderDeliveriesPage(container, state, handlers);
      });
    });

    container.querySelectorAll('[data-del-qc]').forEach(function (btn) {
      btn.addEventListener('click', function () {
        var did = btn.getAttribute('data-del-qc');
        var target = allDeliveries.find(function (d) {
          return d.id === did;
        });
        if (!target) {
          return;
        }
        var nextQc = !target.quality_checked;
        fb.localDb.update(fb.COLLECTIONS.DELIVERIES, did, { quality_checked: nextQc }).then(function () {
          if (handlers && handlers.onNotify) {
            handlers.onNotify(target.order_ref + ' : contrôle qualité ' + (nextQc ? 'validé.' : 'retiré.'));
          }
          renderDeliveriesPage(container, state, handlers);
        });
      });
    });

    container.querySelectorAll('[data-del-deliver]').forEach(function (btn) {
      btn.addEventListener('click', function () {
        var did = btn.getAttribute('data-del-deliver');
        var target = allDeliveries.find(function (d) {
          return d.id === did;
        });
        if (!target) {
          return;
        }
        fb.localDb
          .update(fb.COLLECTIONS.DELIVERIES, did, { status: 'Livrée', quality_checked: true })
          .then(function () {
            if (handlers && handlers.onNotify) {
              handlers.onNotify('Livraison ' + target.order_ref + ' marquée comme Livrée.');
            }
            renderDeliveriesPage(container, state, handlers);
          });
      });
    });

    container.querySelectorAll('[data-del-edit]').forEach(function (btn) {
      btn.addEventListener('click', function () {
        localState.editingId = btn.getAttribute('data-del-edit');
        localState.modalOpen = true;
        renderDeliveriesPage(container, state, handlers);
      });
    });

    container.querySelectorAll('[data-del-delete]').forEach(function (btn) {
      btn.addEventListener('click', function () {
        var did = btn.getAttribute('data-del-delete');
        var target = allDeliveries.find(function (d) {
          return d.id === did;
        });
        var label = target ? target.order_ref : did;
        if (window.confirm('Supprimer la livraison « ' + label + ' » du stockage local ?')) {
          fb.localDb.remove(fb.COLLECTIONS.DELIVERIES, did).then(function () {
            if (handlers && handlers.onNotify) {
              handlers.onNotify('Livraison « ' + label + ' » supprimée.');
            }
            renderDeliveriesPage(container, state, handlers);
          });
        }
      });
    });

    if (localState.modalOpen) {
      var closeModal = function () {
        localState.modalOpen = false;
        localState.editingId = null;
        renderDeliveriesPage(container, state, handlers);
      };

      var closeBtn = container.querySelector('#del-modal-close');
      var cancelBtn = container.querySelector('#del-modal-cancel');
      var backdrop = container.querySelector('#del-modal-backdrop');
      if (closeBtn) closeBtn.addEventListener('click', closeModal);
      if (cancelBtn) cancelBtn.addEventListener('click', closeModal);
      if (backdrop) {
        backdrop.addEventListener('click', function (e) {
          if (e.target === backdrop) {
            closeModal();
          }
        });
      }

      var form = container.querySelector('#del-form');
      if (form) {
        form.addEventListener('submit', function (e) {
          e.preventDefault();
          var clientId = container.querySelector('#del-client-id').value;
          var clientObj = allClients.find(function (c) {
            return c.id === clientId;
          });

          var payload = {
            client_id: clientId,
            client_name: clientObj ? clientObj.full_name : 'Client',
            store_id: container.querySelector('#del-store').value,
            order_ref: container.querySelector('#del-order-ref').value.trim().toUpperCase(),
            scheduled_date: container.querySelector('#del-date').value || todayYmd(),
            status: container.querySelector('#del-status').value,
            quality_checked: container.querySelector('#del-qc').checked,
            equipment_summary: container.querySelector('#del-equipment').value.trim(),
            notes: container.querySelector('#del-notes').value.trim()
          };

          if (localState.editingId) {
            fb.localDb.update(fb.COLLECTIONS.DELIVERIES, localState.editingId, payload).then(function () {
              localState.modalOpen = false;
              localState.editingId = null;
              if (handlers && handlers.onNotify) {
                handlers.onNotify('Livraison « ' + payload.order_ref + ' » mise à jour.');
              }
              renderDeliveriesPage(container, state, handlers);
            });
          } else {
            fb.localDb.create(fb.COLLECTIONS.DELIVERIES, payload).then(function () {
              localState.modalOpen = false;
              if (handlers && handlers.onNotify) {
                handlers.onNotify('Livraison « ' + payload.order_ref + ' » planifiée.');
              }
              renderDeliveriesPage(container, state, handlers);
            });
          }
        });
      }
    }

    function sendDeliveryComm(id, channel) {
      var del = storeDeliveries.find(function (x) {
        return x.id === id;
      });
      if (!del || !window.OPTIGEST_COMM) return;
      var msg =
        'Bonjour ' +
        del.client_name +
        ', votre équipement est prêt au magasin (' +
        del.order_ref +
        '). Vous pouvez passer le retirer quand vous le souhaitez.';
      var payload = {
        storeId: del.store_id || state.storeId,
        tenantId: state.tenantId,
        clientId: del.client_id || '',
        clientName: del.client_name || 'Client',
        visitDate: del.visit_date || del.scheduled_date || '',
        orderRef: del.order_ref || 'LIV',
        reminderType: 'Livraison prête',
        message: msg,
        onNotify: function (m) {
          if (handlers && handlers.onNotify) handlers.onNotify(m);
        },
        onDone: function () {
          renderDeliveriesPage(container, state, handlers);
        }
      };
      if (channel === 'wa') window.OPTIGEST_COMM.sendWhatsApp(payload);
      else window.OPTIGEST_COMM.sendSms(payload);
    }

    if (window.OPTIGEST_COMM && window.OPTIGEST_COMM.bindSenderBarEvents) {
      window.OPTIGEST_COMM.bindSenderBarEvents(
        container,
        state.storeId,
        'del',
        handlers && handlers.onNotify,
        function () {
          renderDeliveriesPage(container, state, handlers);
        }
      );
    }

    container.querySelectorAll('[data-del-wa]').forEach(function (btn) {
      btn.addEventListener('click', function () {
        sendDeliveryComm(btn.getAttribute('data-del-wa'), 'wa');
      });
    });

    container.querySelectorAll('[data-del-sms]').forEach(function (btn) {
      btn.addEventListener('click', function () {
        sendDeliveryComm(btn.getAttribute('data-del-sms'), 'sms');
      });
    });

    if (window.OPTIGEST_AI_BANNER) {
      window.OPTIGEST_AI_BANNER.bindEvents(container, {
        sheetId: 'deliveries',
        sheetLabel: 'Livraisons',
        storeId: state.storeId,
        tenantId: state.tenantId,
        onRerender: function () {
          renderDeliveriesPage(container, state, handlers);
        },
        onNotify: function (msg) {
          if (handlers && handlers.onNotify) handlers.onNotify(msg);
        },
        getDefaultTarget: function () {
          var first = alertDeliveries[0] || storeDeliveries[0] || {};
          return {
            clientId: first.client_id || '',
            clientName: first.client_name || 'Client',
            orderRef: first.order_ref || 'LIV'
          };
        },
        getContextSummary: function () {
          return JSON.stringify(
            storeDeliveries.slice(0, 20).map(function (d) {
              return { order_ref: d.order_ref, client: d.client_name, status: d.status, scheduled_date: d.scheduled_date, quality_checked: d.quality_checked };
            })
          );
        }
      });
    }
  }

  window.OPTIGEST_PAGES = window.OPTIGEST_PAGES || {};
  window.OPTIGEST_PAGES.renderDeliveriesPage = renderDeliveriesPage;
})();
