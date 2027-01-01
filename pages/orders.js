/* ==========================================================================
   OPTIGEST v3.0 — Commandes
   Création et suivi de bout en bout des commandes optiques en MAD.
   Synchronisé avec Prescriptions et équipé de listes déroulantes identiques
   (monture, verres, verrier, gamme, statut) pour faciliter la saisie.
   ========================================================================== */

(function () {
  'use strict';

  var STATUSES = [
    'Toutes',
    'En attente',
    'Commandée au laboratoire',
    'En cours de montage',
    'Prête en magasin',
    'Livrée',
    'Avance payée',
    'En atelier',
    'Prête'
  ];

  var ORDER_FORM_STATUSES = [
    'En attente',
    'Commandée au laboratoire',
    'En cours de montage',
    'Prête en magasin',
    'Livrée',
    'Avance payée',
    'En atelier',
    'Prête'
  ];

  var FRAME_BRAND_OPTIONS = [
    'Ray-Ban', 'Emporio Armani', 'Ralph Lauren', 'Carrera', 'Police',
    'Polaroid', 'Gucci', 'Dolce & Gabbana', 'Marc Jacobs', 'Hugo Boss',
    'Guess', 'Etnia Barcelona', 'Götti', 'Lunor', 'Jacques Durand',
    'Clément Lunetier', 'Oliver Goldsmith', 'Julbo', 'Maui Jim',
    'Vuarnet', 'Randolph', 'Autre'
  ];

  var FRAME_MATERIAL_OPTIONS = [
    'Acétate', 'Métal', 'Titane', 'Injecté', 'Combinée (Acétate/Métal)', 'Bois / Corne'
  ];

  var FRAME_MOUNT_TYPE_OPTIONS = ['Cerclé', 'Demi-cerclé (Nylor)', 'Percé'];

  var LENS_TYPE_OPTIONS = [
    'Unifocal loin', 'Unifocal près', 'Progressif', 'Dégressif / Bureau',
    'Freination myopie', 'Solaire à la vue', 'Plan (sans correction)'
  ];

  var LENS_MATERIAL_OPTIONS = [
    'Organique 1.5', 'Organique 1.6', 'Organique 1.67', 'Organique 1.74', 'Polycarbonate', 'Minéral'
  ];

  var LENS_BRAND_OPTIONS = [
    'Essilor', 'Zeiss', 'Hoya', 'Rodenstock', 'Nikon', 'Seiko',
    'Novacel', 'Optiswiss', 'Kodak', 'Indo', 'Shamir', 'Autre'
  ];

  var ALL_LENS_RANGES = [
    'Varilux', 'Eyezen', 'Crizal', 'Stellest', 'Transitions', 'SmartLife',
    'DriveSafe', 'MyoCare', 'DuraVision', 'Hoyalux iD', 'MiYOSMART',
    'Hi-Vision', 'Sensity', 'B.I.G. EXACT', 'SRC', 'Volcane',
    'Leica Eyecare', 'SWISSVARIO', 'NEARIS', 'SMYLE', 'Autre'
  ];

  var LENS_RANGES_BY_BRAND = {
    Essilor: ['Varilux', 'Eyezen', 'Crizal', 'Stellest', 'Transitions', 'Autre'],
    Zeiss: ['SmartLife', 'DriveSafe', 'MyoCare', 'DuraVision', 'Autre'],
    Hoya: ['Hoyalux iD', 'MiYOSMART', 'Hi-Vision', 'Sensity', 'Autre'],
    Rodenstock: ['B.I.G. EXACT', 'Autre'],
    Nikon: ['Transitions', 'Autre'],
    Seiko: ['SRC', 'Autre'],
    Novacel: ['Volcane', 'Leica Eyecare', 'Autre'],
    Optiswiss: ['SWISSVARIO', 'Autre'],
    Kodak: ['Transitions', 'Autre'],
    Indo: ['NEARIS', 'SMYLE', 'Autre'],
    Shamir: ['Autre'],
    Autre: ALL_LENS_RANGES
  };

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
    if (ymd.indexOf('/') !== -1) return ymd;
    return ymd.slice(8, 10) + '/' + ymd.slice(5, 7) + '/' + ymd.slice(0, 4);
  }

  function todayFr() {
    var d = new Date();
    var y = d.getFullYear();
    var m = String(d.getMonth() + 1).padStart(2, '0');
    var day = String(d.getDate()).padStart(2, '0');
    return day + '/' + m + '/' + y;
  }

  function buildOptionsHtml(list, selectedValue, placeholder) {
    var html = '';
    if (placeholder != null) {
      html += '<option value="">' + escapeHtml(placeholder) + '</option>';
    }
    var found = false;
    list.forEach(function (opt) {
      var sel = String(opt) === String(selectedValue || '') ? ' selected' : '';
      if (sel) found = true;
      html += '<option value="' + escapeHtml(opt) + '"' + sel + '>' + escapeHtml(opt) + '</option>';
    });
    if (selectedValue && !found) {
      html += '<option value="' + escapeHtml(selectedValue) + '" selected>' + escapeHtml(selectedValue) + '</option>';
    }
    return html;
  }

  function getStatusClass(status) {
    switch (status) {
      case 'Livrée':
        return 'status-badge--livree';
      case 'Prête':
      case 'Prête en magasin':
        return 'status-badge--prete';
      case 'En atelier':
      case 'En cours de montage':
      case 'Commandée au laboratoire':
        return 'status-badge--atelier';
      case 'Avance payée':
      case 'En attente':
        return 'status-badge--acompte';
      default:
        return 'status-badge--prete';
    }
  }

  function getNextStatus(current) {
    switch (current) {
      case 'En attente':
        return 'Commandée au laboratoire';
      case 'Commandée au laboratoire':
        return 'En cours de montage';
      case 'En cours de montage':
        return 'Prête en magasin';
      case 'Prête en magasin':
        return 'Livrée';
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
    var dCmd = o.datePrevueCommande || o.order_date || '';
    return {
      id: o.id || 'ord_' + String(idx + 1).padStart(3, '0'),
      prescription_id: o.prescription_id || '',
      source: 'orders',
      tenant_id: o.tenant_id || 'demo-tenant',
      store_id: o.store_id || o.storeId || 'MAG-A',
      storeName: o.storeName || o.store_id || o.storeId || 'Magasin A',
      ref: o.ref || o.order_ref || 'CMD-2026-' + (1050 + idx),
      client_id: o.client_id || '',
      client: o.client || o.client_name || 'Client',
      phone: o.phone || '',
      visit_date: o.visit_date || '',
      equipment: o.equipment || o.equipment_summary || '',
      frame_brand: o.frame_brand || '',
      frame_model_ref: o.frame_model_ref || '',
      frame_origin: o.frame_origin || '',
      frame_material: o.frame_material || '',
      frame_mount_type: o.frame_mount_type || '',
      lens_type: o.lens_type || '',
      lens_material: o.lens_material || '',
      lens_brand: o.lens_brand || '',
      lens_range: o.lens_range || '',
      totalMad: total,
      paidMad: paid,
      dueMad: due,
      dueState: due <= 0 ? 'zero' : isBlocked ? 'blocked' : 'pending',
      date: dCmd ? formatDateFr(dCmd) : o.date || todayFr(),
      order_date: dCmd,
      datePrevueCommande: dCmd,
      datePrevueLivraison: o.datePrevueLivraison || '',
      datePrevuePaiement: o.datePrevuePaiement || '',
      confirmed_available_at: o.confirmed_available_at || null,
      stock_decremented: Boolean(o.stock_decremented),
      status: o.status || 'En attente'
    };
  }

  function formatEquipmentFromParts(parts) {
    var framePart = [parts.frame_brand, parts.frame_material, parts.frame_mount_type].filter(Boolean).join(' · ');
    var lensPart = [parts.lens_type, parts.lens_material, parts.lens_brand, parts.lens_range].filter(Boolean).join(' · ');
    if (framePart && lensPart) return 'Monture: ' + framePart + ' | Verres: ' + lensPart;
    if (framePart) return 'Monture: ' + framePart;
    if (lensPart) return 'Verres: ' + lensPart;
    return '';
  }

  function ensureOrdersSeeded() {
    var fb = window.OPTIGEST_FIREBASE;
    var data = window.OPTIGEST_DATA;
    if (!fb || !fb.localDb) {
      return (data.ORDERS || []).map(normalizeOrder);
    }
    return fb.localDb
      .seedIfEmpty(fb.COLLECTIONS.ORDERS, (data.ORDERS || []).map(normalizeOrder))
      .map(normalizeOrder);
  }

  function getPrescriptionOrders() {
    var fb = window.OPTIGEST_FIREBASE;
    var data = window.OPTIGEST_DATA;
    var raw = fb && fb.localDb ? fb.localDb.getAll(fb.COLLECTIONS.PRESCRIPTIONS) : (data.PRESCRIPTIONS || []);
    return (raw || [])
      .filter(function (p) {
        if (!p || !(Number(p.total_ttc || 0) > 0 || p.frame_brand || p.lens_type)) {
          return false;
        }
        if (fb && typeof fb.getCollectionClearedAt === 'function') {
          var clearedAt = fb.getCollectionClearedAt(p.store_id || 'MAG-A', fb.COLLECTIONS.ORDERS);
          if (clearedAt) {
            var pTs = String(p.updated_at || p.created_at || '');
            if (!pTs || pTs <= clearedAt) {
              return false;
            }
          }
        }
        return true;
      })
      .map(function (p) {
        var total = Number(p.total_ttc || 0);
        var paid = Number(p.advance_paid || 0);
        var due = Number(p.balance_due != null ? p.balance_due : Math.max(0, total - paid));
        var wfCmd = (p.workflowStatus && p.workflowStatus.commande) || {};
        var dCmd = p.datePrevueCommande || wfCmd.datePrevue || p.order_date || p.visit_date || p.prescription_date || '';
        return {
          id: p.id,
          prescription_id: p.id,
          source: 'prescriptions',
          tenant_id: p.tenant_id || 'demo-tenant',
          store_id: p.store_id || 'MAG-A',
          storeName: p.store_id || 'MAG-A',
          ref: 'PRS-' + String(p.id || '').slice(-6).toUpperCase(),
          client_id: p.client_id || '',
          client: p.client_name || 'Client',
          phone: p.phone || '',
          visit_date: p.visit_date || '',
          equipment: formatEquipmentFromParts(p) || 'Équipement prescription',
          frame_brand: p.frame_brand || '',
          frame_model_ref: p.frame_model_ref || '',
          frame_origin: p.frame_origin || '',
          frame_material: p.frame_material || '',
          frame_mount_type: p.frame_mount_type || '',
          lens_type: p.lens_type || '',
          lens_material: p.lens_material || '',
          lens_brand: p.lens_brand || '',
          lens_range: p.lens_range || '',
          totalMad: total,
          paidMad: paid,
          dueMad: due,
          dueState: due <= 0 ? 'zero' : 'pending',
          date: formatDateFr(dCmd),
          order_date: dCmd,
          datePrevueCommande: dCmd,
          datePrevueLivraison: p.datePrevueLivraison || p.estimated_delivery_date || '',
          datePrevuePaiement: p.datePrevuePaiement || '',
          confirmed_available_at: wfCmd.confirmedAvailableAt || null,
          stock_decremented: Boolean(wfCmd.stockDecremented),
          status: wfCmd.status || p.order_status || 'En attente'
        };
      });
  }

  function getClientsList() {
    var fb = window.OPTIGEST_FIREBASE;
    var data = window.OPTIGEST_DATA;
    if (!fb || !fb.localDb) {
      return (data.CLIENTS || []).slice();
    }
    return fb.localDb.seedIfEmpty(fb.COLLECTIONS.CLIENTS, data.CLIENTS || []);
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

    var manualOrders = ensureOrdersSeeded();
    var linkedPrsIds = {};
    manualOrders.forEach(function (o) {
      if (o.prescription_id) linkedPrsIds[o.prescription_id] = true;
    });
    var prsOrders = getPrescriptionOrders().filter(function (p) {
      return !linkedPrsIds[p.id];
    });
    var allOrders = prsOrders.concat(manualOrders);
    var allClients = getClientsList();

    var storeOrders = allOrders.filter(function (o) {
      return state.storeId === 'ALL' || o.store_id === state.storeId;
    });

    var workshopCount = storeOrders.filter(function (o) {
      return (
        o.status === 'En atelier' ||
        o.status === 'Avance payée' ||
        o.status === 'En attente' ||
        o.status === 'Commandée au laboratoire' ||
        o.status === 'En cours de montage'
      );
    }).length;

    var readyCount = storeOrders.filter(function (o) {
      return o.status === 'Prête' || o.status === 'Prête en magasin';
    }).length;

    var totalAmountMad = storeOrders.reduce(function (sum, o) {
      return sum + Number(o.totalMad || 0);
    }, 0);

    var cf = window.OPTIGEST_CLIENT_FILTER;
    var combinedQuery = (state.searchQuery || '').trim().toLowerCase();
    var filteredOrders = storeOrders.filter(function (o) {
      var matchStatus = localState.statusFilter === 'Toutes' || o.status === localState.statusFilter;
      var matchClientDate = !cf || cf.matchesRecord(o, localState.selectedClientKey, localState.selectedDateYmd);
      var matchSearch =
        !combinedQuery ||
        String(o.ref || '').toLowerCase().indexOf(combinedQuery) !== -1 ||
        String(o.client || '').toLowerCase().indexOf(combinedQuery) !== -1 ||
        String(o.equipment || '').toLowerCase().indexOf(combinedQuery) !== -1 ||
        String(o.status || '').toLowerCase().indexOf(combinedQuery) !== -1;
      return matchStatus && matchClientDate && matchSearch;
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
        (state.storeId === 'ALL' ? '9' : '8') +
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
            '<td><span class="data-table__client">' +
            escapeHtml(o.client) +
            '</span></td>' +
            '<td>' +
            escapeHtml(o.equipment || '—') +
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
            (window.OPTIGEST_COMM && window.OPTIGEST_COMM.renderDelayBadgeHtml
              ? '<div style="margin-top:4px;">' +
                window.OPTIGEST_COMM.renderDelayBadgeHtml(
                  o.datePrevueCommande || o.order_date,
                  o.status === 'Disponible' || o.status === 'Prête' || o.status === 'Prête en magasin' || o.status === 'Livrée',
                  o.status === 'Livrée' ? 'Livrée' : 'Disponible'
                ) +
                '</div>'
              : '') +
            '</td>' +
            '<td><span class="status-badge ' +
            getStatusClass(o.status) +
            '"><span class="status-badge__dot" aria-hidden="true"></span>' +
            escapeHtml(o.status) +
            '</span>' +
            (o.stock_decremented
              ? '<div style="margin-top:3px;font-size:11px;color:#15803D;font-weight:600;">Stock décrémenté</div>'
              : '') +
            (window.OPTIGEST_COMM
              ? '<div style="margin-top:4px;">' +
                window.OPTIGEST_COMM.renderReminderBadgeHtml(o.ref, o.client, o.store_id || state.storeId) +
                '</div>'
              : '') +
            '</td>' +
            '<td>' +
            '<div class="table-actions">' +
            (o.status !== 'Prête' && o.status !== 'Prête en magasin' && o.status !== 'Disponible' && o.status !== 'Livrée'
              ? '<button type="button" class="btn btn--primary btn--sm" data-ord-confirm-avail="' +
                escapeHtml(o.id) +
                '" data-ord-source="' +
                escapeHtml(o.source) +
                '">Confirmer disponibilité</button>'
              : nextStatus
              ? '<button type="button" class="btn btn--primary btn--sm" data-ord-advance="' +
                escapeHtml(o.id) +
                '" data-ord-source="' +
                escapeHtml(o.source) +
                '">&rarr; ' +
                escapeHtml(nextStatus) +
                '</button>'
              : '') +
            '<button type="button" class="btn btn--primary btn--sm" data-ord-wa="' +
            escapeHtml(o.id) +
            '">WhatsApp</button>' +
            '<button type="button" class="btn btn--secondary btn--sm" data-ord-sms="' +
            escapeHtml(o.id) +
            '">SMS</button>' +
            (o.source === 'orders'
              ? '<button type="button" class="btn btn--secondary btn--sm" data-ord-edit="' +
                escapeHtml(o.id) +
                '">Modifier</button>' +
                '<button type="button" class="btn btn--secondary btn--sm" data-ord-delete="' +
                escapeHtml(o.id) +
                '">Supprimer</button>'
              : '') +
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

    var statusOptionsHtml = ORDER_FORM_STATUSES.map(function (st) {
      var sel = editingItem && editingItem.status === st ? ' selected' : '';
      return '<option value="' + escapeHtml(st) + '"' + sel + '>' + escapeHtml(st) + '</option>';
    }).join('');

    var curLensBrand = editingItem ? editingItem.lens_brand || '' : '';
    var curLensRanges = LENS_RANGES_BY_BRAND[curLensBrand] || ALL_LENS_RANGES;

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
        '<label for="ord-frame-brand">Marque de monture</label>' +
        '<select id="ord-frame-brand">' +
        buildOptionsHtml(FRAME_BRAND_OPTIONS, editingItem ? editingItem.frame_brand : '', '-- Sélectionner --') +
        '</select>' +
        '</div>' +
        '<div class="auth-form__field">' +
        '<label for="ord-frame-material">Matière monture</label>' +
        '<select id="ord-frame-material">' +
        buildOptionsHtml(FRAME_MATERIAL_OPTIONS, editingItem ? editingItem.frame_material : '', '-- Sélectionner --') +
        '</select>' +
        '</div>' +
        '<div class="auth-form__field">' +
        '<label for="ord-frame-mount">Type de montage</label>' +
        '<select id="ord-frame-mount">' +
        buildOptionsHtml(FRAME_MOUNT_TYPE_OPTIONS, editingItem ? editingItem.frame_mount_type : '', '-- Sélectionner --') +
        '</select>' +
        '</div>' +
        '<div class="auth-form__field">' +
        '<label for="ord-lens-type">Type de verre</label>' +
        '<select id="ord-lens-type">' +
        buildOptionsHtml(LENS_TYPE_OPTIONS, editingItem ? editingItem.lens_type : '', '-- Sélectionner --') +
        '</select>' +
        '</div>' +
        '<div class="auth-form__field">' +
        '<label for="ord-lens-material">Matière et indice verre</label>' +
        '<select id="ord-lens-material">' +
        buildOptionsHtml(LENS_MATERIAL_OPTIONS, editingItem ? editingItem.lens_material : '', '-- Sélectionner --') +
        '</select>' +
        '</div>' +
        '<div class="auth-form__field">' +
        '<label for="ord-lens-brand">Marque du verre / Verrier</label>' +
        '<select id="ord-lens-brand">' +
        buildOptionsHtml(LENS_BRAND_OPTIONS, curLensBrand, '-- Sélectionner --') +
        '</select>' +
        '</div>' +
        '<div class="auth-form__field">' +
        '<label for="ord-lens-range">Gamme du verre</label>' +
        '<select id="ord-lens-range">' +
        buildOptionsHtml(curLensRanges, editingItem ? editingItem.lens_range : '', '-- Sélectionner --') +
        '</select>' +
        '</div>' +
        '<div class="auth-form__field">' +
        '<label for="ord-status">Statut</label>' +
        '<select id="ord-status">' +
        statusOptionsHtml +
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
        '</div>' +
        '<div class="auth-form__field">' +
        '<label for="ord-equipment">Résumé équipement (auto-complété ou personnalisé)</label>' +
        '<input type="text" id="ord-equipment" placeholder="Sélectionnez les listes ci-dessus ou précisez..." value="' +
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

    var alertOrders = storeOrders.filter(function (o) {
      return o.status === 'Prête' || o.status === 'Prête en magasin' || o.dueState === 'blocked';
    });

    var orderAlertsHtml =
      '<section class="alerts-box" aria-label="Alertes commandes">' +
      '<div class="alerts-box__header">' +
      '<h2 class="alerts-box__title">Alertes Commandes (' +
      alertOrders.length +
      ' dossier(s) à relancer)</h2>' +
      '</div>' +
      (window.OPTIGEST_COMM ? window.OPTIGEST_COMM.renderSenderBarHtml(state.storeId, 'ord') : '') +
      (alertOrders.length > 0
        ? '<div class="alerts-box__list">' +
          alertOrders
            .slice(0, 5)
            .map(function (o) {
              var isReady = o.status === 'Prête' || o.status === 'Prête en magasin';
              return (
                '<div class="alerts-box__item">' +
                '<div style="display:flex;align-items:center;gap:8px;flex-wrap:wrap;"><strong>' +
                escapeHtml(o.ref) +
                ' — ' +
                escapeHtml(o.client) +
                '</strong> · ' +
                (isReady
                  ? '<span class="status-badge status-badge--prete">Prête non retirée</span>'
                  : '<span class="status-badge status-badge--bloquee">Bloqué · Reste ' +
                    escapeHtml(data.formatMad(o.dueMad)) +
                    '</span>') +
                (window.OPTIGEST_COMM
                  ? window.OPTIGEST_COMM.renderReminderBadgeHtml(o.ref, o.client, o.store_id || state.storeId)
                  : '') +
                '</div>' +
                '<div style="display:flex;gap:6px;">' +
                '<button type="button" class="btn btn--primary btn--sm" data-ord-wa="' +
                escapeHtml(o.id) +
                '">WhatsApp</button>' +
                '<button type="button" class="btn btn--secondary btn--sm" data-ord-sms="' +
                escapeHtml(o.id) +
                '">SMS</button>' +
                '</div>' +
                '</div>'
              );
            })
            .join('') +
          '</div>'
        : '<div style="font-size:13px;color:var(--color-text-secondary);">Aucune commande prête non retirée ou bloquée actuellement.</div>') +
      '</section>';

    container.innerHTML =
      '<section aria-labelledby="orders-heading">' +
      '<div class="page-header">' +
      '<div class="page-header__title-group">' +
      '<div class="page-title-row">' +
      '<h1 class="page-title" id="orders-heading">Commandes</h1>' +
      '</div>' +
      '<p class="page-subtitle">Suivi des commandes (synchronisé avec Prescriptions, listes harmonisées) pour <strong>' +
      escapeHtml(activeStore.name) +
      '</strong> (devise MAD).</p>' +
      '</div>' +
      '<div class="quick-actions">' +
      '<button type="button" class="btn btn--primary" id="btn-new-order">+ Nouvelle commande</button>' +
      '</div>' +
      '</div>' +
      (window.OPTIGEST_AI_BANNER
        ? window.OPTIGEST_AI_BANNER.renderHtml({
            sheetId: 'orders',
            sheetLabel: 'Commandes',
            storeId: state.storeId
          })
        : '') +
      orderAlertsHtml +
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
      '<div class="kpi-card__top"><span class="kpi-card__label">En atelier / Labo</span></div>' +
      '<div class="kpi-card__value tabular-nums">' +
      workshopCount +
      '</div>' +
      '<div class="kpi-card__meta"><span>Montage &amp; préparation</span><span class="kpi-card__status kpi-card__status--warning">En cours</span></div>' +
      '</article>' +
      '<article class="kpi-card kpi-card--primary">' +
      '<div class="kpi-card__top"><span class="kpi-card__label">Prêtes en magasin</span></div>' +
      '<div class="kpi-card__value tabular-nums">' +
      readyCount +
      '</div>' +
      '<div class="kpi-card__meta"><span>Contrôle validé</span><span class="kpi-card__status kpi-card__status--primary">Retrait client</span></div>' +
      '</article>' +
      '<article class="kpi-card kpi-card--success">' +
      '<div class="kpi-card__top"><span class="kpi-card__label">Volume commandes</span></div>' +
      '<div class="kpi-card__value tabular-nums">' +
      escapeHtml(data.formatMad(totalAmountMad)) +
      '</div>' +
      '<div class="kpi-card__meta"><span>Total engagé</span><span class="kpi-card__status kpi-card__status--success">MAD</span></div>' +
      '</article>' +
      '</div>' +
      '<section class="panel-card" aria-labelledby="ord-table-title">' +
      '<div class="panel-card__header">' +
      '<div>' +
      '<h2 class="panel-card__title" id="ord-table-title">Liste des commandes (' +
      filteredOrders.length +
      ')</h2>' +
      '<p class="panel-card__subtitle">Faites évoluer le statut des dossiers en un clic ou filtrez par étape.</p>' +
      '</div>' +
      '<div class="clients-toolbar">' +
      (cf ? cf.renderFilterControlsHtml('ord', state.storeId, localState.selectedClientKey, localState.selectedDateYmd) : '') +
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
      '<th>Nom &amp; Prénom</th>' +
      '<th>Équipement</th>' +
      (state.storeId === 'ALL' ? '<th>Magasin</th>' : '') +
      '<th>Total</th>' +
      '<th>Reste dû</th>' +
      '<th>Date de passage</th>' +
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

    if (cf) {
      cf.bindFilterControls(container, 'ord', localState, function () {
        renderOrdersPage(container, state, handlers);
      });
    }

    container.querySelectorAll('[data-ord-filter]').forEach(function (btn) {
      btn.addEventListener('click', function () {
        localState.statusFilter = btn.getAttribute('data-ord-filter');
        renderOrdersPage(container, state, handlers);
      });
    });

    container.querySelectorAll('[data-ord-confirm-avail]').forEach(function (btn) {
      btn.addEventListener('click', function () {
        if (btn.disabled) return;
        btn.disabled = true;
        var oid = btn.getAttribute('data-ord-confirm-avail');
        var src = btn.getAttribute('data-ord-source');
        var item = allOrders.find(function (o) {
          return o.id === oid;
        });
        if (!item) {
          btn.disabled = false;
          return;
        }
        var nowIso = new Date().toISOString();
        var prsId = item.prescription_id || (src === 'prescriptions' ? oid : '');
        var stockPromise =
          typeof fb.decrementStockForPrescription === 'function'
            ? fb.decrementStockForPrescription(item, 'commande', item.store_id)
            : Promise.resolve({ summary: '' });

        stockPromise.then(function (stockRes) {
          var pOrder =
            src === 'prescriptions'
              ? Promise.resolve()
              : fb.localDb.update(fb.COLLECTIONS.ORDERS, oid, {
                  status: 'Prête en magasin',
                  confirmed_available_at: nowIso,
                  stock_decremented: true
                });
          var pWfCmd =
            prsId && typeof fb.updatePrescriptionWorkflow === 'function'
              ? fb.updatePrescriptionWorkflow(prsId, 'commande', {
                  status: 'Prête en magasin',
                  confirmedAvailableAt: nowIso,
                  stockDecremented: true
                })
              : Promise.resolve();
          var pWfLiv =
            prsId && typeof fb.updatePrescriptionWorkflow === 'function'
              ? fb.updatePrescriptionWorkflow(prsId, 'livraison', {
                  status: 'Prête',
                  qualityChecked: true
                })
              : Promise.resolve();

          // Mettre la livraison liée au statut Prête sans écraser Prescriptions
          var allDels = fb.localDb.getAll(fb.COLLECTIONS.DELIVERIES) || [];
          var linkedDel = allDels.find(function (d) {
            return d && ((prsId && d.prescription_id === prsId) || (item.ref && d.order_ref === item.ref));
          });
          var pDel = linkedDel
            ? fb.localDb.update(fb.COLLECTIONS.DELIVERIES, linkedDel.id, {
                status: 'Prête',
                quality_checked: true,
                stock_decremented: true
              })
            : Promise.resolve();

          return Promise.all([pOrder, pWfCmd, pWfLiv, pDel]).then(function () {
            if (handlers && handlers.onNotify) {
              var msg = 'Disponibilité confirmée pour ' + item.ref + ' (Prête en magasin).';
              if (stockRes && stockRes.summary) {
                msg += ' ' + stockRes.summary;
              }
              handlers.onNotify(msg);
            }
            renderOrdersPage(container, state, handlers);
          });
        });
      });
    });

    container.querySelectorAll('[data-ord-advance]').forEach(function (btn) {
      btn.addEventListener('click', function () {
        if (btn.disabled) return;
        btn.disabled = true;
        var oid = btn.getAttribute('data-ord-advance');
        var src = btn.getAttribute('data-ord-source');
        var item = allOrders.find(function (o) {
          return o.id === oid;
        });
        if (!item) {
          btn.disabled = false;
          return;
        }
        var next = getNextStatus(item.status);
        if (!next) {
          btn.disabled = false;
          return;
        }
        var prsId = item.prescription_id || (src === 'prescriptions' ? oid : '');
        var shouldDecrement = next === 'Prête' || next === 'Prête en magasin' || next === 'Livrée';
        var stockPromise =
          shouldDecrement && typeof fb.decrementStockForPrescription === 'function'
            ? fb.decrementStockForPrescription(item, next === 'Livrée' ? 'livraison' : 'commande', item.store_id)
            : Promise.resolve({ summary: '' });

        stockPromise.then(function (stockRes) {
          var pMain =
            src === 'prescriptions'
              ? Promise.resolve()
              : fb.localDb.update(fb.COLLECTIONS.ORDERS, oid, {
                  status: next,
                  stock_decremented: Boolean(item.stock_decremented || shouldDecrement)
                });
          var pWf =
            prsId && typeof fb.updatePrescriptionWorkflow === 'function'
              ? fb.updatePrescriptionWorkflow(prsId, 'commande', {
                  status: next,
                  stockDecremented: Boolean(item.stock_decremented || shouldDecrement)
                })
              : Promise.resolve();
          var pWfLiv =
            prsId && next === 'Livrée' && typeof fb.updatePrescriptionWorkflow === 'function'
              ? fb.updatePrescriptionWorkflow(prsId, 'livraison', {
                  status: 'Livrée',
                  qualityChecked: true,
                  confirmedDeliveredAt: new Date().toISOString()
                })
              : Promise.resolve();

          return Promise.all([pMain, pWf, pWfLiv]).then(function () {
            if (handlers && handlers.onNotify) {
              var msg = 'Commande ' + item.ref + ' passée au statut « ' + next + ' ».';
              if (stockRes && stockRes.summary && !stockRes.alreadyDecremented) {
                msg += ' ' + stockRes.summary;
              }
              handlers.onNotify(msg);
            }
            renderOrdersPage(container, state, handlers);
          });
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
        if (window.confirm('Supprimer la commande « ' + label + ' » ?')) {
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

      var lensBrandEl = container.querySelector('#ord-lens-brand');
      var lensRangeEl = container.querySelector('#ord-lens-range');
      var equipInput = container.querySelector('#ord-equipment');

      function syncEquipPreview() {
        if (!equipInput) return;
        var summary = formatEquipmentFromParts({
          frame_brand: (container.querySelector('#ord-frame-brand') || {}).value,
          frame_material: (container.querySelector('#ord-frame-material') || {}).value,
          frame_mount_type: (container.querySelector('#ord-frame-mount') || {}).value,
          lens_type: (container.querySelector('#ord-lens-type') || {}).value,
          lens_material: (container.querySelector('#ord-lens-material') || {}).value,
          lens_brand: (container.querySelector('#ord-lens-brand') || {}).value,
          lens_range: (container.querySelector('#ord-lens-range') || {}).value
        });
        if (summary) {
          equipInput.value = summary;
        }
      }

      if (lensBrandEl && lensRangeEl) {
        lensBrandEl.addEventListener('change', function () {
          var ranges = LENS_RANGES_BY_BRAND[lensBrandEl.value] || ALL_LENS_RANGES;
          lensRangeEl.innerHTML = buildOptionsHtml(ranges, '', '-- Sélectionner --');
          syncEquipPreview();
        });
      }

      [
        '#ord-frame-brand',
        '#ord-frame-material',
        '#ord-frame-mount',
        '#ord-lens-type',
        '#ord-lens-material',
        '#ord-lens-range'
      ].forEach(function (sel) {
        var el = container.querySelector(sel);
        if (el) el.addEventListener('change', syncEquipPreview);
      });

      var form = container.querySelector('#ord-form');
      if (form) {
        form.addEventListener('submit', function (e) {
          e.preventDefault();
          var clientId = container.querySelector('#ord-client-id').value;
          var clientObj = allClients.find(function (c) {
            return c.id === clientId;
          });
          var totalMad = Math.max(0, Number(container.querySelector('#ord-total').value || 0));
          var paidMad = Math.max(0, Number(container.querySelector('#ord-paid').value || 0));
          var dueMad = Math.max(0, totalMad - paidMad);
          var storeId = container.querySelector('#ord-store').value;
          var equipVal = (container.querySelector('#ord-equipment').value || '').trim();

          var payload = {
            client_id: clientId,
            client: clientObj ? clientObj.full_name : 'Client',
            store_id: storeId,
            storeName: storeMap[storeId] || storeId,
            frame_brand: container.querySelector('#ord-frame-brand').value,
            frame_material: container.querySelector('#ord-frame-material').value,
            frame_mount_type: container.querySelector('#ord-frame-mount').value,
            lens_type: container.querySelector('#ord-lens-type').value,
            lens_material: container.querySelector('#ord-lens-material').value,
            lens_brand: container.querySelector('#ord-lens-brand').value,
            lens_range: container.querySelector('#ord-lens-range').value,
            equipment: equipVal || 'Équipement optique sur mesure',
            totalMad: totalMad,
            paidMad: paidMad,
            dueMad: dueMad,
            dueState: dueMad <= 0 ? 'zero' : 'pending',
            status: container.querySelector('#ord-status').value,
            date: editingItem ? editingItem.date : todayFr()
          };

          if (localState.editingId) {
            fb.localDb.update(fb.COLLECTIONS.ORDERS, localState.editingId, payload).then(function () {
              localState.modalOpen = false;
              localState.editingId = null;
              if (handlers && handlers.onNotify) {
                handlers.onNotify('Commande mise à jour.');
              }
              renderOrdersPage(container, state, handlers);
            });
          } else {
            payload.ref = generateNextOrderRef(allOrders);
            fb.localDb.create(fb.COLLECTIONS.ORDERS, payload).then(function () {
              localState.modalOpen = false;
              if (handlers && handlers.onNotify) {
                handlers.onNotify('Nouvelle commande ' + payload.ref + ' créée.');
              }
              renderOrdersPage(container, state, handlers);
            });
          }
        });
      }
    }

    function sendOrderComm(id, channel) {
      var ord = storeOrders.find(function (x) {
        return x.id === id;
      });
      if (!ord || !window.OPTIGEST_COMM) return;
      var msg =
        ord.status === 'Prête' || ord.status === 'Prête en magasin'
          ? 'Bonjour ' + ord.client + ', votre commande ' + ord.ref + ' est prête en magasin.' + (ord.dueMad > 0 ? ' Solde restant : ' + Math.round(ord.dueMad) + ' MAD.' : '')
          : ord.dueState === 'blocked'
          ? 'Bonjour ' + ord.client + ', votre dossier ' + ord.ref + ' est en attente de règlement (' + Math.round(ord.dueMad) + ' MAD restant).'
          : 'Bonjour ' + ord.client + ', point sur votre commande ' + ord.ref + ' (' + ord.status + ').';
      var payload = {
        storeId: ord.store_id || state.storeId,
        tenantId: state.tenantId,
        clientId: ord.client_id,
        clientName: ord.client,
        visitDate: ord.date,
        orderRef: ord.ref,
        reminderType: ord.dueState === 'blocked' ? 'Échéance / Solde dû' : 'Commande prête',
        dueMad: ord.dueMad,
        message: msg,
        onNotify: function (m) {
          if (handlers && handlers.onNotify) handlers.onNotify(m);
        },
        onDone: function () {
          renderOrdersPage(container, state, handlers);
        }
      };
      if (channel === 'wa') window.OPTIGEST_COMM.sendWhatsApp(payload);
      else window.OPTIGEST_COMM.sendSms(payload);
    }

    if (window.OPTIGEST_COMM && window.OPTIGEST_COMM.bindSenderBarEvents) {
      window.OPTIGEST_COMM.bindSenderBarEvents(
        container,
        state.storeId,
        'ord',
        handlers && handlers.onNotify,
        function () {
          renderOrdersPage(container, state, handlers);
        }
      );
    }

    container.querySelectorAll('[data-ord-wa]').forEach(function (btn) {
      btn.addEventListener('click', function () {
        sendOrderComm(btn.getAttribute('data-ord-wa'), 'wa');
      });
    });

    container.querySelectorAll('[data-ord-sms]').forEach(function (btn) {
      btn.addEventListener('click', function () {
        sendOrderComm(btn.getAttribute('data-ord-sms'), 'sms');
      });
    });

    if (window.OPTIGEST_AI_BANNER) {
      window.OPTIGEST_AI_BANNER.bindEvents(container, {
        sheetId: 'orders',
        sheetLabel: 'Commandes',
        storeId: state.storeId,
        tenantId: state.tenantId,
        onRerender: function () {
          renderOrdersPage(container, state, handlers);
        },
        onNotify: function (msg) {
          if (handlers && handlers.onNotify) handlers.onNotify(msg);
        },
        getDefaultTarget: function () {
          var first = alertOrders[0] || storeOrders[0] || {};
          return {
            clientId: first.client_id || '',
            clientName: first.client || 'Client',
            orderRef: first.ref || 'CMD'
          };
        },
        getContextSummary: function () {
          return JSON.stringify(
            storeOrders.slice(0, 20).map(function (o) {
              return { ref: o.ref, client: o.client, status: o.status, totalMad: o.totalMad, dueMad: o.dueMad, dueState: o.dueState };
            })
          );
        }
      });
    }
  }

  window.OPTIGEST_PAGES = window.OPTIGEST_PAGES || {};
  window.OPTIGEST_PAGES.renderOrdersPage = renderOrdersPage;
  window.OPTIGEST_PAGES.openNewOrderModal = function () {
    localState.editingId = null;
    localState.modalOpen = true;
  };
})();
