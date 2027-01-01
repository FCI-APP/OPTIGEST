/* ==========================================================================
   OPTIGEST v3.0 — Module 12 : Agent Opticien IA
   - Avatar officiel OPTIGEST (assets/Logo_OPTIGEST.jpeg)
   - Moteur multi-tours Google Gemini (modèle configurable, défaut gemini-3.5-flash-lite)
   - Dictée vocale native Web Speech API (fr-FR / ar-MA)
   - Cloisonnement strict par magasin (storeId) & transfert vers Rappels WhatsApp & SMS
   ========================================================================== */

(function () {
  'use strict';

  var AVATAR_SRC = 'assets/Logo_OPTIGEST.jpeg?v=' + (window.APP_VERSION || window.OPTIGEST_APP_VERSION || '20270101-49');
  var DEFAULT_MODEL_ID = 'gemini-3.5-flash-lite';
  var SETTINGS_SESSION_KEY = 'optigest_ai_settings_session_v1';
  var SETTINGS_LOCAL_KEY = 'optigest_ai_settings_local_v1';
  var HISTORY_KEY_PREFIX = 'optigest_ai_history_v1_';

  var TONES = [
    'Professionnel & standard',
    'Court & direct (SMS)',
    'Chaleureux & commercial (WhatsApp)',
    'Relance ferme mais courtoise (Impayé)',
    'Arabe / Darija'
  ];

  var localState = {
    activeConvId: null,
    messages: [],
    selectedContextValue: '',
    tone: TONES[0],
    draftText: '',
    isSending: false,
    lastError: '',
    lastFailedPrompt: '',
    settingsOpen: false,
    historyOpen: false,
    micLang: 'fr-FR',
    isListening: false,
    wantListening: false,
    recognition: null,
    micNotice: ''
  };

  function escapeHtml(str) {
    return String(str == null ? '' : str)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
  }

  function formatDateTimeFr(iso) {
    if (!iso) return '';
    var d = new Date(iso);
    if (isNaN(d.getTime())) return '';
    return (
      String(d.getDate()).padStart(2, '0') +
      '/' +
      String(d.getMonth() + 1).padStart(2, '0') +
      '/' +
      d.getFullYear() +
      ' ' +
      String(d.getHours()).padStart(2, '0') +
      ':' +
      String(d.getMinutes()).padStart(2, '0')
    );
  }

  function loadSettings() {
    var base = {
      modelId: DEFAULT_MODEL_ID,
      apiKey: '',
      rememberLocal: false
    };
    try {
      var localRaw = window.localStorage.getItem(SETTINGS_LOCAL_KEY);
      if (localRaw) {
        var parsedLocal = JSON.parse(localRaw);
        if (parsedLocal && typeof parsedLocal === 'object') {
          base.modelId = parsedLocal.modelId || DEFAULT_MODEL_ID;
          if (parsedLocal.rememberLocal && parsedLocal.apiKey) {
            base.apiKey = parsedLocal.apiKey;
            base.rememberLocal = true;
          }
        }
      }
    } catch (_e) {
      // ignore
    }
    try {
      var sessRaw = window.sessionStorage.getItem(SETTINGS_SESSION_KEY);
      if (sessRaw) {
        var parsedSess = JSON.parse(sessRaw);
        if (parsedSess && typeof parsedSess === 'object') {
          base.modelId = parsedSess.modelId || base.modelId;
          if (parsedSess.apiKey) {
            base.apiKey = parsedSess.apiKey;
          }
        }
      }
    } catch (_e2) {
      // ignore
    }
    return base;
  }

  function saveSettings(modelId, apiKey, rememberLocal) {
    var cleanModel = String(modelId || '').trim() || DEFAULT_MODEL_ID;
    var cleanKey = String(apiKey || '').trim();
    try {
      window.sessionStorage.setItem(
        SETTINGS_SESSION_KEY,
        JSON.stringify({ modelId: cleanModel, apiKey: cleanKey })
      );
    } catch (_e) {
      // ignore
    }
    try {
      if (rememberLocal && cleanKey) {
        window.localStorage.setItem(
          SETTINGS_LOCAL_KEY,
          JSON.stringify({ modelId: cleanModel, apiKey: cleanKey, rememberLocal: true })
        );
      } else {
        window.localStorage.setItem(
          SETTINGS_LOCAL_KEY,
          JSON.stringify({ modelId: cleanModel, apiKey: '', rememberLocal: false })
        );
      }
    } catch (_e2) {
      // ignore
    }
  }

  function getHistoryKey(storeId) {
    return HISTORY_KEY_PREFIX + (storeId || 'MAG-A');
  }

  function loadStoreHistory(storeId) {
    try {
      var raw = window.localStorage.getItem(getHistoryKey(storeId));
      var parsed = raw ? JSON.parse(raw) : [];
      return Array.isArray(parsed) ? parsed : [];
    } catch (_e) {
      return [];
    }
  }

  function saveStoreHistory(storeId, list) {
    try {
      window.localStorage.setItem(getHistoryKey(storeId), JSON.stringify((list || []).slice(0, 25)));
    } catch (_e) {
      // ignore
    }
  }

  function persistCurrentConversation(storeId) {
    if (!localState.messages || localState.messages.length === 0) return;
    var list = loadStoreHistory(storeId);
    var convId = localState.activeConvId || 'conv_' + Date.now().toString(36);
    localState.activeConvId = convId;
    var firstUser = localState.messages.find(function (m) {
      return m.role === 'user';
    });
    var title = firstUser
      ? String(firstUser.text || '').slice(0, 60)
      : 'Conversation Opticien IA';
    var entry = {
      id: convId,
      store_id: storeId,
      title: title,
      updated_at: new Date().toISOString(),
      messages: localState.messages.slice(-30)
    };
    var idx = list.findIndex(function (c) {
      return c.id === convId;
    });
    if (idx >= 0) {
      list[idx] = entry;
    } else {
      list.unshift(entry);
    }
    saveStoreHistory(storeId, list);
  }

  function getCollectionForStore(collectionName, fallback, storeId) {
    var fb = window.OPTIGEST_FIREBASE;
    var list =
      fb && fb.localDb && typeof fb.localDb.seedIfEmpty === 'function'
        ? fb.localDb.seedIfEmpty(collectionName, fallback || [])
        : (fallback || []).slice();
    return list.filter(function (item) {
      if (!item) return false;
      var sid = item.store_id || item.storeId || 'MAG-A';
      return storeId === 'ALL' || sid === storeId;
    });
  }

  function buildStoreContextData(state) {
    var data = window.OPTIGEST_DATA || {};
    var fb = window.OPTIGEST_FIREBASE || {};
    var col = fb.COLLECTIONS || {};
    var storeId = state.storeId || 'MAG-A';

    var clients = getCollectionForStore(col.CLIENTS || 'clients', data.CLIENTS, storeId);
    var prescriptions = getCollectionForStore(col.PRESCRIPTIONS || 'prescriptions', data.PRESCRIPTIONS, storeId);
    var orders = getCollectionForStore(col.ORDERS || 'orders', data.ORDERS, storeId);
    var products = getCollectionForStore(col.PRODUCTS || 'products', data.PRODUCTS, storeId);
    var reminders = getCollectionForStore(col.REMINDERS || 'reminders', data.REMINDERS, storeId);
    var clientLedger = getCollectionForStore('client_ledger', data.CLIENT_LEDGER, storeId);
    var supplierLedger = getCollectionForStore('supplier_ledger', data.SUPPLIER_LEDGER, storeId);

    return {
      storeId: storeId,
      clients: clients,
      prescriptions: prescriptions,
      orders: orders,
      products: products,
      reminders: reminders,
      clientLedger: clientLedger,
      supplierLedger: supplierLedger
    };
  }

  function buildSystemInstruction(storeCtx, selectedContextValue) {
    var data = window.OPTIGEST_DATA || {};
    var stores = data.STORES || [];
    var storeObj =
      stores.find(function (s) {
        return s.id === storeCtx.storeId;
      }) || { id: storeCtx.storeId, name: storeCtx.storeId };

    var totalClientIn = storeCtx.clientLedger.reduce(function (sum, x) {
      return sum + (Number(x.received_mad) || 0);
    }, 0);
    var totalClientDue = storeCtx.clientLedger.reduce(function (sum, x) {
      return sum + Math.max(0, (Number(x.total_mad) || 0) - (Number(x.received_mad) || 0));
    }, 0);
    var totalSupOut = storeCtx.supplierLedger.reduce(function (sum, x) {
      return sum + (Number(x.paid_mad) || 0);
    }, 0);
    var readyOrders = storeCtx.orders.filter(function (o) {
      return o.status === 'Prête' || o.status === 'Prête en magasin';
    });
    var blockedOrders = storeCtx.orders.filter(function (o) {
      return o.dueState === 'blocked' || o.is_blocked;
    });
    var lowStockProducts = storeCtx.products.filter(function (p) {
      return Number(p.stock_qty || 0) <= Number(p.min_stock_threshold || 3);
    });
    var alertCounts =
      window.OPTIGEST_COMM && window.OPTIGEST_COMM.computeStoreAlertCounts
        ? window.OPTIGEST_COMM.computeStoreAlertCounts(storeCtx.storeId)
        : null;

    var summaryLines = [
      'Magasin actif (cloisonnement strict store_id) : ' + storeObj.name + ' (' + storeCtx.storeId + ').',
      'Nature de rédaction / ton demandé : ' + (localState.tone || TONES[0]) + '.',
      'Clients enregistrés : ' + storeCtx.clients.length + '.',
      'Prescriptions archivées : ' + storeCtx.prescriptions.length + '.',
      'Commandes totales : ' + storeCtx.orders.length + ' (prêtes non retirées : ' + readyOrders.length + ', bloquées : ' + blockedOrders.length + ').',
      'Produits / demandes catalogués : ' + storeCtx.products.length + ' (alertes stock bas / ruptures : ' + lowStockProducts.length + ').',
      'Rappels WhatsApp/SMS : ' + storeCtx.reminders.length + '.',
      'Comptabilité magasin : Encaissements clients = ' + Math.round(totalClientIn) + ' MAD, Dettes clients = ' + Math.round(totalClientDue) + ' MAD, Paiements fournisseurs = ' + Math.round(totalSupOut) + ' MAD, Solde net = ' + Math.round(totalClientIn - totalSupOut) + ' MAD.'
    ];

    if (alertCounts) {
      summaryLines.push(
        'Alertes temps réel par feuille : Commandes = ' +
          alertCounts.orders +
          ', Produits/Stock = ' +
          alertCounts.inventory +
          ', Livraisons prêtes = ' +
          alertCounts.deliveries +
          ', Paiements en retard/dus = ' +
          alertCounts.payments +
          ', Rappels en attente = ' +
          alertCounts.reminders +
          '.'
      );
    }

    if (readyOrders.length > 0 || blockedOrders.length > 0) {
      summaryLines.push(
        'Détail alertes Commandes : ' +
          JSON.stringify(
            readyOrders.concat(blockedOrders).slice(0, 8).map(function (o) {
              return { ref: o.ref, client: o.client || o.client_name, status: o.status, due_mad: o.dueMad || o.due_mad || 0 };
            })
          )
      );
    }

    if (lowStockProducts.length > 0) {
      summaryLines.push(
        'Détail alertes Stock : ' +
          JSON.stringify(
            lowStockProducts.slice(0, 8).map(function (p) {
              return { sku: p.sku, name: p.name, client: p.client_name || '', qty: p.stock_qty, min: p.min_stock_threshold };
            })
          )
      );
    }

    if (selectedContextValue) {
      var parts = selectedContextValue.split('::');
      var kind = parts[0];
      var targetId = parts[1];
      if (kind === 'client') {
        var cl = storeCtx.clients.find(function (c) {
          return c.id === targetId;
        });
        if (cl) {
          var clPrs = storeCtx.prescriptions.filter(function (p) {
            return p.client_id === cl.id || p.client_name === cl.full_name;
          });
          summaryLines.push('--- DOSSIER CLIENT LIÉ ---');
          summaryLines.push(JSON.stringify(cl));
          if (clPrs.length > 0) {
            summaryLines.push('Dernière prescription archivée : ' + JSON.stringify(clPrs[0]));
          }
        }
      } else if (kind === 'order') {
        var ord = storeCtx.orders.find(function (o) {
          return o.id === targetId || o.ref === targetId;
        });
        if (ord) {
          summaryLines.push('--- COMMANDE LIÉE ---');
          summaryLines.push(JSON.stringify(ord));
        }
      }
    }

    return [
      'Tu es « Agent Opticien IA », l’assistant expert d’OPTIGEST v3.0 pour un opticien-lunetier professionnel.',
      'Règles impératives :',
      '1. Posture professionnelle : précision technique optique (OD/OG, Sphère, Cylindre, Axe, Addition, Prisme, indices 1.5 / 1.6 / 1.67 / 1.74, traitements antireflet, anti-lumière bleue, photochromique/Transitions, polarisé, gammes Essilor Varilux/Crizal/Eyezen, Zeiss SmartLife/DriveSafe, Hoya Hoyalux/MiYOSMART).',
      '2. AUCUN diagnostic médical : ne pose jamais de diagnostic ophtalmologique et ne prescris jamais de traitement médical.',
      '3. ZÉRO invention : n’invente jamais de données, montants, corrections ou références absentes du contexte magasin fourni ci-dessous. Si une information manque, indique-le clairement.',
      '4. Structure tes réponses proprement en Markdown clair et concis (titres courts, listes à puces, gras).',
      '5. Devise : MAD. Langue : réponds en français professionnel (ou en arabe/darija si l’opticien te parle en arabe).',
      '',
      '=== CONTEXTE TEMPS RÉEL DU MAGASIN ACTIF ===',
      summaryLines.join('\n')
    ].join('\n');
  }

  function renderMarkdown(md) {
    var escaped = escapeHtml(md || '');
    var lines = escaped.split(/\r?\n/);
    var html = [];
    var inList = false;

    function inlineFormat(s) {
      return s
        .replace(/`([^`]+)`/g, '<code>$1</code>')
        .replace(/\*\*([^*]+)\*\*/g, '<strong>$1</strong>')
        .replace(/\*([^*]+)\*/g, '<em>$1</em>');
    }

    lines.forEach(function (line) {
      var trimmed = line.trim();
      if (!trimmed) {
        if (inList) {
          html.push('</ul>');
          inList = false;
        }
        return;
      }
      if (/^#{1,4}\s+/.test(trimmed)) {
        if (inList) {
          html.push('</ul>');
          inList = false;
        }
        var level = trimmed.match(/^#+/)[0].length;
        var text = trimmed.replace(/^#+\s+/, '');
        html.push('<h' + Math.min(4, level + 1) + '>' + inlineFormat(text) + '</h' + Math.min(4, level + 1) + '>');
        return;
      }
      if (/^[-*•]\s+/.test(trimmed) || /^\d+\.\s+/.test(trimmed)) {
        if (!inList) {
          html.push('<ul>');
          inList = true;
        }
        var itemText = trimmed.replace(/^([-*•]|\d+\.)\s+/, '');
        html.push('<li>' + inlineFormat(itemText) + '</li>');
        return;
      }
      if (inList) {
        html.push('</ul>');
        inList = false;
      }
      html.push('<p>' + inlineFormat(trimmed) + '</p>');
    });

    if (inList) {
      html.push('</ul>');
    }
    return html.join('');
  }

  function copyText(text, onNotify) {
    var val = String(text || '');
    if (navigator.clipboard && typeof navigator.clipboard.writeText === 'function') {
      navigator.clipboard.writeText(val).then(
        function () {
          if (onNotify) onNotify('Réponse copiée dans le presse-papiers.');
        },
        function () {
          if (onNotify) onNotify('Copie effectuée.');
        }
      );
      return;
    }
    try {
      var ta = document.createElement('textarea');
      ta.value = val;
      ta.style.position = 'fixed';
      ta.style.opacity = '0';
      document.body.appendChild(ta);
      ta.select();
      document.execCommand('copy');
      document.body.removeChild(ta);
      if (onNotify) onNotify('Réponse copiée dans le presse-papiers.');
    } catch (_e) {
      // ignore
    }
  }

  function printOrDownloadAdvice(text, storeName) {
    var w = window.open('', '_blank', 'width=820,height=700');
    if (!w) return;
    w.document.write(
      '<!DOCTYPE html><html lang="fr"><head><meta charset="UTF-8">' +
        '<title>OPTIGEST — Fiche Conseil Agent Opticien IA</title>' +
        '<style>body{font-family:Segoe UI,Arial,sans-serif;padding:28px;color:#102A32;line-height:1.55;}' +
        '.hdr{display:flex;align-items:center;gap:14px;border-bottom:2px solid #FC7519;padding-bottom:12px;margin-bottom:18px;}' +
        '.hdr img{width:54px;height:54px;border-radius:50%;object-fit:cover;border:2px solid #FC7519;}' +
        'h1{margin:0;font-size:18px;} .sub{font-size:12px;color:#475569;}' +
        '.note{margin-top:24px;padding:10px;background:#FFF7ED;border:1px solid #FDBA74;font-size:11.5px;border-radius:6px;}' +
        '</style></head><body>' +
        '<div class="hdr"><img src="' +
        AVATAR_SRC +
        '" alt="Agent Opticien IA"><div><h1>OPTIGEST — Fiche Agent Opticien IA</h1>' +
        '<div class="sub">Magasin : ' +
        escapeHtml(storeName || 'OPTIGEST') +
        ' · ' +
        escapeHtml(formatDateTimeFr(new Date().toISOString())) +
        '</div></div></div>' +
        '<div>' +
        renderMarkdown(text) +
        '</div>' +
        '<div class="note">Document généré par OPTIGEST — Appui technique et commercial optique, sans diagnostic médical.</div>' +
        '</body></html>'
    );
    w.document.close();
    w.focus();
    w.print();
  }

  function transferToReminders(messageText, state, storeCtx, onNavigate, onNotify) {
    var fb = window.OPTIGEST_FIREBASE;
    var data = window.OPTIGEST_DATA || {};
    var targetClient = null;
    var orderRef = 'IA-' + String(Date.now()).slice(-4);

    if (localState.selectedContextValue) {
      var parts = localState.selectedContextValue.split('::');
      if (parts[0] === 'client') {
        targetClient = storeCtx.clients.find(function (c) {
          return c.id === parts[1];
        });
      } else if (parts[0] === 'order') {
        var ord = storeCtx.orders.find(function (o) {
          return o.id === parts[1] || o.ref === parts[1];
        });
        if (ord) {
          orderRef = ord.ref || orderRef;
          targetClient = storeCtx.clients.find(function (c) {
            return c.id === ord.client_id || c.full_name === ord.client_name;
          }) || { id: ord.client_id || 'cli_ia', full_name: ord.client_name || 'Client', phone: '' };
        }
      }
    }

    if (!targetClient && storeCtx.clients.length > 0) {
      targetClient = storeCtx.clients[0];
    }

    var today = new Date();
    var ymd =
      today.getFullYear() +
      '-' +
      String(today.getMonth() + 1).padStart(2, '0') +
      '-' +
      String(today.getDate()).padStart(2, '0');

    var newRem = {
      id: 'rem_ia_' + Date.now().toString(36),
      tenant_id: state.tenantId || 'demo-tenant',
      store_id: state.storeId === 'ALL' ? 'MAG-A' : state.storeId,
      order_ref: orderRef,
      client_id: targetClient ? targetClient.id : 'cli_ia',
      client_name: targetClient ? targetClient.full_name : 'Client à préciser',
      first_name: targetClient ? targetClient.first_name || '' : '',
      last_name: targetClient ? targetClient.last_name || '' : '',
      phone: targetClient ? targetClient.phone || '' : '',
      visit_date: ymd,
      channel: 'WhatsApp',
      reminder_type: 'Message Agent IA',
      scheduled_date: ymd,
      due_mad: 0,
      status: 'À envoyer',
      message: String(messageText || '').replace(/\*\*/g, '').trim()
    };

    if (fb && fb.localDb) {
      var list = fb.localDb.getAll(fb.COLLECTIONS.REMINDERS);
      if (!list || list.length === 0) {
        list = (data.REMINDERS || []).slice();
      }
      fb.localDb.saveAll(fb.COLLECTIONS.REMINDERS, [newRem].concat(list));
    }

    if (onNotify) {
      onNotify('Message transféré vers Rappels WhatsApp & SMS (' + newRem.client_name + ').');
    }
    if (onNavigate) {
      onNavigate('reminders');
    }
  }

  function callGeminiApi(promptText, state, storeCtx, settings) {
    var modelId = encodeURIComponent(settings.modelId || DEFAULT_MODEL_ID);
    var apiKey = encodeURIComponent(settings.apiKey);
    var url =
      'https://generativelanguage.googleapis.com/v1beta/models/' +
      modelId +
      ':generateContent?key=' +
      apiKey;

    var contents = [];
    localState.messages.forEach(function (m) {
      if (m.role === 'user' || m.role === 'assistant') {
        contents.push({
          role: m.role === 'assistant' ? 'model' : 'user',
          parts: [{ text: m.text }]
        });
      }
    });
    contents.push({
      role: 'user',
      parts: [{ text: promptText }]
    });

    var controller = typeof AbortController !== 'undefined' ? new AbortController() : null;
    var timeoutId = controller
      ? window.setTimeout(function () {
          controller.abort();
        }, 25000)
      : null;

    var body = {
      systemInstruction: {
        parts: [{ text: buildStoreContextAndPrompt(storeCtx) }]
      },
      contents: contents,
      generationConfig: {
        temperature: 0.4,
        maxOutputTokens: 1200
      }
    };

    function buildStoreContextAndPrompt(ctx) {
      return buildSystemInstruction(ctx, localState.selectedContextValue);
    }

    return fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
      signal: controller ? controller.signal : undefined
    })
      .then(function (res) {
        if (timeoutId) window.clearTimeout(timeoutId);
        return res.json().then(function (json) {
          if (!res.ok) {
            var apiMsg = (json && json.error && json.error.message) || 'Erreur HTTP ' + res.status;
            if (res.status === 401 || res.status === 403) {
              throw new Error('Clé API Gemini invalide ou non autorisée (' + apiMsg + ').');
            }
            if (res.status === 404) {
              throw new Error('Modèle « ' + settings.modelId + ' » introuvable. Modifiez l’ID du modèle dans Paramètres IA.');
            }
            if (res.status === 429) {
              throw new Error('Quota Gemini atteint temporairement. Patientez quelques secondes ou changez de modèle.');
            }
            throw new Error(apiMsg);
          }
          var candidate = json && json.candidates && json.candidates[0];
          var parts = candidate && candidate.content && candidate.content.parts;
          var replyText = parts && parts.length > 0 ? parts.map(function (p) { return p.text || ''; }).join('\n') : '';
          if (!replyText) {
            throw new Error('Réponse vide reçue depuis Gemini.');
          }
          return replyText;
        });
      })
      .catch(function (err) {
        if (timeoutId) window.clearTimeout(timeoutId);
        if (err && err.name === 'AbortError') {
          throw new Error('Délai d’attente dépassé (25s). Vérifiez votre connexion internet et réessayez.');
        }
        if (err instanceof TypeError) {
          throw new Error('Coupure réseau ou accès Gemini bloqué. Vérifiez votre connexion internet.');
        }
        throw err;
      });
  }

  function renderAiAgentPage(container, state, handlers) {
    var data = window.OPTIGEST_DATA || {};
    var storesList = state.stores && state.stores.length > 0 ? state.stores : data.STORES || [];
    var activeStore =
      storesList.find(function (s) {
        return s.id === state.storeId;
      }) || storesList[0] || { id: state.storeId, name: state.storeId };

    var settings = loadSettings();
    var storeCtx = buildStoreContextData(state);
    var historyList = loadStoreHistory(state.storeId);
    var hasApiKey = Boolean(settings.apiKey && settings.apiKey.trim());

    var contextOptions =
      '<option value="">-- Contexte libre (' +
      escapeHtml(activeStore.shortName || activeStore.name) +
      ') --</option>';

    if (storeCtx.clients.length > 0) {
      contextOptions += '<optgroup label="Clients du magasin">';
      storeCtx.clients.slice(0, 30).forEach(function (c) {
        var val = 'client::' + c.id;
        var sel = localState.selectedContextValue === val ? ' selected' : '';
        contextOptions +=
          '<option value="' + escapeHtml(val) + '"' + sel + '>' + escapeHtml(c.full_name) + '</option>';
      });
      contextOptions += '</optgroup>';
    }

    if (storeCtx.orders.length > 0) {
      contextOptions += '<optgroup label="Commandes du magasin">';
      storeCtx.orders.slice(0, 30).forEach(function (o) {
        var val = 'order::' + o.id;
        var sel = localState.selectedContextValue === val ? ' selected' : '';
        contextOptions +=
          '<option value="' +
          escapeHtml(val) +
          '"' +
          sel +
          '>' +
          escapeHtml(o.ref + ' — ' + (o.client_name || 'Client')) +
          '</option>';
      });
      contextOptions += '</optgroup>';
    }

    var messagesHtml = '';
    if (localState.messages.length === 0) {
      messagesHtml =
        '<div class="ai-hub-welcome">' +
        '<img src="' +
        AVATAR_SRC +
        '" alt="Agent Opticien IA" class="ai-hub-avatar-hero">' +
        '<h2 style="margin:0 0 8px;font-size:20px;">Bonjour, je suis votre Agent Opticien IA</h2>' +
        '<p style="margin:0 0 14px;color:var(--color-text-secondary);font-size:13.5px;">' +
        'Connecté au magasin <strong>' +
        escapeHtml(activeStore.name) +
        '</strong> · Modèle actif : <code>' +
        escapeHtml(settings.modelId) +
        '</code>. Posez vos questions sur les verres, montures, relances clients ou chiffres du magasin.' +
        '</p>' +
        (!hasApiKey
          ? '<button type="button" class="btn btn--secondary" id="ai-open-settings-hero">Configurer la clé API Gemini</button>'
          : '') +
        '</div>';
    } else {
      messagesHtml = localState.messages
        .map(function (msg, idx) {
          if (msg.role === 'user') {
            return (
              '<div class="ai-hub-msg ai-hub-msg--user">' +
              '<div class="ai-hub-bubble">' +
              escapeHtml(msg.text).replace(/\n/g, '<br>') +
              '</div>' +
              '</div>'
            );
          }
          return (
            '<div class="ai-hub-msg ai-hub-msg--assistant">' +
            '<img src="' +
            AVATAR_SRC +
            '" alt="Agent Opticien IA" class="ai-hub-avatar-sm">' +
            '<div style="flex:1;min-width:0;">' +
            '<div class="ai-hub-bubble ai-hub-markdown">' +
            renderMarkdown(msg.text) +
            '</div>' +
            '<div class="ai-hub-msg-actions">' +
            '<button type="button" class="btn btn--secondary btn--sm" data-ai-copy="' +
            idx +
            '">Copier</button>' +
            '<button type="button" class="btn btn--primary btn--sm" data-ai-direct-wa="' +
            idx +
            '">WhatsApp</button>' +
            '<button type="button" class="btn btn--secondary btn--sm" data-ai-direct-sms="' +
            idx +
            '">SMS</button>' +
            '<button type="button" class="btn btn--primary btn--sm" data-ai-send-rem="' +
            idx +
            '">Envoyer vers Rappels WhatsApp &amp; SMS</button>' +
            '<button type="button" class="btn btn--secondary btn--sm" data-ai-print="' +
            idx +
            '">Télécharger / Imprimer</button>' +
            '</div>' +
            '</div>' +
            '</div>'
          );
        })
        .join('');

      if (localState.isSending) {
        messagesHtml +=
          '<div class="ai-hub-msg ai-hub-msg--assistant">' +
          '<img src="' +
          AVATAR_SRC +
          '" alt="Agent Opticien IA" class="ai-hub-avatar-sm">' +
          '<div class="ai-hub-bubble">Réflexion en cours avec <code>' +
          escapeHtml(settings.modelId) +
          '</code>...</div>' +
          '</div>';
      }
    }

    var errorBannerHtml = localState.lastError
      ? '<div class="prs-feedback prs-feedback--error" style="margin:0 16px 10px;display:flex;align-items:center;justify-content:space-between;gap:10px;flex-wrap:wrap;">' +
        '<span>' +
        escapeHtml(localState.lastError) +
        '</span>' +
        '<div style="display:flex;gap:8px;">' +
        (localState.lastFailedPrompt
          ? '<button type="button" class="btn btn--primary btn--sm" id="ai-retry-btn">Réessayer</button>'
          : '') +
        '<button type="button" class="btn btn--secondary btn--sm" id="ai-err-settings-btn">Paramètres IA</button>' +
        '</div>' +
        '</div>'
      : '';

    var settingsModalHtml = localState.settingsOpen
      ? '<div class="modal-backdrop" id="ai-settings-backdrop">' +
        '<div class="modal-card" id="ai-settings-modal" role="dialog" aria-modal="true" aria-labelledby="ai-settings-title">' +
        '<div class="modal-card__header">' +
        '<h2 class="modal-card__title" id="ai-settings-title">Paramètres Moteur Gemini</h2>' +
        '<button type="button" class="btn btn--ghost btn--sm" id="ai-settings-close" aria-label="Fermer">✕</button>' +
        '</div>' +
        '<form id="ai-settings-form" class="modal-form">' +
        '<div class="modal-form__grid">' +
        '<div class="modal-form__field modal-form__field--full">' +
        '<label for="ai-cfg-model">ID du modèle Gemini</label>' +
        '<input type="text" id="ai-cfg-model" required value="' +
        escapeHtml(settings.modelId) +
        '" placeholder="gemini-3.5-flash-lite">' +
        '<small style="color:var(--color-text-muted);display:block;margin-top:4px;">Par défaut : <code>gemini-3.5-flash-lite</code> (modifiable à tout moment selon votre quota Google AI Studio, ex. <code>gemini-2.5-flash-lite</code>).</small>' +
        '</div>' +
        '<div class="modal-form__field modal-form__field--full">' +
        '<label for="ai-cfg-key">Clé API Google Gemini</label>' +
        '<input type="password" id="ai-cfg-key" autocomplete="off" value="' +
        escapeHtml(settings.apiKey) +
        '" placeholder="AIza...">' +
        '<small style="color:var(--color-text-muted);display:block;margin-top:4px;">Aucune clé n’est stockée dans le code GitHub. Par défaut, conservée uniquement pour la session en cours.</small>' +
        '</div>' +
        '<div class="modal-form__field modal-form__field--full">' +
        '<label style="display:flex;align-items:center;gap:8px;cursor:pointer;">' +
        '<input type="checkbox" id="ai-cfg-remember"' +
        (settings.rememberLocal ? ' checked' : '') +
        '> Mémoriser sur cet appareil (navigateur local)' +
        '</label>' +
        '</div>' +
        '</div>' +
        '<div class="modal-form__actions">' +
        '<button type="button" class="btn btn--ghost" id="ai-settings-cancel">Annuler</button>' +
        '<button type="submit" class="btn btn--primary">Enregistrer</button>' +
        '</div>' +
        '</form>' +
        '</div>' +
        '</div>'
      : '';

    var historyModalHtml = localState.historyOpen
      ? '<div class="modal-backdrop" id="ai-history-backdrop">' +
        '<div class="modal-card" id="ai-history-modal" role="dialog" aria-modal="true" aria-labelledby="ai-history-title">' +
        '<div class="modal-card__header">' +
        '<h2 class="modal-card__title" id="ai-history-title">Historique (' +
        escapeHtml(activeStore.shortName || activeStore.name) +
        ')</h2>' +
        '<button type="button" class="btn btn--ghost btn--sm" id="ai-history-close" aria-label="Fermer">✕</button>' +
        '</div>' +
        '<div style="padding:16px;display:grid;gap:10px;max-height:60vh;overflow-y:auto;">' +
        (historyList.length === 0
          ? '<p style="color:var(--color-text-muted);margin:0;">Aucune conversation enregistrée pour ce magasin.</p>'
          : historyList
              .map(function (conv) {
                return (
                  '<div style="display:flex;align-items:center;justify-content:space-between;gap:10px;padding:10px 12px;border:1px solid var(--color-border);border-radius:8px;background:var(--color-bg);">' +
                  '<div style="min-width:0;">' +
                  '<div style="font-weight:700;font-size:13px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;">' +
                  escapeHtml(conv.title) +
                  '</div>' +
                  '<div style="font-size:11.5px;color:var(--color-text-muted);">' +
                  escapeHtml(formatDateTimeFr(conv.updated_at)) +
                  ' · ' +
                  conv.messages.length +
                  ' message(s)</div>' +
                  '</div>' +
                  '<div style="display:flex;gap:6px;flex-shrink:0;">' +
                  '<button type="button" class="btn btn--primary btn--sm" data-ai-load-conv="' +
                  escapeHtml(conv.id) +
                  '">Ouvrir</button>' +
                  '<button type="button" class="btn btn--danger-outline btn--sm" data-ai-del-conv="' +
                  escapeHtml(conv.id) +
                  '">Suppr.</button>' +
                  '</div>' +
                  '</div>'
                );
              })
              .join('')) +
        '</div>' +
        '</div>' +
        '</div>'
      : '';

    container.innerHTML =
      '<div class="ai-hub-header">' +
      '<div class="ai-hub-header__identity">' +
      '<img src="' +
      AVATAR_SRC +
      '" alt="Agent Opticien IA" class="ai-hub-avatar-lg">' +
      '<div>' +
      '<h1 class="page-title" style="margin:0;font-size:20px;">Agent Opticien IA</h1>' +
      '<div class="ai-hub-badges">' +
      '<span class="status-badge status-badge--avance">' +
      escapeHtml(activeStore.shortName || activeStore.name) +
      '</span>' +
      '<span class="status-badge status-badge--prete" id="ai-model-badge">' +
      escapeHtml(settings.modelId) +
      '</span>' +
      '<span class="status-badge ' +
      (hasApiKey ? 'status-badge--livree' : 'status-badge--atelier') +
      '" id="ai-conn-badge"><span class="status-badge__dot" aria-hidden="true"></span>' +
      (hasApiKey ? 'Connecté (clé prête)' : 'Clé API requise') +
      '</span>' +
      '</div>' +
      '</div>' +
      '</div>' +
      '<div class="page-header__actions" style="display:flex;gap:8px;flex-wrap:wrap;">' +
      '<button type="button" class="btn btn--primary btn--sm" id="ai-new-conv-btn">Nouvelle conversation</button>' +
      '<button type="button" class="btn btn--secondary btn--sm" id="ai-history-btn">Historique (' +
      historyList.length +
      ')</button>' +
      '<button type="button" class="btn btn--secondary btn--sm" id="ai-settings-btn">Paramètres IA</button>' +
      '</div>' +
      '</div>' +
      '<div class="ai-hub-layout">' +
      '<aside class="ai-hub-sidebar" aria-label="Actions rapides Agent IA">' +
      (function () {
        var ac =
          window.OPTIGEST_COMM && window.OPTIGEST_COMM.computeStoreAlertCounts
            ? window.OPTIGEST_COMM.computeStoreAlertCounts(state.storeId)
            : { orders: 0, inventory: 0, deliveries: 0, payments: 0, reminders: 0, total: 0 };
        return (
          '<article class="alerts-box" style="margin-bottom:0;" aria-label="Alertes du magasin actif">' +
          '<div class="alerts-box__header" style="margin-bottom:6px;">' +
          '<h2 class="alerts-box__title">Alertes actives (' +
          ac.total +
          ')</h2>' +
          '</div>' +
          '<div style="display:grid;gap:4px;font-size:12.5px;margin-bottom:8px;">' +
          '<div>Commandes prêtes / bloquées : <strong>' + ac.orders + '</strong></div>' +
          '<div>Stock bas / ruptures : <strong>' + ac.inventory + '</strong></div>' +
          '<div>Livraisons prêtes : <strong>' + ac.deliveries + '</strong></div>' +
          '<div>Paiements en retard / dus : <strong>' + ac.payments + '</strong></div>' +
          '<div>Rappels à envoyer : <strong>' + ac.reminders + '</strong></div>' +
          '</div>' +
          '<button type="button" class="btn btn--primary btn--sm" style="width:100%;" data-ai-quick="alertes">Analyser toutes les alertes</button>' +
          '</article>'
        );
      })() +
      '<article class="panel-card">' +
      '<div class="panel-card__header"><div><h2 class="panel-card__title">Actions rapides</h2><p class="panel-card__subtitle">Nouvelles tâches OPTIGEST</p></div></div>' +
      '<div class="panel-card__body" style="padding:12px;display:grid;gap:8px;">' +
      '<button type="button" class="ai-hub-quick-btn" data-ai-quick="verres">' +
      '<span class="ai-hub-quick-btn__title">Conseil verres &amp; Couleurs</span>' +
      '<span class="ai-hub-quick-btn__desc">Indice, géométrie, traitements et couleurs/dégradés adaptés au budget (MAD).</span>' +
      '</button>' +
      '<button type="button" class="ai-hub-quick-btn" data-ai-quick="relances">' +
      '<span class="ai-hub-quick-btn__title">Relances WhatsApp &amp; SMS</span>' +
      '<span class="ai-hub-quick-btn__desc">Message prêt selon le ton choisi pour envoi gratuit ou transfert vers Rappels.</span>' +
      '</button>' +
      '<button type="button" class="ai-hub-quick-btn" data-ai-quick="stock">' +
      '<span class="ai-hub-quick-btn__title">Stock &amp; Ruptures</span>' +
      '<span class="ai-hub-quick-btn__desc">Vérifier les ruptures, proposer des alternatives en stock et notifier les clients.</span>' +
      '</button>' +
      '<button type="button" class="ai-hub-quick-btn" data-ai-quick="livraisons">' +
      '<span class="ai-hub-quick-btn__title">Livraisons &amp; Retraits</span>' +
      '<span class="ai-hub-quick-btn__desc">Équipements prêts avec contrôle qualité OK et retraits à planifier.</span>' +
      '</button>' +
      '<button type="button" class="ai-hub-quick-btn" data-ai-quick="compta">' +
      '<span class="ai-hub-quick-btn__title">Paiements &amp; Comptabilité</span>' +
      '<span class="ai-hub-quick-btn__desc">Factures en retard, encaissements, dettes clients/fournisseurs et solde net.</span>' +
      '</button>' +
      '</div>' +
      '</article>' +
      '<div class="ai-guardrail-box" role="note">' +
      '<strong>Garde-fou métier</strong>' +
      'Aucun diagnostic médical. L’agent s’appuie uniquement sur les données réelles du magasin <code>' +
      escapeHtml(state.storeId) +
      '</code>.' +
      '</div>' +
      '</aside>' +
      '<section class="panel-card ai-hub-chat-card" aria-label="Conversation Agent Opticien IA">' +
      '<div class="ai-hub-messages" id="ai-messages-scroll">' +
      messagesHtml +
      '</div>' +
      errorBannerHtml +
      '<div class="ai-hub-composer">' +
      '<div class="ai-hub-composer__toolbar">' +
      '<label for="ai-tone-select" class="shell-card__meta-label" style="margin:0;">Ton :</label>' +
      '<select id="ai-tone-select" class="clients-toolbar__search" style="min-width:170px;max-width:220px;">' +
      TONES.map(function (t) {
        return '<option value="' + escapeHtml(t) + '"' + (localState.tone === t ? ' selected' : '') + '>' + escapeHtml(t) + '</option>';
      }).join('') +
      '</select>' +
      '<label for="ai-context-select" class="shell-card__meta-label" style="margin:0;">Contexte :</label>' +
      '<select id="ai-context-select" class="clients-toolbar__search" style="min-width:170px;max-width:230px;">' +
      contextOptions +
      '</select>' +
      '<label for="ai-mic-lang" class="shell-card__meta-label" style="margin:0;">Dictée :</label>' +
      '<select id="ai-mic-lang" class="clients-toolbar__search" style="width:auto;">' +
      '<option value="fr-FR"' +
      (localState.micLang === 'fr-FR' ? ' selected' : '') +
      '>FR (fr-FR)</option>' +
      '<option value="ar-MA"' +
      (localState.micLang === 'ar-MA' ? ' selected' : '') +
      '>AR (ar-MA)</option>' +
      '</select>' +
      '<button type="button" id="ai-mic-btn" class="btn btn--secondary btn--sm ai-hub-mic-btn' +
      (localState.isListening ? ' is-listening' : '') +
      '" title="Dictée vocale gratuite">' +
      (localState.isListening ? 'Stop micro' : 'Micro') +
      '</button>' +
      '<button type="button" id="ai-clear-input-btn" class="btn btn--secondary btn--sm" title="Effacer le texte saisi ou dicté"' +
      (localState.isSending ? ' disabled' : '') +
      '>Effacer</button>' +
      '<button type="button" id="ai-send-btn" class="btn btn--primary btn--sm"' +
      (localState.isSending ? ' disabled' : '') +
      '>' +
      (localState.isSending ? 'Envoi...' : 'Envoyer') +
      '</button>' +
      '</div>' +
      (localState.micNotice
        ? '<div style="font-size:12px;color:#B91C1C;font-weight:600;">' +
          escapeHtml(localState.micNotice) +
          '</div>'
        : '') +
      '<div class="ai-hub-composer__row">' +
      '<textarea id="ai-prompt-input" class="ai-hub-composer__textarea" rows="3" style="width:100%;min-height:78px;" placeholder="Posez votre question optique, demandez un conseil verre ou un message client..."' +
      (localState.isSending ? ' disabled' : '') +
      '>' +
      escapeHtml(localState.draftText) +
      '</textarea>' +
      '</div>' +
      '</div>' +
      '</section>' +
      '</div>' +
      settingsModalHtml +
      historyModalHtml;

    var msgScroll = document.getElementById('ai-messages-scroll');
    if (msgScroll) {
      msgScroll.scrollTop = msgScroll.scrollHeight;
    }

    var promptInput = document.getElementById('ai-prompt-input');
    if (promptInput) {
      promptInput.addEventListener('input', function () {
        localState.draftText = promptInput.value;
      });
      promptInput.addEventListener('keydown', function (e) {
        if (e.key === 'Enter' && !e.shiftKey) {
          e.preventDefault();
          sendUserPrompt(promptInput.value);
        }
      });
    }

    var ctxSelect = document.getElementById('ai-context-select');
    if (ctxSelect) {
      ctxSelect.addEventListener('change', function () {
        localState.selectedContextValue = ctxSelect.value;
      });
    }

    var micLangSel = document.getElementById('ai-mic-lang');
    if (micLangSel) {
      micLangSel.addEventListener('change', function () {
        localState.micLang = micLangSel.value;
      });
    }

    function sendUserPrompt(rawPrompt) {
      var text = String(rawPrompt || '').trim();
      if (!text || localState.isSending) return;

      var curSettings = loadSettings();
      if (!curSettings.apiKey || !curSettings.apiKey.trim()) {
        localState.lastError = 'Aucune clé API Gemini configurée. Cliquez sur « Paramètres IA » pour saisir votre clé.';
        localState.lastFailedPrompt = text;
        localState.settingsOpen = true;
        renderAiAgentPage(container, state, handlers);
        return;
      }

      localState.lastError = '';
      localState.lastFailedPrompt = '';
      localState.draftText = '';
      localState.messages.push({ role: 'user', text: text });
      localState.isSending = true;
      renderAiAgentPage(container, state, handlers);

      callGeminiApi(text, state, storeCtx, curSettings)
        .then(function (reply) {
          localState.isSending = false;
          localState.messages.push({ role: 'assistant', text: reply });
          persistCurrentConversation(state.storeId);
          renderAiAgentPage(container, state, handlers);
        })
        .catch(function (err) {
          localState.isSending = false;
          localState.lastError = (err && err.message) || 'Erreur lors de la communication avec Gemini.';
          localState.lastFailedPrompt = text;
          renderAiAgentPage(container, state, handlers);
        });
    }

    var sendBtn = document.getElementById('ai-send-btn');
    if (sendBtn && promptInput) {
      sendBtn.addEventListener('click', function () {
        sendUserPrompt(promptInput.value);
      });
    }

    var retryBtn = document.getElementById('ai-retry-btn');
    if (retryBtn) {
      retryBtn.addEventListener('click', function () {
        var retryText = localState.lastFailedPrompt;
        if (!retryText) return;
        // Remove duplicate last user message if already added
        if (
          localState.messages.length > 0 &&
          localState.messages[localState.messages.length - 1].role === 'user' &&
          localState.messages[localState.messages.length - 1].text === retryText
        ) {
          localState.messages.pop();
        }
        sendUserPrompt(retryText);
      });
    }

    var clearInputBtn = document.getElementById('ai-clear-input-btn');
    if (clearInputBtn) {
      clearInputBtn.addEventListener('click', function () {
        if (localState.isListening && localState.recognition) {
          try { localState.recognition.stop(); } catch (_e) {}
          localState.isListening = false;
        }
        localState.draftText = '';
        localState.micNotice = '';
        localState.lastError = '';
        var el = document.getElementById('ai-prompt-input');
        if (el) {
          el.value = '';
          el.focus();
        }
        if (handlers && handlers.onNotify) {
          handlers.onNotify('Zone de saisie Agent IA effacée.');
        }
      });
    }

    var micBtn = document.getElementById('ai-mic-btn');
    if (micBtn) {
      micBtn.addEventListener('click', function () {
        var SpeechRec = window.SpeechRecognition || window.webkitSpeechRecognition;
        if (!SpeechRec) {
          localState.micNotice = 'La dictée vocale n’est pas supportée par ce navigateur. Utilisez Chrome ou Edge récent.';
          renderAiAgentPage(container, state, handlers);
          return;
        }
        if (localState.isListening && localState.recognition) {
          localState.wantListening = false;
          localState.isListening = false;
          try { localState.recognition.stop(); } catch (_e) {}
          micBtn.classList.remove('is-listening');
          micBtn.textContent = 'Micro';
          return;
        }

        var committedText = localState.draftText ? localState.draftText.trim() : '';
        localState.wantListening = true;
        localState.micNotice = '';

        function startAgentRec() {
          if (!localState.wantListening) return;
          try {
            var rec = new SpeechRec();
            rec.lang = localState.micLang || 'fr-FR';
            rec.interimResults = true;
            rec.continuous = true;
            rec.maxAlternatives = 1;

            rec.onstart = function () {
              localState.isListening = true;
              var curBtn = document.getElementById('ai-mic-btn');
              if (curBtn) {
                curBtn.classList.add('is-listening');
                curBtn.textContent = 'Stop micro';
              }
            };

            rec.onresult = function (event) {
              var interim = '';
              function normalizeVoiceNewlines(txt) {
                var s = String(txt || '');
                if (typeof s.normalize === 'function') {
                  s = s.normalize('NFC');
                }
                return s
                  .replace(/(?:^|[\s,.;:!?]+)(?:(?:aller|retour(?:ner)?|passe[rz]?|mets?|mettre|revenir|reviens|va|vas|allez)\s+)?(?:[àaÀA]\s+la\s+(?:lignes?|libne|line|linge)|sur\s+la\s+ligne|ligne\s+suivante|(?:à\s+l['’])?alin[ée]a|(?:nouvelle|saut\s+de)\s+ligne)[.,;:!?]*(?=\s|$)/gi, '\n')
                  .replace(/[ \t]*\n[ \t]*/g, '\n')
                  .replace(/^[ \t]+/, '');
              }
              function appendSpoken(base, segText) {
                var cleanSeg = String(segText || '').replace(/^[ \t]+|[ \t]+$/g, '');
                if (!cleanSeg) return base;
                var joined = !base
                  ? cleanSeg
                  : base.slice(-1) === '\n'
                  ? base + cleanSeg
                  : base + ' ' + cleanSeg;
                return normalizeVoiceNewlines(joined);
              }
              for (var i = event.resultIndex; i < event.results.length; i++) {
                var seg = String(event.results[i][0].transcript || '').trim();
                if (!seg) continue;
                if (event.results[i].isFinal) {
                  committedText = appendSpoken(committedText, seg);
                } else {
                  interim = appendSpoken(interim, seg);
                }
              }
              localState.draftText = interim ? appendSpoken(committedText, interim) : committedText;
              var el = document.getElementById('ai-prompt-input');
              if (el) {
                el.value = localState.draftText;
                el.scrollTop = el.scrollHeight;
              }
            };

            rec.onerror = function (ev) {
              var errCode = ev && ev.error ? ev.error : '';
              if (errCode === 'no-speech' || errCode === 'aborted') {
                return;
              }
              localState.wantListening = false;
              localState.isListening = false;
              localState.micNotice =
                errCode === 'not-allowed' || errCode === 'service-not-allowed'
                  ? 'Accès au microphone refusé. Autorisez le micro dans les paramètres du navigateur.'
                  : 'Erreur dictée vocale (' + (errCode || 'inconnue') + ').';
              renderAiAgentPage(container, state, handlers);
            };

            rec.onend = function () {
              if (localState.wantListening) {
                window.setTimeout(function () {
                  if (localState.wantListening) startAgentRec();
                }, 120);
                return;
              }
              localState.isListening = false;
              var curBtn = document.getElementById('ai-mic-btn');
              if (curBtn) {
                curBtn.classList.remove('is-listening');
                curBtn.textContent = 'Micro';
              }
            };

            localState.recognition = rec;
            rec.start();
          } catch (_err) {
            localState.wantListening = false;
            localState.isListening = false;
            localState.micNotice = 'Impossible de démarrer la dictée vocale sur cet appareil.';
            renderAiAgentPage(container, state, handlers);
          }
        }

        startAgentRec();
      });
    }

    var toneSel = document.getElementById('ai-tone-select');
    if (toneSel) {
      toneSel.addEventListener('change', function () {
        localState.tone = toneSel.value;
      });
    }

    var QUICK_PROMPTS = {
      alertes:
        'Analyse toutes les alertes actives du magasin (commandes prêtes ou bloquées, stock bas/ruptures, livraisons prêtes, factures en retard/dues) et donne un plan d’action priorisé.',
      verres:
        'Recommande le meilleur choix de verres (indice, géométrie, traitements Essilor / Zeiss / Hoya) et de monture/couleur (y compris dégradés) pour le contexte sélectionné, sans diagnostic médical.',
      relances:
        'Rédige un message WhatsApp / SMS prêt à envoyer pour relancer le client sélectionné selon le ton choisi (' +
        localState.tone +
        ').',
      stock:
        'Analyse les références en rupture ou stock bas du magasin actif, propose des alternatives en stock et rédige un message pour prévenir les clients concernés.',
      livraisons:
        'Fais le point sur les livraisons prêtes avec contrôle qualité OK et propose le message de retrait pour les clients concernés.',
      compta:
        'Présente un point comptable et paiements clair pour le magasin actif : factures en retard, encaissements clients, dettes clients/fournisseurs et solde net en MAD.'
    };

    container.querySelectorAll('[data-ai-quick]').forEach(function (btn) {
      btn.addEventListener('click', function () {
        var key = btn.getAttribute('data-ai-quick');
        var q = QUICK_PROMPTS[key] || '';
        if (!q) return;
        var cur = loadSettings();
        if (!cur.apiKey) {
          localState.draftText = q;
          localState.settingsOpen = true;
          renderAiAgentPage(container, state, handlers);
          if (handlers && handlers.onNotify) {
            handlers.onNotify('Prompt prêt. Configurez votre clé API Gemini pour lancer l’analyse.');
          }
          return;
        }
        sendUserPrompt(q);
      });
    });

    function getTargetFromContext() {
      var targetClient = storeCtx.clients[0] || null;
      var orderRef = 'IA';
      if (localState.selectedContextValue) {
        var parts = localState.selectedContextValue.split('::');
        if (parts[0] === 'client') {
          targetClient = storeCtx.clients.find(function (c) { return c.id === parts[1]; }) || targetClient;
        } else if (parts[0] === 'order') {
          var ord = storeCtx.orders.find(function (o) { return o.id === parts[1] || o.ref === parts[1]; });
          if (ord) {
            orderRef = ord.ref || 'IA';
            targetClient =
              storeCtx.clients.find(function (c) { return c.id === ord.client_id || c.full_name === ord.client_name; }) ||
              { id: ord.client_id || '', full_name: ord.client_name || 'Client', phone: '' };
          }
        }
      }
      return {
        clientId: targetClient ? targetClient.id || '' : '',
        clientName: targetClient ? targetClient.full_name || 'Client' : 'Client',
        phone: targetClient ? targetClient.phone || '' : '',
        orderRef: orderRef
      };
    }

    container.querySelectorAll('[data-ai-copy]').forEach(function (btn) {
      btn.addEventListener('click', function () {
        var idx = Number(btn.getAttribute('data-ai-copy'));
        var msg = localState.messages[idx];
        if (msg) copyText(msg.text, handlers && handlers.onNotify);
      });
    });

    container.querySelectorAll('[data-ai-direct-wa]').forEach(function (btn) {
      btn.addEventListener('click', function () {
        var idx = Number(btn.getAttribute('data-ai-direct-wa'));
        var msg = localState.messages[idx];
        if (msg && window.OPTIGEST_COMM) {
          var t = getTargetFromContext();
          window.OPTIGEST_COMM.sendWhatsApp({
            storeId: state.storeId,
            tenantId: state.tenantId,
            clientId: t.clientId,
            clientName: t.clientName,
            phone: t.phone,
            orderRef: t.orderRef,
            reminderType: 'Message Agent IA',
            message: String(msg.text || '').replace(/\*\*/g, '').trim(),
            onNotify: handlers && handlers.onNotify
          });
        }
      });
    });

    container.querySelectorAll('[data-ai-direct-sms]').forEach(function (btn) {
      btn.addEventListener('click', function () {
        var idx = Number(btn.getAttribute('data-ai-direct-sms'));
        var msg = localState.messages[idx];
        if (msg && window.OPTIGEST_COMM) {
          var t = getTargetFromContext();
          window.OPTIGEST_COMM.sendSms({
            storeId: state.storeId,
            tenantId: state.tenantId,
            clientId: t.clientId,
            clientName: t.clientName,
            phone: t.phone,
            orderRef: t.orderRef,
            reminderType: 'Message Agent IA',
            message: String(msg.text || '').replace(/\*\*/g, '').trim(),
            onNotify: handlers && handlers.onNotify
          });
        }
      });
    });

    container.querySelectorAll('[data-ai-send-rem]').forEach(function (btn) {
      btn.addEventListener('click', function () {
        var idx = Number(btn.getAttribute('data-ai-send-rem'));
        var msg = localState.messages[idx];
        if (msg) {
          transferToReminders(
            msg.text,
            state,
            storeCtx,
            handlers && handlers.onNavigate,
            handlers && handlers.onNotify
          );
        }
      });
    });

    container.querySelectorAll('[data-ai-print]').forEach(function (btn) {
      btn.addEventListener('click', function () {
        var idx = Number(btn.getAttribute('data-ai-print'));
        var msg = localState.messages[idx];
        if (msg) printOrDownloadAdvice(msg.text, activeStore.name);
      });
    });

    var newConvBtn = document.getElementById('ai-new-conv-btn');
    if (newConvBtn) {
      newConvBtn.addEventListener('click', function () {
        localState.activeConvId = null;
        localState.messages = [];
        localState.lastError = '';
        localState.lastFailedPrompt = '';
        renderAiAgentPage(container, state, handlers);
      });
    }

    var openSettingsBtns = [
      document.getElementById('ai-settings-btn'),
      document.getElementById('ai-open-settings-hero'),
      document.getElementById('ai-err-settings-btn')
    ];
    openSettingsBtns.forEach(function (b) {
      if (b) {
        b.addEventListener('click', function () {
          localState.settingsOpen = true;
          renderAiAgentPage(container, state, handlers);
        });
      }
    });

    if (localState.settingsOpen) {
      var closeSettings = function () {
        localState.settingsOpen = false;
        renderAiAgentPage(container, state, handlers);
      };
      var sClose = document.getElementById('ai-settings-close');
      var sCancel = document.getElementById('ai-settings-cancel');
      var sBackdrop = document.getElementById('ai-settings-backdrop');
      if (sClose) sClose.addEventListener('click', closeSettings);
      if (sCancel) sCancel.addEventListener('click', closeSettings);
      if (sBackdrop) {
        sBackdrop.addEventListener('click', function (e) {
          if (e.target === sBackdrop) closeSettings();
        });
      }
      var sForm = document.getElementById('ai-settings-form');
      if (sForm) {
        sForm.addEventListener('submit', function (e) {
          e.preventDefault();
          var mId = document.getElementById('ai-cfg-model').value;
          var kVal = document.getElementById('ai-cfg-key').value;
          var remVal = document.getElementById('ai-cfg-remember').checked;
          saveSettings(mId, kVal, remVal);
          localState.settingsOpen = false;
          localState.lastError = '';
          if (handlers && handlers.onNotify) {
            handlers.onNotify('Paramètres Gemini enregistrés (' + (mId.trim() || DEFAULT_MODEL_ID) + ').');
          }
          renderAiAgentPage(container, state, handlers);
        });
      }
    }

    var historyBtn = document.getElementById('ai-history-btn');
    if (historyBtn) {
      historyBtn.addEventListener('click', function () {
        localState.historyOpen = true;
        renderAiAgentPage(container, state, handlers);
      });
    }

    if (localState.historyOpen) {
      var closeHistory = function () {
        localState.historyOpen = false;
        renderAiAgentPage(container, state, handlers);
      };
      var hClose = document.getElementById('ai-history-close');
      var hBackdrop = document.getElementById('ai-history-backdrop');
      if (hClose) hClose.addEventListener('click', closeHistory);
      if (hBackdrop) {
        hBackdrop.addEventListener('click', function (e) {
          if (e.target === hBackdrop) closeHistory();
        });
      }
      container.querySelectorAll('[data-ai-load-conv]').forEach(function (btn) {
        btn.addEventListener('click', function () {
          var cid = btn.getAttribute('data-ai-load-conv');
          var found = historyList.find(function (c) {
            return c.id === cid;
          });
          if (found) {
            localState.activeConvId = found.id;
            localState.messages = (found.messages || []).slice();
            localState.historyOpen = false;
            renderAiAgentPage(container, state, handlers);
          }
        });
      });
      container.querySelectorAll('[data-ai-del-conv]').forEach(function (btn) {
        btn.addEventListener('click', function () {
          var cid = btn.getAttribute('data-ai-del-conv');
          var next = historyList.filter(function (c) {
            return c.id !== cid;
          });
          saveStoreHistory(state.storeId, next);
          if (localState.activeConvId === cid) {
            localState.activeConvId = null;
            localState.messages = [];
          }
          renderAiAgentPage(container, state, handlers);
        });
      });
    }
  }

  function clearAiAgentSheet(storeId) {
    localState.activeConvId = null;
    localState.messages = [];
    localState.draftText = '';
    localState.lastError = '';
    localState.lastFailedPrompt = '';
    localState.selectedContextValue = '';
    localState.micNotice = '';
    try {
      if (!storeId || storeId === 'ALL') {
        ['MAG-A', 'MAG-B', 'ALL'].forEach(function (sid) {
          window.localStorage.removeItem(getHistoryKey(sid));
        });
      } else {
        window.localStorage.removeItem(getHistoryKey(storeId));
      }
    } catch (e) {}
    if (window.OPTIGEST_COMM && typeof window.OPTIGEST_COMM.markAiAgentBadgeCleared === 'function') {
      window.OPTIGEST_COMM.markAiAgentBadgeCleared(storeId || 'MAG-A');
    }
  }

  window.OPTIGEST_PAGES = window.OPTIGEST_PAGES || {};
  window.OPTIGEST_PAGES.renderAiAgentPage = renderAiAgentPage;
  window.OPTIGEST_PAGES.clearAiAgentSheet = clearAiAgentSheet;
})();
