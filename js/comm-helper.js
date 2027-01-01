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

  function getActiveSenderLabel(storeId) {
    var s = getStoreSenderState(storeId);
    return s.storePhone || 'Numéro magasin';
  }

  function resolveTargetPhone(rawPhone) {
    return cleanPhoneNumber(rawPhone);
  }

  function parsePhoneList(rawInput) {
    var parts = Array.isArray(rawInput)
      ? rawInput
      : String(rawInput || '').split(/[,;\n/]+/);
    var seen = {};
    var out = [];
    parts.forEach(function (part) {
      var info = cleanPhoneNumber(part);
      if (info.valid && !seen[info.e164]) {
        seen[info.e164] = true;
        out.push(info);
      }
    });
    return out;
  }

  function lookupClientPhones(clientId, clientName, storeId) {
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
    if (!found) return [];
    var raw = [];
    if (found.phone) raw.push(found.phone);
    if (Array.isArray(found.phones)) raw = raw.concat(found.phones);
    return parsePhoneList(raw);
  }

  function lookupClientPhone(clientId, clientName, storeId) {
    var list = lookupClientPhones(clientId, clientName, storeId);
    return list.length > 0 ? list[0].e164 : '';
  }

  function recordSentReminder(opts) {
    var fb = window.OPTIGEST_FIREBASE;
    var data = window.OPTIGEST_DATA || {};
    if (!fb || !fb.localDb) return null;

    var list = fb.localDb.seedIfEmpty(fb.COLLECTIONS.REMINDERS, data.REMINDERS || []);

    var nowIso = new Date().toISOString();
    var senderLabel = getActiveSenderLabel(opts.storeId);
    var fullName = String(opts.clientName || 'Client').trim();
    var parts = fullName.split(/\s+/);
    var firstName = opts.firstName || (parts.length > 1 ? parts[0] : fullName);
    var lastName = opts.lastName || (parts.length > 1 ? parts.slice(1).join(' ') : '—');

    function appendPrescriptionReminderLog(rec) {
      if (!rec || !fb || typeof fb.updatePrescriptionWorkflow !== 'function') return;
      var prsId = opts.prescriptionId || rec.prescription_id || '';
      if (!prsId && opts.orderRef) {
        var orders = fb.localDb.getAll(fb.COLLECTIONS.ORDERS) || [];
        var ord = orders.find(function (o) {
          return o && o.ref === opts.orderRef && o.prescription_id;
        });
        if (ord) prsId = ord.prescription_id;
      }
      if (!prsId) return;
      fb.updatePrescriptionWorkflow(prsId, null, null, {
        id: 'rlog_' + (rec.id || Date.now().toString(36)),
        module: opts.reminderType || rec.reminder_type || 'Relance',
        channel: rec.channel || 'WhatsApp',
        recipient: rec.phone || '',
        sender: rec.sender_phone || senderLabel,
        message: rec.message || '',
        sentAt: nowIso
      });
    }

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
      appendPrescriptionReminderLog(updated);
      return updated;
    }

    var newRec = {
      id: 'rem_' + Date.now().toString(36) + '_' + Math.random().toString(36).slice(2, 5),
      prescription_id: opts.prescriptionId || '',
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
    appendPrescriptionReminderLog(newRec);
    return newRec;
  }

  function openPcSmsModal(opts, phoneListOrInfo) {
    var existing = document.getElementById('comm-sms-modal-backdrop');
    if (existing && existing.parentNode) {
      existing.parentNode.removeChild(existing);
    }

    var phones = Array.isArray(phoneListOrInfo) ? phoneListOrInfo : [phoneListOrInfo];
    var joinedE164 = phones
      .map(function (p) {
        return p && p.e164 ? p.e164 : '';
      })
      .filter(Boolean)
      .join(', ');
    var smsUriTarget = phones
      .map(function (p) {
        return p && p.e164 ? p.e164 : '';
      })
      .filter(Boolean)
      .join(',');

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
      '<div>' +
      '<label class="shell-card__meta-label" style="display:block;margin-bottom:4px;">' +
      (phones.length > 1 ? 'Numéros des destinataires (' + phones.length + ')' : 'Numéro du client (nettoyé)') +
      '</label>' +
      '<div style="display:flex;gap:8px;align-items:center;">' +
      '<input type="text" id="comm-sms-phone-val" class="clients-toolbar__search" style="flex:1;font-weight:700;" readonly value="' +
      escapeHtml(joinedE164) +
      '">' +
      '<button type="button" class="btn btn--secondary btn--sm" id="comm-copy-phone">' +
      (phones.length > 1 ? 'Copier les numéros' : 'Copier le numéro') +
      '</button>' +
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
        if (opts.onNotify) opts.onNotify('Numéro(s) copié(s) : ' + val);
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
      window.open(buildSmsUrl(smsUriTarget, val), '_self');
    });

    document.getElementById('comm-sms-confirm').addEventListener('click', function () {
      var val = document.getElementById('comm-sms-msg-val').value;
      var editedPhone = document.getElementById('comm-sms-phone-val').value;
      var saved = null;
      if (!opts.skipRecord) {
        saved = recordSentReminder(
          Object.assign({}, opts, {
            channel: 'SMS',
            phone: editedPhone || opts.phone || joinedE164,
            message: val
          })
        );
      }
      close();
      if (opts.onNotify) {
        opts.onNotify('SMS marqué comme envoyé et enregistré dans Rappels (' + (opts.clientName || 'Client') + ').');
      }
      if (typeof window.OPTIGEST_REFRESH_SIDEBAR_BADGES === 'function') {
        window.OPTIGEST_REFRESH_SIDEBAR_BADGES();
      }
      if (opts.onDone) opts.onDone(saved, val);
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
        var existingPhones = Array.isArray(c.phones) ? c.phones.slice() : [];
        if (c.phone && existingPhones.indexOf(c.phone) === -1) existingPhones.unshift(c.phone);
        if (existingPhones.indexOf(phoneE164) === -1) existingPhones.push(phoneE164);
        return Object.assign({}, c, {
          phone: c.phone || phoneE164,
          phones: existingPhones
        });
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
      '<label for="comm-phone-input">Saisissez le numéro du client (+212XXXXXXXXXX ou 06XXXXXXXX)</label>' +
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

  function executeSendWhatsApp(opts, phoneListOrInfo) {
    var phones = Array.isArray(phoneListOrInfo) ? phoneListOrInfo : [phoneListOrInfo];
    var joinedE164 = phones.map(function (p) { return p.e164; }).join(', ');
    phones.forEach(function (p) {
      var waUrl = 'https://wa.me/' + p.waDigits + '?text=' + encodeURIComponent(opts.message || '');
      window.open(waUrl, '_blank', 'noopener,noreferrer');
    });
    var saved = null;
    if (!opts.skipRecord) {
      saved = recordSentReminder(
        Object.assign({}, opts, {
          channel: 'WhatsApp',
          phone: joinedE164
        })
      );
      if (typeof window.OPTIGEST_REFRESH_SIDEBAR_BADGES === 'function') {
        window.OPTIGEST_REFRESH_SIDEBAR_BADGES();
      }
    }
    if (opts.onNotify) {
      opts.onNotify('WhatsApp ouvert pour ' + joinedE164 + ' et enregistré (Envoyé) dans Rappels.');
    }
    if (opts.onDone) opts.onDone(saved, opts.message || '');
    return true;
  }

  function executeSendSms(opts, phoneListOrInfo) {
    var phones = Array.isArray(phoneListOrInfo) ? phoneListOrInfo : [phoneListOrInfo];
    var joinedE164 = phones.map(function (p) { return p.e164; }).join(', ');
    var smsTarget = phones.map(function (p) { return p.e164; }).join(',');
    if (isMobileOrTablet()) {
      window.open(buildSmsUrl(smsTarget, opts.message || ''), '_self');
      var saved = null;
      if (!opts.skipRecord) {
        saved = recordSentReminder(
          Object.assign({}, opts, {
            channel: 'SMS',
            phone: joinedE164
          })
        );
        if (typeof window.OPTIGEST_REFRESH_SIDEBAR_BADGES === 'function') {
          window.OPTIGEST_REFRESH_SIDEBAR_BADGES();
        }
      }
      if (opts.onNotify) {
        opts.onNotify('Application Messages ouverte pour ' + joinedE164 + ' et enregistrée (Envoyé) dans Rappels.');
      }
      if (opts.onDone) opts.onDone(saved, opts.message || '');
    } else {
      copyToClipboard(opts.message || '', function () {});
      openPcSmsModal(
        Object.assign({}, opts, { phone: joinedE164 }),
        phones
      );
      if (opts.onNotify) {
        opts.onNotify('Message copié dans le presse-papiers. Fenêtre SMS PC ouverte.');
      }
    }
    return true;
  }

  function buildFallbackAiMessage(channel, opts, tone, currentText, isImprove, attempt) {
    var raw = String(currentText || opts.message || '').replace(/\s+/g, ' ').trim();
    var name = String(opts.clientName || 'Client').trim();
    var ref = String(opts.orderRef || '').trim();
    var type = String(opts.reminderType || 'Suivi opticien').trim();
    var idx = Number(attempt || 0);

    var core = raw;
    if (!core) {
      core =
        'votre dossier' +
        (ref ? ' (' + ref + ')' : '') +
        ' concernant : ' +
        type +
        ' est à jour.';
    }

    // Strip existing greeting/closing when improving so we can genuinely rewrite cleanly
    var bodyClean = core
      .replace(/^(Bonjour|Bonsoir|Salam)\s+[^,!.:]+[,!.:]?\s*/i, '')
      .replace(/^[^,]+,\s*info opticien(?:\s*\([^)]*\))?\s*:\s*/i, '')
      .replace(/\s*(Merci de votre confiance\.?|Votre opticien reste à votre disposition\.?|Passez en magasin ou contactez-nous\.\s*Votre opticien\.?|Toute notre équipe reste à votre écoute\.\s*À très bientôt en magasin\s*!?|À très bientôt en magasin\s*!?|Cordialement,?\s*votre opticien\.?|Votre opticien\.?|Marhba bik f ay waqt\.?)\s*$/gi, '')
      .trim();
    if (!bodyClean) bodyClean = core;
    bodyClean = bodyClean.charAt(0).toUpperCase() + bodyClean.slice(1);
    if (!/[.!?]$/.test(bodyClean)) bodyClean += '.';

    if (tone === 'Arabe / Darija') {
      var darija =
        'Salam ' +
        name +
        ', m3ak l-opticien dyalk. ' +
        (ref ? 'Dossier ' + ref + ' : ' : '') +
        bodyClean +
        ' Marhba bik f ay waqt.';
      return channel === 'sms' ? darija.slice(0, 160) : darija;
    }

    if (tone === 'Relance ferme mais courtoise (Impayé)') {
      var relance =
        'Bonjour ' +
        name +
        ', ' +
        bodyClean.charAt(0).toLowerCase() +
        bodyClean.slice(1) +
        ' Merci de bien vouloir régulariser votre dossier' +
        (ref ? ' (' + ref + ')' : '') +
        ' dès que possible. Votre opticien.';
      return channel === 'sms' && relance.length > 220 ? relance.slice(0, 217) + '...' : relance;
    }

    if (tone === 'Court & direct (SMS)' || channel === 'sms') {
      var smsVariants = [
        'Bonjour ' + name + ', ' + bodyClean + ' Votre opticien reste à votre disposition.',
        name + ', info opticien' + (ref ? ' (' + ref + ')' : '') + ' : ' + bodyClean + ' Merci de votre confiance.',
        'Bonjour ' + name + ' : ' + bodyClean + ' Passez en magasin ou contactez-nous. Votre opticien.'
      ];
      var chosen = isImprove ? smsVariants[(idx + 1) % smsVariants.length] : smsVariants[0];
      if (chosen.length > 160) {
        chosen = ('Bonjour ' + name + ', ' + bodyClean + ' Votre opticien.').slice(0, 160);
      }
      if (isImprove && chosen === raw) {
        chosen = smsVariants[(idx + 2) % smsVariants.length].slice(0, 160);
      }
      return chosen;
    }

    if (tone === 'Chaleureux & commercial (WhatsApp)' || channel === 'wa') {
      var waMsg =
        'Bonjour ' +
        name +
        ' 😊, ' +
        bodyClean +
        ' Toute notre équipe reste à votre écoute. À très bientôt en magasin !';
      return waMsg;
    }

    var proMsg = 'Bonjour ' + name + ', ' + bodyClean + ' Cordialement, votre opticien.';
    return proMsg;
  }

  function openMessageChoiceModal(channel, opts, phoneList) {
    var existing = document.getElementById('comm-choice-modal-backdrop');
    if (existing && existing.parentNode) existing.parentNode.removeChild(existing);

    var recipients = (Array.isArray(phoneList) ? phoneList : [phoneList]).map(function (p) {
      return { info: p, checked: true };
    });

    var channelLabel = channel === 'wa' ? 'WhatsApp' : 'SMS';
    var improveCount = 0;
    var wrapper = document.createElement('div');
    wrapper.id = 'comm-choice-modal-backdrop';
    wrapper.className = 'modal-backdrop';
    wrapper.innerHTML =
      '<div class="modal-card" role="dialog" aria-modal="true" aria-labelledby="comm-choice-title" style="max-width:580px;">' +
      '<div class="modal-card__header">' +
      '<h3 class="modal-card__title" id="comm-choice-title">Envoi ' +
      escapeHtml(channelLabel) +
      ' — ' +
      escapeHtml(opts.clientName || 'Client') +
      '</h3>' +
      '<button type="button" class="modal-card__close" id="comm-choice-close" aria-label="Fermer">&times;</button>' +
      '</div>' +
      '<div class="modal-card__body">' +
      '<div style="background:var(--color-bg);border:1px solid var(--color-border);border-radius:var(--radius-md);padding:10px 12px;margin-bottom:12px;">' +
      '<div style="font-size:12.5px;font-weight:700;margin-bottom:6px;display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:6px;">' +
      '<span>Numéro(s) destinataire(s)' +
      (opts.orderRef ? ' · Réf : <strong>' + escapeHtml(opts.orderRef) + '</strong>' : '') +
      '</span>' +
      '<span id="comm-rcpt-count" style="font-size:11.5px;color:var(--color-text-secondary);"></span>' +
      '</div>' +
      '<div id="comm-rcpt-list" style="display:flex;flex-wrap:wrap;gap:8px;margin-bottom:8px;"></div>' +
      '<div style="display:flex;gap:6px;align-items:center;flex-wrap:wrap;">' +
      '<input type="tel" id="comm-add-phone-input" class="clients-toolbar__search" style="flex:1;min-width:170px;" placeholder="Ajouter un autre N° (+212... / 06...)">' +
      '<button type="button" class="btn btn--secondary btn--sm" id="comm-add-phone-btn">+ Ajouter un numéro</button>' +
      '</div>' +
      '<div id="comm-add-phone-err" style="font-size:11.5px;color:#B91C1C;margin-top:4px;min-height:14px;"></div>' +
      '</div>' +
      '<div style="font-size:13px;font-weight:700;margin-bottom:8px;">Choisissez le mode de préparation du message :</div>' +
      '<div style="display:grid;grid-template-columns:1fr 1fr;gap:10px;margin-bottom:14px;">' +
      '<button type="button" class="btn btn--primary" id="comm-mode-ai" style="justify-content:center;padding:10px 12px;">' +
      'Envoi automatique par IA' +
      '</button>' +
      '<button type="button" class="btn btn--secondary" id="comm-mode-manual" style="justify-content:center;padding:10px 12px;">' +
      'Saisir manuellement' +
      '</button>' +
      '</div>' +
      '<div id="comm-editor-zone" hidden style="border-top:1px solid var(--color-border);padding-top:12px;">' +
      '<div style="display:flex;align-items:center;justify-content:space-between;gap:8px;flex-wrap:wrap;margin-bottom:8px;">' +
      '<label for="comm-choice-tone" style="font-size:12px;font-weight:600;">Ton / Style :</label>' +
      '<select id="comm-choice-tone" class="clients-toolbar__select" style="flex:1;min-width:190px;">' +
      '<option value="Professionnel & standard">Professionnel &amp; standard</option>' +
      '<option value="Chaleureux & commercial (WhatsApp)"' +
      (channel === 'wa' ? ' selected' : '') +
      '>Chaleureux &amp; commercial (WhatsApp)</option>' +
      '<option value="Court & direct (SMS)"' +
      (channel === 'sms' ? ' selected' : '') +
      '>Court &amp; direct (SMS)</option>' +
      '<option value="Relance ferme mais courtoise (Impayé)">Relance ferme mais courtoise (Impayé)</option>' +
      '<option value="Arabe / Darija">Arabe / Darija</option>' +
      '</select>' +
      '</div>' +
      '<div style="margin-bottom:4px;">' +
      '<textarea id="comm-choice-textarea" class="ai-hub-composer__textarea" rows="5" style="width:100%;" placeholder="Saisissez ou modifiez votre message ici..."></textarea>' +
      '</div>' +
      '<div id="comm-choice-charcount" style="font-size:11.5px;color:var(--color-text-secondary);text-align:right;margin-bottom:4px;">0 caractère</div>' +
      '<div id="comm-choice-status" style="font-size:12px;color:var(--color-text-secondary);margin-bottom:8px;min-height:16px;"></div>' +
      '<div style="display:flex;align-items:center;justify-content:space-between;gap:8px;flex-wrap:wrap;">' +
      '<div style="display:flex;gap:6px;flex-wrap:wrap;">' +
      '<button type="button" class="btn btn--secondary btn--sm" id="comm-choice-improve-ai">Améliorer par IA</button>' +
      '<button type="button" class="btn btn--ghost btn--sm" id="comm-choice-clear">Vider</button>' +
      '</div>' +
      '<div style="display:flex;gap:8px;">' +
      '<button type="button" class="btn btn--ghost btn--sm" id="comm-choice-cancel">Annuler</button>' +
      '<button type="button" class="btn btn--primary btn--sm" id="comm-choice-confirm">Confirmer l’envoi</button>' +
      '</div>' +
      '</div>' +
      '</div>' +
      '</div>' +
      '</div>';

    document.body.appendChild(wrapper);

    var editorZone = document.getElementById('comm-editor-zone');
    var modeAiBtn = document.getElementById('comm-mode-ai');
    var modeManualBtn = document.getElementById('comm-mode-manual');
    var toneSel = document.getElementById('comm-choice-tone');
    var textarea = document.getElementById('comm-choice-textarea');
    var charCountEl = document.getElementById('comm-choice-charcount');
    var statusEl = document.getElementById('comm-choice-status');
    var improveBtn = document.getElementById('comm-choice-improve-ai');
    var clearBtn = document.getElementById('comm-choice-clear');
    var confirmBtn = document.getElementById('comm-choice-confirm');

    function updateCharCount() {
      if (!charCountEl || !textarea) return;
      var len = textarea.value.length;
      if (channel === 'sms') {
        var smsParts = len === 0 ? 0 : Math.ceil(len / 160);
        charCountEl.textContent = len + ' caractère(s) · ' + smsParts + ' SMS';
      } else {
        charCountEl.textContent = len + ' caractère(s)';
      }
    }

    if (textarea) {
      textarea.addEventListener('input', updateCharCount);
    }

    function close() {
      if (wrapper && wrapper.parentNode) wrapper.parentNode.removeChild(wrapper);
    }

    function setBusy(isBusy, msg) {
      if (modeAiBtn) modeAiBtn.disabled = isBusy;
      if (improveBtn) improveBtn.disabled = isBusy;
      if (confirmBtn) confirmBtn.disabled = isBusy;
      if (statusEl) statusEl.textContent = msg || '';
    }

    function runAiGeneration(isImprove) {
      var tone = toneSel ? toneSel.value : 'Professionnel & standard';
      var currentTxt = textarea ? textarea.value.trim() : '';
      var aiBanner = window.OPTIGEST_AI_BANNER;
      var settings = aiBanner && aiBanner.loadSettings ? aiBanner.loadSettings() : { modelId: 'gemini-3.5-flash-lite', apiKey: '' };

      if (!settings.apiKey || !aiBanner || !aiBanner.callGemini) {
        var fallback = buildFallbackAiMessage(channel, opts, tone, currentTxt, isImprove, improveCount);
        if (isImprove) improveCount += 1;
        if (textarea) {
          textarea.value = fallback;
          updateCharCount();
          textarea.focus();
        }
        setBusy(false, isImprove ? 'Message ' + channelLabel + ' amélioré automatiquement.' : 'Message ' + channelLabel + ' préparé automatiquement.');
        return;
      }

      setBusy(true, isImprove ? 'Amélioration du message ' + channelLabel + ' par l’IA en cours...' : 'Génération automatique du message par l’IA...');
      var sysPrompt =
        'Tu es l’assistant de communication d’un magasin d’optique OPTIGEST au Maroc. ' +
        'Rédige uniquement le message prêt à envoyer (sans préambule, sans guillemets, sans markdown) sur le canal ' +
        channelLabel +
        ', ton : ' +
        tone +
        '. N’invente aucune donnée absente du contexte.';
      var userPrompt =
        (isImprove
          ? 'Améliore et reformule réellement ce message ' +
            channelLabel +
            ' (ne le copie pas à l’identique : rends-le plus fluide, clair, poli et percutant pour le client) :\n'
          : 'Rédige un message prêt à envoyer pour ce client :\n') +
        '- Client : ' +
        (opts.clientName || 'Client') +
        '\n- Référence : ' +
        (opts.orderRef || '—') +
        '\n- Motif : ' +
        (opts.reminderType || 'Suivi') +
        '\n- Base actuelle : ' +
        (currentTxt || opts.message || '(aucun brouillon)') +
        (channel === 'sms'
          ? '\nContrainte SMS : reste clair, poli et concis (120 à 160 caractères max, sans emojis ni markdown, avec une formule d’appel et une conclusion brève).'
          : '');

      aiBanner
        .callGemini(sysPrompt, userPrompt, settings)
        .then(function (reply) {
          if (textarea) {
            textarea.value = String(reply || '').replace(/\*\*/g, '').trim();
            updateCharCount();
            textarea.focus();
          }
          setBusy(false, isImprove ? 'Message amélioré par l’IA. Vous pouvez encore le modifier ou confirmer l’envoi.' : 'Message généré par l’IA. Vous pouvez le modifier ou confirmer l’envoi.');
        })
        .catch(function (err) {
          var fallback = buildFallbackAiMessage(channel, opts, tone, currentTxt, isImprove, improveCount);
          if (isImprove) improveCount += 1;
          if (textarea) {
            textarea.value = fallback;
            updateCharCount();
          }
          setBusy(false, 'IA indisponible (' + (err && err.message ? err.message : 'erreur') + ') — message amélioré localement.');
        });
    }

    wrapper.addEventListener('click', function (e) {
      if (e.target === wrapper) close();
    });
    document.getElementById('comm-choice-close').addEventListener('click', close);
    if (document.getElementById('comm-choice-cancel')) {
      document.getElementById('comm-choice-cancel').addEventListener('click', close);
    }

    if (modeAiBtn) {
      modeAiBtn.addEventListener('click', function () {
        if (editorZone) editorZone.hidden = false;
        modeAiBtn.className = 'btn btn--primary';
        if (modeManualBtn) modeManualBtn.className = 'btn btn--secondary';
        if (textarea && !textarea.value.trim()) {
          textarea.value = opts.message || '';
        }
        runAiGeneration(false);
      });
    }

    if (modeManualBtn) {
      modeManualBtn.addEventListener('click', function () {
        if (editorZone) editorZone.hidden = false;
        modeManualBtn.className = 'btn btn--primary';
        if (modeAiBtn) modeAiBtn.className = 'btn btn--secondary';
        if (textarea) {
          if (!textarea.value.trim() && opts.message) {
            textarea.value = opts.message;
          }
          updateCharCount();
          textarea.focus();
        }
        if (statusEl) {
          statusEl.textContent = 'Mode manuel actif : saisissez ou modifiez le message, puis cliquez sur Améliorer par IA ou Confirmer l’envoi.';
        }
      });
    }

    if (improveBtn) {
      improveBtn.addEventListener('click', function () {
        runAiGeneration(true);
      });
    }

    if (clearBtn) {
      clearBtn.addEventListener('click', function () {
        if (textarea) {
          textarea.value = '';
          updateCharCount();
          textarea.focus();
        }
        if (statusEl) statusEl.textContent = 'Message vidé.';
      });
    }

    var rcptListEl = document.getElementById('comm-rcpt-list');
    var rcptCountEl = document.getElementById('comm-rcpt-count');
    var addPhoneInput = document.getElementById('comm-add-phone-input');
    var addPhoneBtn = document.getElementById('comm-add-phone-btn');
    var addPhoneErr = document.getElementById('comm-add-phone-err');

    function renderRecipients() {
      if (!rcptListEl) return;
      if (recipients.length === 0) {
        rcptListEl.innerHTML =
          '<span style="display:inline-flex;align-items:center;gap:6px;padding:5px 10px;border:1px dashed var(--color-border);border-radius:999px;background:var(--color-surface);font-size:12px;color:var(--color-text-secondary);">' +
          'Exemple par défaut : <strong>+212XXXXXXXXXX</strong> — ajoutez le vrai numéro du client ci-dessous' +
          '</span>';
        updateRcptCount();
        return;
      }
      rcptListEl.innerHTML = recipients
        .map(function (r, idx) {
          return (
            '<label style="display:inline-flex;align-items:center;gap:6px;padding:5px 10px;border:1px solid var(--color-border);border-radius:999px;background:var(--color-surface);font-size:12.5px;font-weight:600;cursor:pointer;">' +
            '<input type="checkbox" data-comm-rcpt-idx="' +
            idx +
            '"' +
            (r.checked ? ' checked' : '') +
            '>' +
            '<span>' +
            escapeHtml(r.info.e164) +
            '</span>' +
            '</label>'
          );
        })
        .join('');
      rcptListEl.querySelectorAll('[data-comm-rcpt-idx]').forEach(function (cb) {
        cb.addEventListener('change', function () {
          var i = Number(cb.getAttribute('data-comm-rcpt-idx'));
          if (recipients[i]) recipients[i].checked = Boolean(cb.checked);
          updateRcptCount();
        });
      });
      updateRcptCount();
    }

    function updateRcptCount() {
      if (!rcptCountEl) return;
      if (recipients.length === 0) {
        rcptCountEl.textContent = 'Aucun numéro réel saisi';
        return;
      }
      var active = recipients.filter(function (r) { return r.checked; }).length;
      rcptCountEl.textContent = active + ' / ' + recipients.length + ' sélectionné(s)';
    }

    function addRecipientPhone() {
      if (!addPhoneInput) return;
      var info = cleanPhoneNumber(addPhoneInput.value);
      if (!info.valid) {
        if (addPhoneErr) addPhoneErr.textContent = 'Numéro invalide. Exemple : 0661123456 ou +212661123456.';
        addPhoneInput.focus();
        return;
      }
      var exists = recipients.some(function (r) { return r.info.e164 === info.e164; });
      if (exists) {
        if (addPhoneErr) addPhoneErr.textContent = 'Ce numéro est déjà dans la liste des destinataires.';
        return;
      }
      if (addPhoneErr) addPhoneErr.textContent = '';
      recipients.push({ info: info, checked: true });
      saveClientPhone(opts.clientId, opts.clientName, opts.storeId, info.e164);
      addPhoneInput.value = '';
      renderRecipients();
    }

    renderRecipients();
    if (addPhoneBtn) {
      addPhoneBtn.addEventListener('click', addRecipientPhone);
    }
    if (addPhoneInput) {
      addPhoneInput.addEventListener('keydown', function (e) {
        if (e.key === 'Enter') {
          e.preventDefault();
          addRecipientPhone();
        }
      });
    }

    if (confirmBtn) {
      confirmBtn.addEventListener('click', function () {
        var selectedPhones = recipients
          .filter(function (r) { return r.checked; })
          .map(function (r) { return r.info; });
        if (selectedPhones.length === 0) {
          if (statusEl) statusEl.textContent = 'Veuillez ajouter ou sélectionner au moins un numéro réel du destinataire.';
          if (addPhoneInput) addPhoneInput.focus();
          return;
        }
        var finalMsg = textarea ? textarea.value.trim() : '';
        if (!finalMsg) {
          if (statusEl) statusEl.textContent = 'Veuillez saisir ou générer un message avant de confirmer l’envoi.';
          if (textarea) textarea.focus();
          return;
        }
        close();
        var nextOpts = Object.assign({}, opts, { message: finalMsg, skipChoice: true });
        if (channel === 'wa') executeSendWhatsApp(nextOpts, selectedPhones);
        else executeSendSms(nextOpts, selectedPhones);
      });
    }
  }

  function collectTargetPhones(opts) {
    var raw = [];
    if (opts.phone) raw.push(opts.phone);
    if (Array.isArray(opts.phones)) raw = raw.concat(opts.phones);
    var fromOpts = parsePhoneList(raw);
    var fromClient = lookupClientPhones(opts.clientId, opts.clientName, opts.storeId);
    var seen = {};
    var merged = [];
    fromOpts.concat(fromClient).forEach(function (p) {
      if (p && p.valid && !seen[p.e164]) {
        seen[p.e164] = true;
        merged.push(p);
      }
    });
    return merged;
  }

  function sendWhatsApp(opts) {
    var phoneList = collectTargetPhones(opts);
    if (opts.skipChoice) {
      if (phoneList.length === 0) {
        openClientPhonePrompt(opts, 'wa');
        return false;
      }
      return executeSendWhatsApp(opts, phoneList);
    }
    openMessageChoiceModal('wa', opts, phoneList);
    return true;
  }

  function sendSms(opts) {
    var phoneList = collectTargetPhones(opts);
    if (opts.skipChoice) {
      if (phoneList.length === 0) {
        openClientPhonePrompt(opts, 'sms');
        return false;
      }
      return executeSendSms(opts, phoneList);
    }
    openMessageChoiceModal('sms', opts, phoneList);
    return true;
  }

  function getReminderStatusInfo(orderRef, clientName, storeId) {
    var fb = window.OPTIGEST_FIREBASE;
    var data = window.OPTIGEST_DATA || {};
    var list =
      fb && fb.localDb && typeof fb.localDb.seedIfEmpty === 'function'
        ? fb.localDb.seedIfEmpty(fb.COLLECTIONS.REMINDERS, data.REMINDERS || [])
        : data.REMINDERS || [];

    var refKey = String(orderRef || '').trim().toLowerCase();
    var nameKey = String(clientName || '').trim().toLowerCase();

    var matches = list.filter(function (r) {
      if (!r) return false;
      var sid = r.store_id || r.storeId || 'MAG-A';
      if (storeId && storeId !== 'ALL' && sid !== storeId) return false;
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
      '-sender-phone" class="clients-toolbar__search" style="width:165px;" placeholder="+212XXXXXXXXXX" value="' +
      escapeHtml(s.storePhone) +
      '">' +
      '<button type="button" class="btn btn--primary btn--sm" id="' +
      escapeHtml(prefix) +
      '-save-sender">Enregistrer</button>' +
      '</div>' +
      '</div>'
    );
  }

  function bindSenderBarEvents(container, storeId, prefix, onNotify, onRerender) {
    var senderState = getStoreSenderState(storeId);
    var senderInput = container.querySelector('#' + prefix + '-sender-phone');
    var saveBtn = container.querySelector('#' + prefix + '-save-sender');

    if (saveBtn && senderInput) {
      saveBtn.addEventListener('click', function () {
        var check = cleanPhoneNumber(senderInput.value);
        if (!check.valid) {
          if (onNotify) onNotify('Numéro opticien invalide. Format attendu : +212XXXXXXXXXX.');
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
  }

  function normalizeOrdersFallback(rawOrders) {
    return (rawOrders || []).map(function (o, idx) {
      if (!o || typeof o !== 'object') return o;
      return Object.assign({}, o, {
        id: o.id || 'ord_' + String(idx + 1).padStart(3, '0'),
        store_id: o.store_id || o.storeId || 'MAG-A'
      });
    });
  }

  function computeDelayInfo(plannedYmd, isDone, doneLabel) {
    if (isDone) {
      return { state: 'done', daysDiff: 0, label: doneLabel || 'Terminé', badgeClass: 'status-badge--livree' };
    }
    var ymd = String(plannedYmd || '').trim().slice(0, 10);
    if (!/^\d{4}-\d{2}-\d{2}$/.test(ymd)) {
      return { state: 'none', daysDiff: null, label: 'Date non définie', badgeClass: 'status-badge--prete' };
    }
    var today = new Date(todayYmd() + 'T00:00:00');
    var target = new Date(ymd + 'T00:00:00');
    var diffDays = Math.round((target.getTime() - today.getTime()) / 86400000);
    if (diffDays < 0) {
      return {
        state: 'overdue',
        daysDiff: diffDays,
        label: 'Retard ' + Math.abs(diffDays) + 'j',
        badgeClass: 'status-badge--rupture'
      };
    }
    if (diffDays === 0) {
      return {
        state: 'today',
        daysDiff: 0,
        label: 'Aujourd’hui',
        badgeClass: 'status-badge--avance'
      };
    }
    return {
      state: 'upcoming',
      daysDiff: diffDays,
      label: 'J-' + diffDays,
      badgeClass: diffDays <= 2 ? 'status-badge--atelier' : 'status-badge--prete'
    };
  }

  function renderDelayBadgeHtml(plannedYmd, isDone, doneLabel) {
    var info = computeDelayInfo(plannedYmd, isDone, doneLabel);
    if (info.state === 'none') return '';
    return (
      '<span class="status-badge ' +
      info.badgeClass +
      '" style="font-size:11px;padding:2px 7px;">' +
      escapeHtml(info.label) +
      '</span>'
    );
  }

  function computeStoreAlertCounts(storeId) {
    var fb = window.OPTIGEST_FIREBASE;
    var data = window.OPTIGEST_DATA || {};

    function readCol(colName, fallback) {
      var list =
        fb && fb.localDb && typeof fb.localDb.seedIfEmpty === 'function'
          ? fb.localDb.seedIfEmpty(colName, fallback || [])
          : fallback || [];
      return (list || []).filter(function (x) {
        if (!x) return false;
        var sid = x.store_id || x.storeId || 'MAG-A';
        return !storeId || storeId === 'ALL' || sid === storeId;
      });
    }

    var orders = readCol(fb ? fb.COLLECTIONS.ORDERS : 'orders', normalizeOrdersFallback(data.ORDERS));
    var products = readCol(fb ? fb.COLLECTIONS.PRODUCTS : 'products', data.PRODUCTS);
    var deliveries = readCol(fb ? fb.COLLECTIONS.DELIVERIES : 'deliveries', data.DELIVERIES);
    var payments = readCol(fb ? fb.COLLECTIONS.PAYMENTS : 'payments', data.PAYMENTS);
    var reminders = readCol(fb ? fb.COLLECTIONS.REMINDERS : 'reminders', data.REMINDERS);

    var todayStr = todayYmd();

    var ordersCount = orders.filter(function (o) {
      var dCmd = o.datePrevueCommande || o.order_date || '';
      var isDone = o.status === 'Livrée';
      var isDueOrReady =
        o.status === 'Disponible' ||
        o.status === 'Prête' ||
        o.status === 'Prête en magasin' ||
        o.dueState === 'blocked' ||
        o.is_blocked ||
        (!isDone && dCmd && dCmd <= todayStr);
      return isDueOrReady;
    }).length;

    var inventoryCount = products.filter(function (p) {
      return Number(p.stock_qty || 0) <= Number(p.min_stock_threshold || 3);
    }).length;

    var deliveriesCount = deliveries.filter(function (d) {
      if (d.status === 'Livrée') return false;
      var dLiv = d.datePrevueLivraison || d.scheduled_date || '';
      return (d.status === 'Prête' && Boolean(d.quality_checked)) || (dLiv && dLiv <= todayStr);
    }).length;

    var paymentsCount = payments.filter(function (p) {
      if (p.status === 'Encaissé') return false;
      var dPay = p.datePrevuePaiement || p.due_date || '';
      return p.status === 'En retard' || p.status === 'Échéance due' || (Number(p.due_mad || 0) > 0 && dPay && dPay <= todayStr);
    }).length;

    var remindersCount = reminders.filter(function (r) {
      return r.status === 'À envoyer' || r.status === 'Planifié';
    }).length;

    var totalAlerts = ordersCount + inventoryCount + deliveriesCount + paymentsCount + remindersCount;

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
    computeDelayInfo: computeDelayInfo,
    renderDelayBadgeHtml: renderDelayBadgeHtml,
    computeStoreAlertCounts: computeStoreAlertCounts
  };
})();
