/* ==========================================================================
   OPTIGEST v3.0 — Module 11 : Rappels WhatsApp & SMS
   Relances clients liées au nom, prénom, téléphone et date de passage :
   commandes prêtes, échéances / soldes dus et rendez-vous d'ajustage.
   ========================================================================== */

(function () {
  'use strict';

  var CHANNELS = ['Tous', 'WhatsApp', 'SMS'];
  var STATUSES = ['Tous', 'À envoyer', 'Planifié', 'Envoyé'];
  var REMINDER_TYPES = [
    'Commande prête',
    'Échéance / Solde dû',
    'Rendez-vous ajustage',
    'Renouvellement / Contrôle'
  ];

  var SENDER_STORAGE_KEY = 'optigest_reminders_sender_v1';

  var localState = {
    channelFilter: 'Tous',
    statusFilter: 'Tous',
    selectedClientKey: '',
    selectedDateYmd: '',
    modalOpen: false,
    editingId: null,
    smsModalId: null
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

  function formatDateTimeFr(iso) {
    if (!iso) return '';
    var d = new Date(iso);
    if (isNaN(d.getTime())) return '';
    var dd = String(d.getDate()).padStart(2, '0');
    var mm = String(d.getMonth() + 1).padStart(2, '0');
    var yyyy = d.getFullYear();
    var hh = String(d.getHours()).padStart(2, '0');
    var min = String(d.getMinutes()).padStart(2, '0');
    return dd + '/' + mm + '/' + yyyy + ' ' + hh + ':' + min;
  }

  function todayYmd() {
    var d = new Date();
    var y = d.getFullYear();
    var m = String(d.getMonth() + 1).padStart(2, '0');
    var day = String(d.getDate()).padStart(2, '0');
    return y + '-' + m + '-' + day;
  }

  function splitClientName(rec) {
    var first = (rec && rec.first_name ? String(rec.first_name) : '').trim();
    var last = (rec && rec.last_name ? String(rec.last_name) : '').trim();
    if (first || last) {
      return { firstName: first || '—', lastName: last || '—' };
    }
    var full = (rec && rec.client_name ? String(rec.client_name) : '').trim();
    if (!full) {
      return { firstName: '—', lastName: '—' };
    }
    var parts = full.split(/\s+/);
    if (parts.length === 1) {
      return { firstName: parts[0], lastName: '—' };
    }
    return {
      firstName: parts[0],
      lastName: parts.slice(1).join(' ')
    };
  }

  function cleanPhoneNumber(rawPhone) {
    var cleaned = String(rawPhone || '').replace(/[\s\-\.\(\)]/g, '');
    if (!cleaned) {
      return { valid: false, waDigits: '', e164: '' };
    }
    if (cleaned.indexOf('00') === 0) {
      cleaned = '+' + cleaned.slice(2);
    } else if (cleaned.charAt(0) === '0' && /^0[5-7]\d{8}$/.test(cleaned)) {
      cleaned = '+212' + cleaned.slice(1);
    } else if (/^212\d{9}$/.test(cleaned)) {
      cleaned = '+' + cleaned;
    } else if (cleaned.charAt(0) !== '+' && /^\d{9,15}$/.test(cleaned)) {
      cleaned = '+212' + cleaned;
    }
    var digitsOnly = cleaned.replace(/\D/g, '');
    var valid = /^\+\d{9,15}$/.test(cleaned) && digitsOnly.length >= 9;
    return {
      valid: valid,
      waDigits: digitsOnly,
      e164: valid ? cleaned : ''
    };
  }

  function isMobileOrTablet() {
    var ua = navigator.userAgent || '';
    if (/Android|webOS|iPhone|iPad|iPod|BlackBerry|IEMobile|Opera Mini/i.test(ua)) {
      return true;
    }
    if (navigator.maxTouchPoints && navigator.maxTouchPoints > 1 && /Macintosh/i.test(ua)) {
      return true;
    }
    return window.innerWidth <= 768 && 'ontouchstart' in window;
  }

  function copyToClipboard(text, onDone) {
    var val = String(text || '');
    if (navigator.clipboard && typeof navigator.clipboard.writeText === 'function') {
      navigator.clipboard.writeText(val).then(
        function () {
          if (onDone) onDone(true);
        },
        function () {
          fallbackCopy(val, onDone);
        }
      );
      return;
    }
    fallbackCopy(val, onDone);
  }

  function fallbackCopy(val, onDone) {
    try {
      var ta = document.createElement('textarea');
      ta.value = val;
      ta.setAttribute('readonly', '');
      ta.style.position = 'fixed';
      ta.style.opacity = '0';
      document.body.appendChild(ta);
      ta.select();
      var ok = document.execCommand('copy');
      document.body.removeChild(ta);
      if (onDone) onDone(Boolean(ok));
    } catch (_err) {
      if (onDone) onDone(false);
    }
  }

  function loadSenderConfigAll() {
    try {
      var raw = window.localStorage.getItem(SENDER_STORAGE_KEY);
      var parsed = raw ? JSON.parse(raw) : null;
      if (parsed && typeof parsed === 'object') {
        return parsed;
      }
    } catch (_e) {
      // ignore
    }
    return { stores: {} };
  }

  function saveSenderConfigAll(cfg) {
    try {
      window.localStorage.setItem(SENDER_STORAGE_KEY, JSON.stringify(cfg));
    } catch (_e) {
      // ignore
    }
  }

  function getStoreSenderState(storeId) {
    var cfg = loadSenderConfigAll();
    var key = storeId && storeId !== 'ALL' ? storeId : 'MAG-A';
    return {
      storeKey: key,
      storePhone: (cfg.stores && cfg.stores[key]) || ''
    };
  }

  function getStatusClass(status) {
    switch (status) {
      case 'Envoyé':
        return 'status-badge--livree';
      case 'À envoyer':
        return 'status-badge--avance';
      case 'Planifié':
        return 'status-badge--atelier';
      default:
        return 'status-badge--prete';
    }
  }

  function ensureRemindersSeeded() {
    var fb = window.OPTIGEST_FIREBASE;
    var data = window.OPTIGEST_DATA;
    if (!fb || !fb.localDb) {
      return (data.REMINDERS || []).slice();
    }
    var stored = fb.localDb.seedIfEmpty(fb.COLLECTIONS.REMINDERS, data.REMINDERS || []);
    var existingSlots = {};
    stored.forEach(function (r) {
      if (r && r.prescription_id && r.reminder_slot) {
        existingSlots[r.prescription_id + '::' + r.reminder_slot] = true;
      }
      if (r && r.id) {
        existingSlots[r.id] = true;
      }
    });

    var prescriptions = fb.localDb.getAll(fb.COLLECTIONS.PRESCRIPTIONS) || [];
    var today = todayYmd();
    var projected = [];
    prescriptions.forEach(function (p) {
      if (!p || !p.id) return;
      var sid = p.store_id || 'MAG-A';
      if (typeof fb.getCollectionClearedAt === 'function') {
        var clearedAt = fb.getCollectionClearedAt(sid, fb.COLLECTIONS.REMINDERS);
        if (clearedAt) {
          var pTs = String(p.updated_at || p.created_at || '');
          if (!pTs || pTs <= clearedAt) return;
        }
      }
      var wf = p.workflowStatus || {};
      var dCmd = p.datePrevueCommande || (wf.commande && wf.commande.datePrevue) || p.order_date || '';
      var dLiv = p.datePrevueLivraison || (wf.livraison && wf.livraison.datePrevue) || p.estimated_delivery_date || '';
      var dPay = p.datePrevuePaiement || (wf.paiement && wf.paiement.datePrevue) || dLiv || '';
      var ref = 'PRS-' + String(p.id).slice(-6).toUpperCase();
      var due = Number(p.balance_due || 0);
      var cmdStatus = (wf.commande && wf.commande.status) || p.order_status || 'En attente';
      var livStatus = (wf.livraison && wf.livraison.status) || (cmdStatus === 'Livrée' ? 'Livrée' : 'Planifiée');

      var slots = [];
      if (dCmd && cmdStatus !== 'Livrée') {
        slots.push({
          slot: 'commande',
          id: 'rem_cmd_' + String(p.id).replace(/^prs_/, ''),
          type: 'Commande prête',
          date: dCmd,
          status: cmdStatus === 'Prête en magasin' || cmdStatus === 'Disponible' || dCmd <= today ? 'À envoyer' : 'Planifié',
          msg: 'Bonjour ' + (p.client_name || 'Client') + ', suivi de votre commande optique (' + ref + ', date prévue : ' + formatDateFr(dCmd) + ').'
        });
      }
      if (dLiv && livStatus !== 'Livrée') {
        slots.push({
          slot: 'livraison',
          id: 'rem_liv_' + String(p.id).replace(/^prs_/, ''),
          type: 'Livraison prévue',
          date: dLiv,
          status: livStatus === 'Prête' || dLiv <= today ? 'À envoyer' : 'Planifié',
          msg: 'Bonjour ' + (p.client_name || 'Client') + ', votre équipement optique (' + ref + ') est prévu pour retrait le ' + formatDateFr(dLiv) + '.'
        });
      }
      if (dPay && due > 0) {
        slots.push({
          slot: 'paiement',
          id: 'rem_pay_' + String(p.id).replace(/^prs_/, ''),
          type: 'Échéance / Solde dû',
          date: dPay,
          status: dPay <= today ? 'À envoyer' : 'Planifié',
          msg: 'Bonjour ' + (p.client_name || 'Client') + ', rappel d’échéance (' + formatDateFr(dPay) + ') pour votre dossier ' + ref + ' (reste à régler : ' + Math.round(due) + ' MAD).'
        });
      }

      slots.forEach(function (s) {
        if (existingSlots[s.id] || existingSlots[p.id + '::' + s.slot]) return;
        projected.push({
          id: s.id,
          prescription_id: p.id,
          reminder_slot: s.slot,
          tenant_id: p.tenant_id || 'demo-tenant',
          store_id: sid,
          order_ref: ref,
          client_id: p.client_id || '',
          client_name: p.client_name || 'Client',
          first_name: p.first_name || '',
          last_name: p.last_name || '',
          phone: p.phone || '',
          visit_date: p.visit_date || '',
          channel: 'WhatsApp',
          reminder_type: s.type,
          scheduled_date: s.date,
          due_mad: due,
          status: s.status,
          message: s.msg
        });
      });
    });

    return projected.concat(stored);
  }

  function getClientsList() {
    var fb = window.OPTIGEST_FIREBASE;
    var data = window.OPTIGEST_DATA;
    if (!fb || !fb.localDb) {
      return (data.CLIENTS || []).slice();
    }
    return fb.localDb.seedIfEmpty(fb.COLLECTIONS.CLIENTS, data.CLIENTS || []);
  }

  function buildTemplateMessage(clientName, type, orderRef, dueMad) {
    var name = clientName || 'Client';
    var refPart = orderRef ? ' (' + orderRef + ')' : '';
    if (type === 'Commande prête') {
      return 'Bonjour ' + name + ', votre équipement optique' + refPart + ' est prêt en magasin. Vous pouvez passer le retirer quand vous le souhaitez.';
    }
    if (type === 'Échéance / Solde dû') {
      var amt = Number(dueMad || 0) > 0 ? ' (reste à régler : ' + Math.round(dueMad) + ' MAD)' : '';
      return 'Bonjour ' + name + ', rappel concernant votre dossier' + refPart + amt + '. Merci de votre confiance.';
    }
    if (type === 'Rendez-vous ajustage') {
      return 'Bonjour ' + name + ', nous vous proposons un contrôle et ajustage gratuit de votre monture' + refPart + ' en magasin.';
    }
    return 'Bonjour ' + name + ', il est temps de prévoir votre contrôle périodique de confort visuel en magasin. À bientôt !';
  }

  function renderRemindersPage(container, state, handlers) {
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

    var allReminders = ensureRemindersSeeded();
    var allClients = getClientsList();
    var storeReminders = allReminders.filter(function (r) {
      return state.storeId === 'ALL' || r.store_id === state.storeId;
    });

    var toSendCount = storeReminders.filter(function (r) {
      return r.status === 'À envoyer';
    }).length;
    var plannedCount = storeReminders.filter(function (r) {
      return r.status === 'Planifié';
    }).length;
    var sentCount = storeReminders.filter(function (r) {
      return r.status === 'Envoyé';
    }).length;
    var whatsappCount = storeReminders.filter(function (r) {
      return r.channel === 'WhatsApp';
    }).length;

    var cf = window.OPTIGEST_CLIENT_FILTER;
    var combinedQuery = (state.searchQuery || '').trim().toLowerCase();
    var filteredReminders = storeReminders.filter(function (r) {
      var matchChannel = localState.channelFilter === 'Tous' || r.channel === localState.channelFilter;
      var matchStatus = localState.statusFilter === 'Tous' || r.status === localState.statusFilter;
      var matchClientDate = !cf || cf.matchesRecord(r, localState.selectedClientKey, localState.selectedDateYmd);
      var matchSearch =
        !combinedQuery ||
        String(r.order_ref || '').toLowerCase().indexOf(combinedQuery) !== -1 ||
        String(r.client_name || '').toLowerCase().indexOf(combinedQuery) !== -1 ||
        String(r.phone || '').toLowerCase().indexOf(combinedQuery) !== -1 ||
        String(r.reminder_type || '').toLowerCase().indexOf(combinedQuery) !== -1 ||
        String(r.message || '').toLowerCase().indexOf(combinedQuery) !== -1;
      return matchChannel && matchStatus && matchClientDate && matchSearch;
    });

    var editingItem = localState.editingId
      ? allReminders.find(function (r) {
          return r.id === localState.editingId;
        })
      : null;

    var channelButtonsHtml = CHANNELS.map(function (ch) {
      var cls = localState.channelFilter === ch ? ' is-active' : '';
      return (
        '<button type="button" class="filter-pill' +
        cls +
        '" data-rem-channel="' +
        escapeHtml(ch) +
        '">' +
        escapeHtml(ch) +
        '</button>'
      );
    }).join('');

    var statusButtonsHtml = STATUSES.map(function (st) {
      var cls = localState.statusFilter === st ? ' is-active' : '';
      return (
        '<button type="button" class="filter-pill' +
        cls +
        '" data-rem-status="' +
        escapeHtml(st) +
        '">' +
        escapeHtml(st) +
        '</button>'
      );
    }).join('');

    var rowsHtml = '';
    if (filteredReminders.length === 0) {
      rowsHtml =
        '<tr><td colspan="' +
        (state.storeId === 'ALL' ? '12' : '11') +
        '" class="table-empty">Aucun rappel WhatsApp ou SMS ne correspond aux critères sélectionnés.</td></tr>';
    } else {
      rowsHtml = filteredReminders
        .map(function (r) {
          var names = splitClientName(r);
          return (
            '<tr>' +
            '<td><span class="data-table__ref">' +
            escapeHtml(r.order_ref || '—') +
            '</span></td>' +
            '<td><span class="data-table__client">' +
            escapeHtml(names.lastName) +
            '</span></td>' +
            '<td><span class="data-table__client">' +
            escapeHtml(names.firstName) +
            '</span></td>' +
            '<td class="tabular-nums">' +
            escapeHtml(r.phone || '—') +
            '</td>' +
            '<td class="tabular-nums">' +
            escapeHtml(formatDateFr(r.visit_date || r.scheduled_date)) +
            '</td>' +
            '<td><span class="status-badge ' +
            (r.channel === 'WhatsApp' ? 'status-badge--livree' : 'status-badge--avance') +
            '"><span class="status-badge__dot" aria-hidden="true"></span>' +
            escapeHtml(r.channel || 'WhatsApp') +
            '</span></td>' +
            '<td>' +
            escapeHtml(r.reminder_type || '—') +
            (Number(r.due_mad || 0) > 0
              ? '<span class="data-table__equip">Reste : ' + escapeHtml(data.formatMad(r.due_mad)) + '</span>'
              : '') +
            '</td>' +
            '<td style="max-width:280px;white-space:normal;font-size:0.84rem;line-height:1.35;">' +
            escapeHtml(r.message || '—') +
            '</td>' +
            (state.storeId === 'ALL'
              ? '<td>' + escapeHtml(storeMap[r.store_id] || r.store_id) + '</td>'
              : '') +
            '<td class="tabular-nums">' +
            escapeHtml(formatDateFr(r.scheduled_date)) +
            (window.OPTIGEST_COMM && window.OPTIGEST_COMM.renderDelayBadgeHtml
              ? '<div style="margin-top:4px;">' +
                window.OPTIGEST_COMM.renderDelayBadgeHtml(r.scheduled_date, r.status === 'Envoyé', 'Envoyé') +
                '</div>'
              : '') +
            '</td>' +
            '<td><span class="status-badge ' +
            getStatusClass(r.status) +
            '"><span class="status-badge__dot" aria-hidden="true"></span>' +
            escapeHtml(r.status) +
            '</span>' +
            (r.sent_at
              ? '<span class="data-table__equip">Envoyé : ' +
                escapeHtml(formatDateTimeFr(r.sent_at)) +
                (r.sender_phone ? ' · Par ' + escapeHtml(r.sender_phone) : '') +
                '</span>'
              : '') +
            '</td>' +
            '<td>' +
            '<div class="table-actions">' +
            '<button type="button" class="btn btn--primary btn--sm" data-rem-wa="' +
            escapeHtml(r.id) +
            '">WhatsApp</button>' +
            '<button type="button" class="btn btn--secondary btn--sm" data-rem-sms="' +
            escapeHtml(r.id) +
            '">SMS</button>' +
            '<button type="button" class="btn btn--secondary btn--sm" data-rem-edit="' +
            escapeHtml(r.id) +
            '">Modifier</button>' +
            '<button type="button" class="btn btn--danger-outline btn--sm" data-rem-delete="' +
            escapeHtml(r.id) +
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
        var sel =
          editingItem && (editingItem.client_id === c.id || editingItem.client_name === c.full_name)
            ? ' selected'
            : '';
        return (
          '<option value="' +
          escapeHtml(c.id) +
          '"' +
          sel +
          '>' +
          escapeHtml((c.code ? c.code + ' — ' : '') + c.full_name + (c.phone ? ' (' + c.phone + ')' : '')) +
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

    var typeOptionsHtml = REMINDER_TYPES.map(function (tp) {
      var sel = editingItem && editingItem.reminder_type === tp ? ' selected' : '';
      return '<option value="' + escapeHtml(tp) + '"' + sel + '>' + escapeHtml(tp) + '</option>';
    }).join('');

    var statusOptionsHtml = STATUSES.slice(1)
      .map(function (st) {
        var sel = editingItem && editingItem.status === st ? ' selected' : '';
        return '<option value="' + escapeHtml(st) + '"' + sel + '>' + escapeHtml(st) + '</option>';
      })
      .join('');

    var modalHtml = localState.modalOpen
      ? '<div class="modal-backdrop" id="rem-modal-backdrop">' +
        '<div class="modal-card" role="dialog" aria-modal="true" aria-labelledby="rem-modal-title">' +
        '<div class="modal-card__header">' +
        '<h2 class="modal-card__title" id="rem-modal-title">' +
        (editingItem ? 'Modifier le rappel' : 'Nouveau rappel WhatsApp / SMS') +
        '</h2>' +
        '<button type="button" class="btn btn--ghost btn--sm" id="rem-modal-close" aria-label="Fermer">✕</button>' +
        '</div>' +
        '<form id="rem-modal-form" class="modal-form">' +
        '<div class="modal-form__grid">' +
        '<div class="modal-form__field">' +
        '<label for="rem-client">Client</label>' +
        '<select id="rem-client" required>' +
        clientOptionsHtml +
        '</select>' +
        '</div>' +
        '<div class="modal-form__field">' +
        '<label for="rem-store">Magasin</label>' +
        '<select id="rem-store" required>' +
        storeOptionsHtml +
        '</select>' +
        '</div>' +
        '<div class="modal-form__field">' +
        '<label for="rem-phone">Téléphone</label>' +
        '<input type="tel" id="rem-phone" required placeholder="0661-000000" value="' +
        escapeHtml(
          editingItem
            ? editingItem.phone
            : selectableClients[0]
            ? selectableClients[0].phone || ''
            : ''
        ) +
        '">' +
        '</div>' +
        '<div class="modal-form__field">' +
        '<label for="rem-visit-date">Date de passage</label>' +
        '<input type="date" id="rem-visit-date" value="' +
        escapeHtml(editingItem ? editingItem.visit_date || todayYmd() : todayYmd()) +
        '">' +
        '</div>' +
        '<div class="modal-form__field">' +
        '<label for="rem-channel">Canal</label>' +
        '<select id="rem-channel" required>' +
        '<option value="WhatsApp"' +
        (editingItem && editingItem.channel === 'SMS' ? '' : ' selected') +
        '>WhatsApp</option>' +
        '<option value="SMS"' +
        (editingItem && editingItem.channel === 'SMS' ? ' selected' : '') +
        '>SMS</option>' +
        '</select>' +
        '</div>' +
        '<div class="modal-form__field">' +
        '<label for="rem-type">Type de rappel</label>' +
        '<select id="rem-type" required>' +
        typeOptionsHtml +
        '</select>' +
        '</div>' +
        '<div class="modal-form__field">' +
        '<label for="rem-order-ref">Réf. Dossier / Commande</label>' +
        '<input type="text" id="rem-order-ref" placeholder="Ex : CMD-2026-1050" value="' +
        escapeHtml(editingItem ? editingItem.order_ref || '' : '') +
        '">' +
        '</div>' +
        '<div class="modal-form__field">' +
        '<label for="rem-scheduled">Date prévue d’envoi</label>' +
        '<input type="date" id="rem-scheduled" required value="' +
        escapeHtml(editingItem ? editingItem.scheduled_date || todayYmd() : todayYmd()) +
        '">' +
        '</div>' +
        '<div class="modal-form__field">' +
        '<label for="rem-due">Reste à payer (MAD)</label>' +
        '<input type="number" id="rem-due" min="0" step="10" value="' +
        escapeHtml(editingItem ? String(editingItem.due_mad || 0) : '0') +
        '">' +
        '</div>' +
        '<div class="modal-form__field">' +
        '<label for="rem-status">Statut</label>' +
        '<select id="rem-status" required>' +
        statusOptionsHtml +
        '</select>' +
        '</div>' +
        '<div class="modal-form__field modal-form__field--full">' +
        '<label for="rem-message">Message client</label>' +
        '<textarea id="rem-message" rows="3" required placeholder="Contenu du message WhatsApp ou SMS...">' +
        escapeHtml(
          editingItem
            ? editingItem.message || ''
            : buildTemplateMessage(
                selectableClients[0] ? selectableClients[0].full_name : 'Client',
                REMINDER_TYPES[0],
                '',
                0
              )
        ) +
        '</textarea>' +
        '</div>' +
        '</div>' +
        '<div class="modal-form__actions">' +
        '<button type="button" class="btn btn--secondary" id="rem-fill-template">Modèle auto</button>' +
        '<button type="button" class="btn btn--ghost" id="rem-modal-cancel">Annuler</button>' +
        '<button type="submit" class="btn btn--primary">' +
        (editingItem ? 'Enregistrer' : 'Créer le rappel') +
        '</button>' +
        '</div>' +
        '</form>' +
        '</div>' +
        '</div>'
      : '';

    var senderState = getStoreSenderState(state.storeId);
    var deviceIsMobile = isMobileOrTablet();

    var senderPanelHtml =
      '<article class="panel-card" style="margin-bottom:18px;" aria-labelledby="rem-sender-heading">' +
      '<div class="panel-card__header">' +
      '<div>' +
      '<h2 class="panel-card__title" id="rem-sender-heading">Mode d’envoi gratuit (numéro de l’opticien)</h2>' +
      '<p class="panel-card__subtitle">Envoi direct 100 % gratuit via votre propre numéro (' +
      escapeHtml(activeStore.shortName || activeStore.name) +
      ') — Appareil détecté : <strong>' +
      (deviceIsMobile ? 'Mobile / Tablette' : 'PC (Windows / Bureau)') +
      '</strong>.</p>' +
      '</div>' +
      '<span class="status-badge status-badge--livree"><span class="status-badge__dot" aria-hidden="true"></span>Envoi client actif</span>' +
      '</div>' +
      '<div class="panel-card__body" style="padding:14px 18px;">' +
      '<div class="prs-grid prs-grid--2" style="align-items:end;gap:12px;">' +
      '<div>' +
      '<label for="rem-sender-phone" class="shell-card__meta-label" style="display:block;margin-bottom:4px;">Numéro de l’opticien (expéditeur — ' +
      escapeHtml(senderState.storeKey) +
      ')</label>' +
      '<div style="display:flex;gap:8px;">' +
      '<input type="tel" id="rem-sender-phone" class="clients-toolbar__search" style="flex:1;" placeholder="+212XXXXXXXXXX" value="' +
      escapeHtml(senderState.storePhone) +
      '">' +
      '<button type="button" class="btn btn--primary btn--sm" id="rem-save-sender">Enregistrer</button>' +
      '</div>' +
      '</div>' +
      '<div style="font-size:0.84rem;color:var(--color-text-muted);line-height:1.4;">' +
      'WhatsApp ouvre wa.me avec le message prérempli. Sur PC, le bouton SMS copie le message et ouvre une fenêtre dédiée sans popup Windows.' +
      '</div>' +
      '</div>' +
      '</div>' +
      '</article>';

    var smsTargetItem = localState.smsModalId
      ? allReminders.find(function (r) {
          return r.id === localState.smsModalId;
        })
      : null;

    var smsCleaned = smsTargetItem
      ? cleanPhoneNumber(smsTargetItem.phone)
      : { valid: false, e164: '' };

    var smsModalHtml = smsTargetItem
      ? '<div class="modal-backdrop" id="rem-sms-modal-backdrop">' +
        '<div class="modal-card" id="rem-sms-modal" role="dialog" aria-modal="true" aria-labelledby="rem-sms-modal-title">' +
        '<div class="modal-card__header">' +
        '<h2 class="modal-card__title" id="rem-sms-modal-title">Envoi SMS gratuit depuis PC — ' +
        escapeHtml(smsTargetItem.client_name || 'Client') +
        '</h2>' +
        '<button type="button" class="btn btn--ghost btn--sm" id="rem-sms-modal-close" aria-label="Fermer">✕</button>' +
        '</div>' +
        '<div class="modal-form" style="display:grid;gap:14px;">' +
        '<div>' +
        '<label class="shell-card__meta-label" style="display:block;margin-bottom:4px;">Numéro du client (nettoyé)</label>' +
        '<div style="display:flex;gap:8px;align-items:center;">' +
        '<input type="text" id="rem-sms-phone-val" class="clients-toolbar__search" style="flex:1;font-weight:700;" readonly value="' +
        escapeHtml(smsCleaned.e164 || smsTargetItem.phone || '') +
        '">' +
        '<button type="button" class="btn btn--secondary btn--sm" id="rem-copy-phone">Copier le numéro</button>' +
        '</div>' +
        '</div>' +
        '<div>' +
        '<label class="shell-card__meta-label" style="display:block;margin-bottom:4px;">Message complet (copié automatiquement dans le presse-papiers)</label>' +
        '<textarea id="rem-sms-msg-val" rows="4" class="clients-toolbar__search" style="width:100%;resize:vertical;" readonly>' +
        escapeHtml(smsTargetItem.message || '') +
        '</textarea>' +
        '<div style="margin-top:6px;">' +
        '<button type="button" class="btn btn--secondary btn--sm" id="rem-copy-msg">Copier le message</button>' +
        '</div>' +
        '</div>' +
        '<div class="modal-form__actions" style="justify-content:space-between;flex-wrap:wrap;gap:8px;">' +
        '<button type="button" class="btn btn--secondary" id="rem-open-phone-link">Ouvrir Mobile connecté (SMS)</button>' +
        '<div style="display:flex;gap:8px;">' +
        '<button type="button" class="btn btn--ghost" id="rem-sms-modal-cancel">Fermer</button>' +
        '<button type="button" class="btn btn--primary" id="rem-sms-confirm-sent">Marquer comme envoyé</button>' +
        '</div>' +
        '</div>' +
        '</div>' +
        '</div>' +
        '</div>'
      : '';

    container.innerHTML =
      '<div class="page-header">' +
      '<div>' +
      '<h1 class="page-title" id="rem-heading">Rappels WhatsApp &amp; SMS</h1>' +
      '<p class="page-subtitle">' +
      escapeHtml(activeStore.name) +
      ' — Relances automatisées depuis Prescriptions et envois directs WhatsApp / SMS.' +
      '</p>' +
      '</div>' +
      '<div class="page-header__actions">' +
      '<button type="button" class="btn btn--primary" id="rem-new-btn">+ Nouveau rappel</button>' +
      '</div>' +
      '</div>' +
      senderPanelHtml +
      '<section class="kpi-grid" aria-label="Indicateurs rappels" style="grid-template-columns:repeat(auto-fit,minmax(200px,1fr));">' +
      '<article class="kpi-card">' +
      '<div class="kpi-card__top"><span class="kpi-card__label">Total rappels</span></div>' +
      '<div class="kpi-card__value tabular-nums">' +
      storeReminders.length +
      '</div>' +
      '<div class="kpi-card__meta">WhatsApp : ' +
      whatsappCount +
      ' · SMS : ' +
      (storeReminders.length - whatsappCount) +
      '</div>' +
      '</article>' +
      '<article class="kpi-card">' +
      '<div class="kpi-card__top"><span class="kpi-card__label">À envoyer</span></div>' +
      '<div class="kpi-card__value tabular-nums">' +
      toSendCount +
      '</div>' +
      '<div class="kpi-card__meta">Prêts pour relance immédiate</div>' +
      '</article>' +
      '<article class="kpi-card">' +
      '<div class="kpi-card__top"><span class="kpi-card__label">Planifiés</span></div>' +
      '<div class="kpi-card__value tabular-nums">' +
      plannedCount +
      '</div>' +
      '<div class="kpi-card__meta">Échéances et rendez-vous</div>' +
      '</article>' +
      '<article class="kpi-card">' +
      '<div class="kpi-card__top"><span class="kpi-card__label">Envoyés</span></div>' +
      '<div class="kpi-card__value tabular-nums">' +
      sentCount +
      '</div>' +
      '<div class="kpi-card__meta">Relances déjà effectuées</div>' +
      '</article>' +
      '</section>' +
      '<article class="panel-card">' +
      '<div class="panel-card__header">' +
      '<div>' +
      '<h2 class="panel-card__title">File des rappels clients</h2>' +
      '<p class="panel-card__subtitle">' +
      filteredReminders.length +
      ' rappel(s) affiché(s) — Chaque relance est liée au nom, prénom et date de passage du client.</p>' +
      '</div>' +
      '<div class="filter-pills" role="group" aria-label="Filtrer par canal et statut">' +
      channelButtonsHtml +
      statusButtonsHtml +
      '</div>' +
      '</div>' +
      (cf
        ? '<div class="clients-toolbar" style="padding:12px 18px 0;">' +
          cf.renderFilterControlsHtml('rem', state.storeId, localState.selectedClientKey, localState.selectedDateYmd) +
          '</div>'
        : '') +
      '<div class="table-wrap">' +
      '<table class="data-table">' +
      '<thead>' +
      '<tr>' +
      '<th>Réf.</th>' +
      '<th>Nom</th>' +
      '<th>Prénom</th>' +
      '<th>Téléphone</th>' +
      '<th>Date de passage</th>' +
      '<th>Canal</th>' +
      '<th>Type de rappel</th>' +
      '<th>Message</th>' +
      (state.storeId === 'ALL' ? '<th>Magasin</th>' : '') +
      '<th>Date prévue</th>' +
      '<th>Statut</th>' +
      '<th>Actions</th>' +
      '</tr>' +
      '</thead>' +
      '<tbody>' +
      rowsHtml +
      '</tbody>' +
      '</table>' +
      '</div>' +
      '</article>' +
      modalHtml +
      smsModalHtml;

    if (cf && cf.bindFilterControls) {
      cf.bindFilterControls(container, 'rem', localState, function () {
        renderRemindersPage(container, state, handlers);
      });
    }

    var senderInput = document.getElementById('rem-sender-phone');
    var saveSenderBtn = document.getElementById('rem-save-sender');

    if (saveSenderBtn && senderInput) {
      saveSenderBtn.addEventListener('click', function () {
        var check = cleanPhoneNumber(senderInput.value);
        if (!check.valid) {
          if (handlers && handlers.onNotify) {
            handlers.onNotify('Numéro expéditeur invalide. Utilisez le format +212XXXXXXXXXX.');
          }
          senderInput.focus();
          return;
        }
        var cfg = loadSenderConfigAll();
        cfg.stores = cfg.stores || {};
        cfg.stores[senderState.storeKey] = check.e164;
        saveSenderConfigAll(cfg);
        if (handlers && handlers.onNotify) {
          handlers.onNotify('Numéro expéditeur enregistré pour ' + senderState.storeKey + ' : ' + check.e164);
        }
        renderRemindersPage(container, state, handlers);
      });
    }

    var newBtn = document.getElementById('rem-new-btn');
    if (newBtn) {
      newBtn.addEventListener('click', function () {
        localState.editingId = null;
        localState.modalOpen = true;
        renderRemindersPage(container, state, handlers);
      });
    }

    container.querySelectorAll('[data-rem-channel]').forEach(function (btn) {
      btn.addEventListener('click', function () {
        localState.channelFilter = btn.getAttribute('data-rem-channel');
        renderRemindersPage(container, state, handlers);
      });
    });

    container.querySelectorAll('[data-rem-status]').forEach(function (btn) {
      btn.addEventListener('click', function () {
        localState.statusFilter = btn.getAttribute('data-rem-status');
        renderRemindersPage(container, state, handlers);
      });
    });

    function getActiveSenderLabel() {
      var curSender = getStoreSenderState(state.storeId);
      return curSender.storePhone || 'Numéro magasin';
    }

    function markReminderAsSent(id) {
      var list = ensureRemindersSeeded();
      var target = list.find(function (r) {
        return r.id === id;
      });
      if (!target) return null;
      target.status = 'Envoyé';
      target.sent_at = new Date().toISOString();
      target.sender_phone = getActiveSenderLabel();
      if (fb && fb.localDb) {
        fb.localDb.saveAll(fb.COLLECTIONS.REMINDERS, list);
      }
      return target;
    }

    function resolveTargetPhone(target) {
      return cleanPhoneNumber(target.phone);
    }

    function handleSendWhatsApp(id) {
      var list = ensureRemindersSeeded();
      var target = list.find(function (r) {
        return r.id === id;
      });
      if (!target) return;

      if (window.OPTIGEST_COMM && window.OPTIGEST_COMM.sendWhatsApp) {
        window.OPTIGEST_COMM.sendWhatsApp({
          storeId: target.store_id || state.storeId,
          tenantId: target.tenant_id || state.tenantId,
          clientId: target.client_id || '',
          clientName: target.client_name || 'Client',
          phone: target.phone || '',
          orderRef: target.order_ref || '',
          reminderType: target.type || 'Rappel',
          message: target.message || '',
          skipRecord: true,
          onNotify: handlers && handlers.onNotify,
          onDone: function (_saved, finalMsg) {
            if (finalMsg) {
              var all = ensureRemindersSeeded().map(function (r) {
                return r.id === id ? Object.assign({}, r, { message: finalMsg }) : r;
              });
              saveReminders(all);
            }
            markReminderAsSent(id);
            renderRemindersPage(container, state, handlers);
          }
        });
        return;
      }

      var phoneInfo = resolveTargetPhone(target);
      if (!phoneInfo.valid) {
        if (handlers && handlers.onNotify) {
          handlers.onNotify('Numéro du client invalide ou manquant (' + (target.phone || 'vide') + '). Corrigez-le avant l’envoi.');
        }
        return;
      }

      var text = encodeURIComponent(target.message || '');
      var waUrl = 'https://wa.me/' + phoneInfo.waDigits + '?text=' + text;
      window.open(waUrl, '_blank', 'noopener,noreferrer');

      markReminderAsSent(id);
      if (handlers && handlers.onNotify) {
        handlers.onNotify('WhatsApp ouvert pour ' + phoneInfo.e164 + ' — Statut mis à jour (Envoyé).');
      }
      renderRemindersPage(container, state, handlers);
    }

    function handleSendSms(id) {
      var list = ensureRemindersSeeded();
      var target = list.find(function (r) {
        return r.id === id;
      });
      if (!target) return;

      if (window.OPTIGEST_COMM && window.OPTIGEST_COMM.sendSms) {
        window.OPTIGEST_COMM.sendSms({
          storeId: target.store_id || state.storeId,
          tenantId: target.tenant_id || state.tenantId,
          clientId: target.client_id || '',
          clientName: target.client_name || 'Client',
          phone: target.phone || '',
          orderRef: target.order_ref || '',
          reminderType: target.type || 'Rappel',
          message: target.message || '',
          skipRecord: true,
          onNotify: handlers && handlers.onNotify,
          onDone: function (_saved, finalMsg) {
            if (finalMsg) {
              var all = ensureRemindersSeeded().map(function (r) {
                return r.id === id ? Object.assign({}, r, { message: finalMsg }) : r;
              });
              saveReminders(all);
            }
            markReminderAsSent(id);
            renderRemindersPage(container, state, handlers);
          }
        });
        return;
      }

      var phoneInfo = resolveTargetPhone(target);
      if (!phoneInfo.valid) {
        if (handlers && handlers.onNotify) {
          handlers.onNotify('Numéro du client invalide ou manquant (' + (target.phone || 'vide') + '). Corrigez-le avant l’envoi.');
        }
        return;
      }

      if (isMobileOrTablet()) {
        var smsUrl = 'sms:' + phoneInfo.e164 + '?body=' + encodeURIComponent(target.message || '');
        window.open(smsUrl, '_self');
        markReminderAsSent(id);
        if (handlers && handlers.onNotify) {
          handlers.onNotify('Application Messages ouverte pour ' + phoneInfo.e164 + ' — Statut mis à jour (Envoyé).');
        }
        renderRemindersPage(container, state, handlers);
      } else {
        copyToClipboard(target.message || '', function () {});
        localState.smsModalId = id;
        renderRemindersPage(container, state, handlers);
        if (handlers && handlers.onNotify) {
          handlers.onNotify('Message copié dans le presse-papiers. Utilisez la fenêtre d’envoi SMS PC.');
        }
      }
    }

    container.querySelectorAll('[data-rem-wa]').forEach(function (btn) {
      btn.addEventListener('click', function () {
        handleSendWhatsApp(btn.getAttribute('data-rem-wa'));
      });
    });

    container.querySelectorAll('[data-rem-sms]').forEach(function (btn) {
      btn.addEventListener('click', function () {
        handleSendSms(btn.getAttribute('data-rem-sms'));
      });
    });

    if (localState.smsModalId && smsTargetItem) {
      var closeSmsModal = function () {
        localState.smsModalId = null;
        renderRemindersPage(container, state, handlers);
      };
      var smsBackdrop = document.getElementById('rem-sms-modal-backdrop');
      var smsClose = document.getElementById('rem-sms-modal-close');
      var smsCancel = document.getElementById('rem-sms-modal-cancel');
      var copyPhoneBtn = document.getElementById('rem-copy-phone');
      var copyMsgBtn = document.getElementById('rem-copy-msg');
      var openPhoneLinkBtn = document.getElementById('rem-open-phone-link');
      var confirmSentBtn = document.getElementById('rem-sms-confirm-sent');

      if (smsClose) smsClose.addEventListener('click', closeSmsModal);
      if (smsCancel) smsCancel.addEventListener('click', closeSmsModal);
      if (smsBackdrop) {
        smsBackdrop.addEventListener('click', function (e) {
          if (e.target === smsBackdrop) closeSmsModal();
        });
      }
      if (copyPhoneBtn) {
        copyPhoneBtn.addEventListener('click', function () {
          var phoneVal = document.getElementById('rem-sms-phone-val');
          copyToClipboard(phoneVal ? phoneVal.value : smsCleaned.e164, function () {
            if (handlers && handlers.onNotify) {
              handlers.onNotify('Numéro copié : ' + (phoneVal ? phoneVal.value : smsCleaned.e164));
            }
          });
        });
      }
      if (copyMsgBtn) {
        copyMsgBtn.addEventListener('click', function () {
          var msgVal = document.getElementById('rem-sms-msg-val');
          copyToClipboard(msgVal ? msgVal.value : smsTargetItem.message || '', function () {
            if (handlers && handlers.onNotify) {
              handlers.onNotify('Message SMS copié dans le presse-papiers.');
            }
          });
        });
      }
      if (openPhoneLinkBtn) {
        openPhoneLinkBtn.addEventListener('click', function () {
          var smsUrl = 'sms:' + smsCleaned.e164 + '?body=' + encodeURIComponent(smsTargetItem.message || '');
          window.open(smsUrl, '_self');
        });
      }
      if (confirmSentBtn) {
        confirmSentBtn.addEventListener('click', function () {
          markReminderAsSent(smsTargetItem.id);
          localState.smsModalId = null;
          if (handlers && handlers.onNotify) {
            handlers.onNotify('SMS marqué comme envoyé pour ' + (smsTargetItem.client_name || 'Client') + '.');
          }
          renderRemindersPage(container, state, handlers);
        });
      }
    }

    container.querySelectorAll('[data-rem-edit]').forEach(function (btn) {
      btn.addEventListener('click', function () {
        localState.editingId = btn.getAttribute('data-rem-edit');
        localState.modalOpen = true;
        renderRemindersPage(container, state, handlers);
      });
    });

    container.querySelectorAll('[data-rem-delete]').forEach(function (btn) {
      btn.addEventListener('click', function () {
        var id = btn.getAttribute('data-rem-delete');
        var list = ensureRemindersSeeded().filter(function (r) {
          return r.id !== id;
        });
        if (fb && fb.localDb) {
          fb.localDb.saveAll(fb.COLLECTIONS.REMINDERS, list);
        }
        if (handlers && handlers.onNotify) {
          handlers.onNotify('Rappel supprimé.');
        }
        renderRemindersPage(container, state, handlers);
      });
    });

    if (localState.modalOpen) {
      var closeModal = function () {
        localState.modalOpen = false;
        localState.editingId = null;
        renderRemindersPage(container, state, handlers);
      };

      var closeBtn = document.getElementById('rem-modal-close');
      var cancelBtn = document.getElementById('rem-modal-cancel');
      var backdrop = document.getElementById('rem-modal-backdrop');
      if (closeBtn) closeBtn.addEventListener('click', closeModal);
      if (cancelBtn) cancelBtn.addEventListener('click', closeModal);
      if (backdrop) {
        backdrop.addEventListener('click', function (e) {
          if (e.target === backdrop) closeModal();
        });
      }

      var clientSelect = document.getElementById('rem-client');
      var phoneInput = document.getElementById('rem-phone');
      var visitInput = document.getElementById('rem-visit-date');
      var typeSelect = document.getElementById('rem-type');
      var refInput = document.getElementById('rem-order-ref');
      var dueInput = document.getElementById('rem-due');
      var msgInput = document.getElementById('rem-message');
      var fillBtn = document.getElementById('rem-fill-template');

      var applyTemplate = function () {
        var cid = clientSelect ? clientSelect.value : '';
        var cObj = allClients.find(function (c) {
          return c.id === cid;
        });
        if (msgInput) {
          msgInput.value = buildTemplateMessage(
            cObj ? cObj.full_name : 'Client',
            typeSelect ? typeSelect.value : REMINDER_TYPES[0],
            refInput ? refInput.value.trim() : '',
            dueInput ? dueInput.value : 0
          );
        }
      };

      if (clientSelect) {
        clientSelect.addEventListener('change', function () {
          var cObj = allClients.find(function (c) {
            return c.id === clientSelect.value;
          });
          if (cObj) {
            if (phoneInput && cObj.phone) phoneInput.value = cObj.phone;
            if (visitInput && cObj.last_visit) visitInput.value = cObj.last_visit;
            if (!editingItem) applyTemplate();
          }
        });
      }

      if (fillBtn) {
        fillBtn.addEventListener('click', applyTemplate);
      }

      var form = document.getElementById('rem-modal-form');
      if (form) {
        form.addEventListener('submit', function (e) {
          e.preventDefault();
          var clientId = clientSelect ? clientSelect.value : '';
          var clientObj = allClients.find(function (c) {
            return c.id === clientId;
          });
          var list = ensureRemindersSeeded();

          var payload = {
            id: editingItem ? editingItem.id : 'rem_' + Date.now().toString(36),
            tenant_id: state.tenantId || 'demo-tenant',
            store_id: document.getElementById('rem-store').value,
            order_ref: (refInput ? refInput.value : '').trim() || '—',
            client_id: clientId,
            client_name: clientObj ? clientObj.full_name : 'Client',
            first_name: clientObj ? clientObj.first_name || '' : '',
            last_name: clientObj ? clientObj.last_name || '' : '',
            phone: (phoneInput ? phoneInput.value : '').trim(),
            visit_date: (visitInput ? visitInput.value : '').trim() || todayYmd(),
            channel: document.getElementById('rem-channel').value,
            reminder_type: typeSelect ? typeSelect.value : REMINDER_TYPES[0],
            scheduled_date: document.getElementById('rem-scheduled').value || todayYmd(),
            due_mad: Number(dueInput ? dueInput.value : 0) || 0,
            status: document.getElementById('rem-status').value,
            message: (msgInput ? msgInput.value : '').trim()
          };

          if (editingItem) {
            list = list.map(function (r) {
              return r.id === editingItem.id ? Object.assign({}, r, payload) : r;
            });
          } else {
            list.unshift(payload);
          }

          if (fb && fb.localDb) {
            fb.localDb.saveAll(fb.COLLECTIONS.REMINDERS, list);
          }

          localState.modalOpen = false;
          localState.editingId = null;
          if (handlers && handlers.onNotify) {
            handlers.onNotify(editingItem ? 'Rappel mis à jour.' : 'Nouveau rappel ajouté.');
          }
          renderRemindersPage(container, state, handlers);
        });
      }
    }
  }

  window.OPTIGEST_PAGES = window.OPTIGEST_PAGES || {};
  window.OPTIGEST_PAGES.renderRemindersPage = renderRemindersPage;
})();
