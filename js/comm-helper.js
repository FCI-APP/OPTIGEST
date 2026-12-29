/* ==========================================================================
   OPTIGEST v3.0 — Helper partagé : Envoi gratuit WhatsApp & SMS (PC + Mobile)
   - Détection automatique PC (Windows) vs Mobile (Android / iOS)
   - Nettoyage & validation numéro (+212...)
   - Mode test & numéro expéditeur par magasin (storeId)
   - Enregistrement automatique de chaque envoi dans REMINDERS (#reminders)
   ========================================================================== */

(function () {
  'use strict';

  var SENDER_STORAGE_KEY = 'optigest_reminders_sender_v1';

  function escapeHtml(str) {
    return String(str == null ? '' : str)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
  }

  function todayYmd() {
    var d = new Date();
    return (
      d.getFullYear() +
      '-' +
      String(d.getMonth() + 1).padStart(2, '0') +
      '-' +
      String(d.getDate()).padStart(2, '0')
    );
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

  function isIOS() {
    var ua = navigator.userAgent || '';
    return /iPad|iPhone|iPod/i.test(ua) || (navigator.maxTouchPoints > 1 && /Macintosh/i.test(ua));
  }

  function isMobileOrTablet() {
    var ua = navigator.userAgent || '';
    if (/Android|webOS|iPhone|iPad|iPod|BlackBerry|IEMobile|Opera Mini/i.test(ua)) {
      return true;
    }
    if (isIOS()) {
      return true;
    }
    return window.innerWidth <= 768 && 'ontouchstart' in window;
  }

  function buildSmsUrl(e164, message) {
    var sep = isIOS() ? '&body=' : '?body=';
    return 'sms:' + e164 + sep + encodeURIComponent(message || '');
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
    return { stores: {}, testMode: false, testPhone: '' };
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
      storePhone: (cfg.stores && cfg.stores[key]) || '',
      testMode: Boolean(cfg.testMode),
      testPhone: cfg.testPhone || ''
    };
  }

  function getActiveSenderLabel(storeId) {
    var s = getStoreSenderState(storeId);
    if (s.testMode && s.testPhone) {
      return s.testPhone + ' (test)';
    }
    return s.storePhone || 'Numéro magasin';
  }

  function resolveTargetPhone(rawPhone, storeId) {
    var s = getStoreSenderState(storeId);
    if (s.testMode && s.testPhone && s.testPhone.trim()) {
      return cleanPhoneNumber(s.testPhone);
    }
    return cleanPhoneNumber(rawPhone);
  }

  function lookupClientPhone(clientId, clientName, storeId) {
    var fb = window.OPTIGEST_FIREBASE;
    var data = window.OPTIGEST_DATA || {};
    var clients =
      fb && fb.localDb && fb.localDb.getAll(fb.COLLECTIONS.CLIENTS).length > 0
        ? fb.localDb.getAll(fb.COLLECTIONS.CLIENTS)
        : data.CLIENTS || [];
    var targetName = String(clientName || '').trim().toLowerCase();
    var found = clients.find(function (c) {
      if (storeId && storeId !== 'ALL' && c.store_id && c.store_id !== storeId) return false;
      if (clientId && c.id === clientId) return true;
      return targetName && String(c.full_name || '').trim().toLowerCase() === targetName;
    });
    return found ? found.phone || '' : '';
  }

  function recordSentReminder(opts) {
    var fb = window.OPTIGEST_FIREBASE;
    var data = window.OPTIGEST_DATA || {};
    if (!fb || !fb.localDb) return null;

    var list = fb.localDb.getAll(fb.COLLECTIONS.REMINDERS);
    if (!list || list.length === 0) {
      list = (data.REMINDERS || []).slice();
    }

    var nowIso = new Date().toISOString();
    var senderLabel = getActiveSenderLabel(opts.storeId);
    var fullName = String(opts.clientName || 'Client').trim();
    var parts = fullName.split(/\s+/);
    var firstName = opts.firstName || (parts.length > 1 ? parts[0] : fullName);
    var lastName = opts.lastName || (parts.length > 1 ? parts.slice(1).join(' ') : '—');

    if (opts.reminderId) {
      var updated = null;
      list = list.map(function (r) {
        if (r.id === opts.reminderId) {
          updated = Object.assign({}, r, {
            status: 'Envoyé',
            channel: opts.channel || r.channel || 'WhatsApp',
            sent_at: nowIso,
            sender_phone: senderLabel,
            message: opts.message || r.message
          });
          return updated;
        }
        return r;
      });
      fb.localDb.saveAll(fb.COLLECTIONS.REMINDERS, list);
      return updated;
    }

    var newRec = {
      id: 'rem_' + Date.now().toString(36) + '_' + Math.random().toString(36).slice(2, 5),
      tenant_id: opts.tenantId || 'demo-tenant',
      store_id: opts.storeId && opts.storeId !== 'ALL' ? opts.storeId : 'MAG-A',
      order_ref: opts.orderRef || '—',
      client_id: opts.clientId || '',
      client_name: fullName,
      first_name: firstName,
      last_name: lastName,
      phone: opts.phone || '',
      visit_date: opts.visitDate || todayYmd(),
      channel: opts.channel || 'WhatsApp',
      reminder_type: opts.reminderType || 'Relance directe',
      scheduled_date: todayYmd(),
      due_mad: Number(opts.dueMad || 0) || 0,
      status: 'Envoyé',
      sent_at: nowIso,
      sender_phone: senderLabel,
      message: opts.message || ''
    };
    fb.localDb.saveAll(fb.COLLECTIONS.REMINDERS, [newRec].concat(list));
    return newRec;
  }

  function openPcSmsModal(opts, phoneInfo) {
    var existing = document.getElementById('comm-sms-modal-backdrop');
    if (existing && existing.parentNode) {
      existing.parentNode.removeChild(existing);
    }

    var senderState = getStoreSenderState(opts.storeId);
    var wrapper = document.createElement('div');
    wrapper.id = 'comm-sms-modal-backdrop';
    wrapper.className = 'modal-backdrop';
    wrapper.innerHTML =
      '<div class="modal-card" id="comm-sms-modal" role="dialog" aria-modal="true" aria-labelledby="comm-sms-modal-title">' +
      '<div class="modal-card__header">' +
      '<h2 class="modal-card__title" id="comm-sms-modal-title">Envoi SMS gratuit depuis PC — ' +
      escapeHtml(opts.clientName || 'Client') +
      '</h2>' +
      '<button type="button" class="btn btn--ghost btn--sm" id="comm-sms-close" aria-label="Fermer">✕</button>' +
      '</div>' +
      '<div class="modal-form" style="display:grid;gap:14px;">' +
      (senderState.testMode && senderState.testPhone
        ? '<div class="ai-guardrail-box" role="note"><strong>Mode test actif :</strong> numéro ciblé <code>' +
          escapeHtml(phoneInfo.e164) +
          '</code> sans modifier la fiche client.</div>'
        : '') +
      '<div>' +
      '<label class="shell-card__meta-label" style="display:block;margin-bottom:4px;">Numéro du client (nettoyé)</label>' +
      '<div style="display:flex;gap:8px;align-items:center;">' +
      '<input type="text" id="comm-sms-phone-val" class="clients-toolbar__search" style="flex:1;font-weight:700;" readonly value="' +
      escapeHtml(phoneInfo.e164) +
      '">' +
      '<button type="button" class="btn btn--secondary btn--sm" id="comm-copy-phone">Copier le numéro</button>' +
      '</div>' +
      '</div>' +
      '<div>' +
      '<label class="shell-card__meta-label" style="display:block;margin-bottom:4px;">Message complet (copié automatiquement dans le presse-papiers)</label>' +
      '<textarea id="comm-sms-msg-val" rows="4" class="clients-toolbar__search" style="width:100%;resize:vertical;">' +
      escapeHtml(opts.message || '') +
      '</textarea>' +
      '<div style="margin-top:6px;">' +
      '<button type="button" class="btn btn--secondary btn--sm" id="comm-copy-msg">Copier le message</button>' +
      '</div>' +
      '</div>' +
      '<div class="modal-form__actions" style="justify-content:space-between;flex-wrap:wrap;gap:8px;">' +
      '<button type="button" class="btn btn--secondary" id="comm-open-phone-link">Ouvrir Mobile connecté (SMS)</button>' +
      '<div style="display:flex;gap:8px;">' +
      '<button type="button" class="btn btn--ghost" id="comm-sms-cancel">Fermer</button>' +
      '<button type="button" class="btn btn--primary" id="comm-sms-confirm">Marquer comme envoyé</button>' +
      '</div>' +
      '</div>' +
      '</div>' +
      '</div>';

    document.body.appendChild(wrapper);

    function close() {
      if (wrapper && wrapper.parentNode) {
        wrapper.parentNode.removeChild(wrapper);
      }
    }

    wrapper.addEventListener('click', function (e) {
      if (e.target === wrapper) close();
    });
    document.getElementById('comm-sms-close').addEventListener('click', close);
    document.getElementById('comm-sms-cancel').addEventListener('click', close);

    document.getElementById('comm-copy-phone').addEventListener('click', function () {
      var val = document.getElementById('comm-sms-phone-val').value;
      copyToClipboard(val, function () {
        if (opts.onNotify) opts.onNotify('Numéro copié : ' + val);
      });
    });

    document.getElementById('comm-copy-msg').addEventListener('click', function () {
      var val = document.getElementById('comm-sms-msg-val').value;
      copyToClipboard(val, function () {
        if (opts.onNotify) opts.onNotify('Message SMS copié dans le presse-papiers.');
      });
    });

    document.getElementById('comm-open-phone-link').addEventListener('click', function () {
      var val = document.getElementById('comm-sms-msg-val').value;
      window.open(buildSmsUrl(phoneInfo.e164, val), '_self');
    });

    document.getElementById('comm-sms-confirm').addEventListener('click', function () {
      var val = document.getElementById('comm-sms-msg-val').value;
      var editedPhone = document.getElementById('comm-sms-phone-val').value;
      var saved = recordSentReminder(
        Object.assign({}, opts, {
          channel: 'SMS',
          phone: editedPhone || opts.phone || phoneInfo.e164,
          message: val
        })
      );
      close();
      if (opts.onNotify) {
        opts.onNotify('SMS marqué comme envoyé et enregistré dans Rappels (' + (opts.clientName || 'Client') + ').');
      }
      if (typeof window.OPTIGEST_REFRESH_SIDEBAR_BADGES === 'function') {
        window.OPTIGEST_REFRESH_SIDEBAR_BADGES();
      }
      if (opts.onDone) opts.onDone(saved);
    });
  }

  function saveClientPhone(clientId, clientName, storeId, phoneE164) {
    var fb = window.OPTIGEST_FIREBASE;
    var data = window.OPTIGEST_DATA || {};
    if (!fb || !fb.localDb) return;
    var clients = fb.localDb.getAll(fb.COLLECTIONS.CLIENTS);
    if (!clients || clients.length === 0) {
      clients = (data.CLIENTS || []).slice();
    }
    var targetName = String(clientName || '').trim().toLowerCase();
    var updated = false;
    clients = clients.map(function (c) {
      var match =
        (clientId && c.id === clientId) ||
        (targetName && String(c.full_name || '').trim().toLowerCase() === targetName && (!storeId || storeId === 'ALL' || !c.store_id || c.store_id === storeId));
      if (match) {
        updated = true;
        return Object.assign({}, c, { phone: phoneE164 });
      }
      return c;
    });
    if (updated) {
      fb.localDb.saveAll(fb.COLLECTIONS.CLIENTS, clients);
    }
  }

  function openClientPhonePrompt(opts, channel) {
    var existing = document.getElementById('comm-phone-modal-backdrop');
    if (existing && existing.parentNode) existing.parentNode.removeChild(existing);

    var wrapper = document.createElement('div');
    wrapper.id = 'comm-phone-modal-backdrop';
    wrapper.className = 'modal-backdrop';
    wrapper.innerHTML =
      '<div class="modal-card" id="comm-phone-modal" role="dialog" aria-modal="true" aria-labelledby="comm-phone-modal-title">' +
      '<div class="modal-card__header">' +
      '<h2 class="modal-card__title" id="comm-phone-modal-title">Numéro du client requis — ' +
      escapeHtml(opts.clientName || 'Client') +
      '</h2>' +
      '<button type="button" class="btn btn--ghost btn--sm" id="comm-phone-close" aria-label="Fermer">✕</button>' +
      '</div>' +
      '<form id="comm-phone-form" class="modal-form">' +
      '<div class="modal-form__field">' +
      '<label for="comm-phone-input">Saisissez le numéro du client (+2126XXXXXXXX ou 06XXXXXXXX)</label>' +
      '<input type="tel" id="comm-phone-input" required placeholder="0661-000000" value="' +
      escapeHtml(opts.phone || '') +
      '">' +
      '</div>' +
      '<div class="modal-form__actions">' +
      '<button type="button" class="btn btn--ghost" id="comm-phone-cancel">Annuler</button>' +
      '<button type="submit" class="btn btn--primary">Enregistrer &amp; Envoyer (' +
      (channel === 'wa' ? 'WhatsApp' : 'SMS') +
      ')</button>' +
      '</div>' +
      '</form>' +
      '</div>';

    document.body.appendChild(wrapper);
    var inp = document.getElementById('comm-phone-input');
    if (inp) inp.focus();

    function close() {
      if (wrapper && wrapper.parentNode) wrapper.parentNode.removeChild(wrapper);
    }

    wrapper.addEventListener('click', function (e) {
      if (e.target === wrapper) close();
    });
    document.getElementById('comm-phone-close').addEventListener('click', close);
    document.getElementById('comm-phone-cancel').addEventListener('click', close);

    document.getElementById('comm-phone-form').addEventListener('submit', function (e) {
      e.preventDefault();
      var info = cleanPhoneNumber(inp ? inp.value : '');
      if (!info.valid) {
        if (opts.onNotify) opts.onNotify('Numéro invalide. Exemple : 0661123456 ou +212661123456.');
        return;
      }
      saveClientPhone(opts.clientId, opts.clientName, opts.storeId, info.e164);
      close();
      var nextOpts = Object.assign({}, opts, { phone: info.e164 });
      if (channel === 'wa') sendWhatsApp(nextOpts);
      else sendSms(nextOpts);
    });
  }

  function sendWhatsApp(opts) {
    var rawPhone = opts.phone || lookupClientPhone(opts.clientId, opts.clientName, opts.storeId);
    var phoneInfo = resolveTargetPhone(rawPhone, opts.storeId);
    if (!phoneInfo.valid) {
      openClientPhonePrompt(opts, 'wa');
      return false;
    }
    var waUrl = 'https://wa.me/' + phoneInfo.waDigits + '?text=' + encodeURIComponent(opts.message || '');
    window.open(waUrl, '_blank', 'noopener,noreferrer');
    var saved = recordSentReminder(
      Object.assign({}, opts, {
        channel: 'WhatsApp',
        phone: rawPhone || phoneInfo.e164
      })
    );
    if (typeof window.OPTIGEST_REFRESH_SIDEBAR_BADGES === 'function') {
      window.OPTIGEST_REFRESH_SIDEBAR_BADGES();
    }
    if (opts.onNotify) {
      opts.onNotify('WhatsApp ouvert pour ' + phoneInfo.e164 + ' et enregistré (Envoyé) dans Rappels.');
    }
    if (opts.onDone) opts.onDone(saved);
    return true;
  }

  function sendSms(opts) {
    var rawPhone = opts.phone || lookupClientPhone(opts.clientId, opts.clientName, opts.storeId);
    var phoneInfo = resolveTargetPhone(rawPhone, opts.storeId);
    if (!phoneInfo.valid) {
      openClientPhonePrompt(opts, 'sms');
      return false;
    }

    if (isMobileOrTablet()) {
      window.open(buildSmsUrl(phoneInfo.e164, opts.message || ''), '_self');
      var saved = recordSentReminder(
        Object.assign({}, opts, {
          channel: 'SMS',
          phone: rawPhone || phoneInfo.e164
        })
      );
      if (typeof window.OPTIGEST_REFRESH_SIDEBAR_BADGES === 'function') {
        window.OPTIGEST_REFRESH_SIDEBAR_BADGES();
      }
      if (opts.onNotify) {
        opts.onNotify('Application Messages ouverte pour ' + phoneInfo.e164 + ' et enregistrée (Envoyé) dans Rappels.');
      }
      if (opts.onDone) opts.onDone(saved);
    } else {
      copyToClipboard(opts.message || '', function () {});
      openPcSmsModal(
        Object.assign({}, opts, { phone: rawPhone || phoneInfo.e164 }),
        phoneInfo
      );
      if (opts.onNotify) {
        opts.onNotify('Message copié dans le presse-papiers. Fenêtre SMS PC ouverte.');
      }
    }
    return true;
  }

  function getReminderStatusInfo(orderRef, clientName, storeId) {
    var fb = window.OPTIGEST_FIREBASE;
    var data = window.OPTIGEST_DATA || {};
    var list =
      fb && fb.localDb && fb.localDb.getAll(fb.COLLECTIONS.REMINDERS).length > 0
        ? fb.localDb.getAll(fb.COLLECTIONS.REMINDERS)
        : data.REMINDERS || [];

    var refKey = String(orderRef || '').trim().toLowerCase();
    var nameKey = String(clientName || '').trim().toLowerCase();

    var matches = list.filter(function (r) {
      if (storeId && storeId !== 'ALL' && r.store_id && r.store_id !== storeId) return false;
      var rRef = String(r.order_ref || '').trim().toLowerCase();
      var rName = String(r.client_name || '').trim().toLowerCase();
      if (refKey && refKey !== '—' && rRef === refKey) return true;
      if (nameKey && rName === nameKey) return true;
      return false;
    });

    if (matches.length === 0) {
      return { status: 'Non envoyé', channel: '', sent_at: '', sender_phone: '' };
    }

    var sentMatch = matches.find(function (m) {
      return m.status === 'Envoyé';
    });
    return sentMatch || matches[0];
  }

  function renderReminderBadgeHtml(orderRef, clientName, storeId) {
    var info = getReminderStatusInfo(orderRef, clientName, storeId);
    if (info.status === 'Envoyé') {
      var dt = '';
      if (info.sent_at) {
        var d = new Date(info.sent_at);
        if (!isNaN(d.getTime())) {
          dt =
            ' (' +
            String(d.getDate()).padStart(2, '0') +
            '/' +
            String(d.getMonth() + 1).padStart(2, '0') +
            ' ' +
            String(d.getHours()).padStart(2, '0') +
            ':' +
            String(d.getMinutes()).padStart(2, '0') +
            (info.channel ? ' · ' + info.channel : '') +
            ')';
        }
      }
      return (
        '<span class="status-badge status-badge--livree" title="Rappel envoyé"><span class="status-badge__dot" aria-hidden="true"></span>Rappel : Envoyé' +
        escapeHtml(dt) +
        '</span>'
      );
    }
    if (info.status === 'À envoyer') {
      return '<span class="status-badge status-badge--avance"><span class="status-badge__dot" aria-hidden="true"></span>Rappel : À envoyer</span>';
    }
    if (info.status === 'Planifié') {
      return '<span class="status-badge status-badge--atelier"><span class="status-badge__dot" aria-hidden="true"></span>Rappel : Planifié</span>';
    }
    return '<span class="status-badge status-badge--prete">Rappel : Non envoyé</span>';
  }

  function renderSenderBarHtml(storeId, prefix) {
    var s = getStoreSenderState(storeId);
    return (
      '<div class="sender-mini-bar" id="' +
      escapeHtml(prefix) +
      '-sender-bar">' +
      '<div class="sender-mini-bar__group">' +
      '<label for="' +
      escapeHtml(prefix) +
      '-sender-phone" class="shell-card__meta-label" style="margin:0;">N° Opticien (' +
      escapeHtml(s.storeKey) +
      ') :</label>' +
      '<input type="tel" id="' +
      escapeHtml(prefix) +
      '-sender-phone" class="clients-toolbar__search" style="width:165px;" placeholder="+2126XXXXXXXX" value="' +
      escapeHtml(s.storePhone) +
      '">' +
      '<button type="button" class="btn btn--primary btn--sm" id="' +
      escapeHtml(prefix) +
      '-save-sender">Enregistrer</button>' +
      '</div>' +
      '<div class="sender-mini-bar__group">' +
      '<label style="display:flex;align-items:center;gap:6px;font-size:12.5px;font-weight:600;cursor:pointer;">' +
      '<input type="checkbox" id="' +
      escapeHtml(prefix) +
      '-test-mode"' +
      (s.testMode ? ' checked' : '') +
      '> Mode test' +
      '</label>' +
      '<input type="tel" id="' +
      escapeHtml(prefix) +
      '-test-phone" class="clients-toolbar__search" style="width:175px;" placeholder="Mon N° test (+2126...)" value="' +
      escapeHtml(s.testPhone) +
      '"' +
      (!s.testMode ? ' disabled' : '') +
      '>' +
      '</div>' +
      '</div>'
    );
  }

  function bindSenderBarEvents(container, storeId, prefix, onNotify, onRerender) {
    var senderState = getStoreSenderState(storeId);
    var senderInput = container.querySelector('#' + prefix + '-sender-phone');
    var saveBtn = container.querySelector('#' + prefix + '-save-sender');
    var testChk = container.querySelector('#' + prefix + '-test-mode');
    var testInput = container.querySelector('#' + prefix + '-test-phone');

    if (saveBtn && senderInput) {
      saveBtn.addEventListener('click', function () {
        var check = cleanPhoneNumber(senderInput.value);
        if (!check.valid) {
          if (onNotify) onNotify('Numéro opticien invalide. Format attendu : +2126XXXXXXXX.');
          senderInput.focus();
          return;
        }
        var cfg = loadSenderConfigAll();
        cfg.stores = cfg.stores || {};
        cfg.stores[senderState.storeKey] = check.e164;
        saveSenderConfigAll(cfg);
        if (onNotify) onNotify('Numéro opticien enregistré (' + senderState.storeKey + ') : ' + check.e164);
        if (onRerender) onRerender();
      });
    }

    if (testChk) {
      testChk.addEventListener('change', function () {
        var cfg = loadSenderConfigAll();
        cfg.testMode = Boolean(testChk.checked);
        if (testInput && testInput.value.trim()) {
          var tp = cleanPhoneNumber(testInput.value);
          cfg.testPhone = tp.valid ? tp.e164 : testInput.value.trim();
        }
        saveSenderConfigAll(cfg);
        if (onRerender) onRerender();
      });
    }

    if (testInput) {
      testInput.addEventListener('change', function () {
        var cfg = loadSenderConfigAll();
        var rawVal = testInput.value.trim();
        if (!rawVal) {
          cfg.testPhone = '';
        } else {
          var tp = cleanPhoneNumber(rawVal);
          cfg.testPhone = tp.valid ? tp.e164 : rawVal;
        }
        saveSenderConfigAll(cfg);
      });
    }
  }

  function computeStoreAlertCounts(storeId) {
    var fb = window.OPTIGEST_FIREBASE;
    var data = window.OPTIGEST_DATA || {};

    function readCol(colName, fallback) {
      var list =
        fb && fb.localDb && fb.localDb.getAll(colName).length > 0
          ? fb.localDb.getAll(colName)
          : fallback || [];
      return list.filter(function (x) {
        return !storeId || storeId === 'ALL' || !x.store_id || x.store_id === storeId;
      });
    }

    var orders = readCol(fb ? fb.COLLECTIONS.ORDERS : 'orders', data.ORDERS);
    var products = readCol(fb ? fb.COLLECTIONS.PRODUCTS : 'products', data.PRODUCTS);
    var deliveries = readCol(fb ? fb.COLLECTIONS.DELIVERIES : 'deliveries', data.DELIVERIES);
    var payments = readCol(fb ? fb.COLLECTIONS.PAYMENTS : 'payments', data.PAYMENTS);
    var reminders = readCol(fb ? fb.COLLECTIONS.REMINDERS : 'reminders', data.REMINDERS);

    var todayStr = todayYmd();

    var ordersCount = orders.filter(function (o) {
      return o.status === 'Prête' || o.status === 'Prête en magasin' || o.dueState === 'blocked' || o.is_blocked;
    }).length;

    var inventoryCount = products.filter(function (p) {
      return Number(p.stock_qty || 0) <= Number(p.min_stock_threshold || 3);
    }).length;

    var deliveriesCount = deliveries.filter(function (d) {
      return d.status === 'Prête' && Boolean(d.quality_checked) && (!d.scheduled_date || d.scheduled_date <= todayStr);
    }).length;

    var paymentsCount = payments.filter(function (p) {
      return p.status === 'En retard' || p.status === 'Échéance due';
    }).length;

    var remindersCount = reminders.filter(function (r) {
      return r.status === 'À envoyer' || r.status === 'Planifié';
    }).length;

    var totalAlerts = ordersCount + inventoryCount + deliveriesCount + paymentsCount;

    return {
      orders: ordersCount,
      inventory: inventoryCount,
      deliveries: deliveriesCount,
      payments: paymentsCount,
      reminders: remindersCount,
      'ai-agent': totalAlerts,
      total: totalAlerts
    };
  }

  window.OPTIGEST_COMM = {
    cleanPhoneNumber: cleanPhoneNumber,
    isMobileOrTablet: isMobileOrTablet,
    isIOS: isIOS,
    copyToClipboard: copyToClipboard,
    loadSenderConfigAll: loadSenderConfigAll,
    saveSenderConfigAll: saveSenderConfigAll,
    getStoreSenderState: getStoreSenderState,
    getActiveSenderLabel: getActiveSenderLabel,
    lookupClientPhone: lookupClientPhone,
    recordSentReminder: recordSentReminder,
    sendWhatsApp: sendWhatsApp,
    sendSms: sendSms,
    getReminderStatusInfo: getReminderStatusInfo,
    renderReminderBadgeHtml: renderReminderBadgeHtml,
    renderSenderBarHtml: renderSenderBarHtml,
    bindSenderBarEvents: bindSenderBarEvents,
    computeStoreAlertCounts: computeStoreAlertCounts
  };
})();
