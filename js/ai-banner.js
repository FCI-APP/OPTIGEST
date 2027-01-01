/* ==========================================================================
   OPTIGEST v3.0 — Bandeau unifié « Agent Opticien IA » (façon FCI / GA)
   Intégré en haut de chaque feuille métier :
   Prescriptions, Commandes, Produits et stock, Livraisons, Paiements et factures.
   - Modèle configurable (défaut gemini-3.5-flash-lite)
   - Sélecteur de ton (Standard, SMS, WhatsApp, Impayé, Arabe/Darija)
   - Dictée vocale native (fr-FR / ar-MA)
   - Cloisonnement strict par magasin (storeId)
   ========================================================================== */

(function () {
  'use strict';

  var AVATAR_SRC = 'assets/Logo_OPTIGEST.jpeg?v=' + (window.APP_VERSION || window.OPTIGEST_APP_VERSION || '20270101-53');
  var DEFAULT_MODEL_ID = 'gemini-3.5-flash-lite';
  var SETTINGS_SESSION_KEY = 'optigest_ai_settings_session_v1';
  var SETTINGS_LOCAL_KEY = 'optigest_ai_settings_local_v1';

  var TONES = [
    'Professionnel & standard',
    'Court & direct (SMS)',
    'Chaleureux & commercial (WhatsApp)',
    'Relance ferme mais courtoise (Impayé)',
    'Arabe / Darija'
  ];

  var bannerStates = {};

  function getSheetState(sheetId) {
    if (!bannerStates[sheetId]) {
      bannerStates[sheetId] = {
        collapsed: false,
        tone: TONES[0],
        micLang: 'fr-FR',
        isListening: false,
        recognition: null,
        micNotice: '',
        promptText: '',
        budgetMad: '',
        isLoading: false,
        errorText: '',
        lastAction: null,
        replyText: '',
        prefillPreview: null,
        targetClientName: '',
        targetPhone: '',
        targetOrderRef: ''
      };
    }
    return bannerStates[sheetId];
  }

  function escapeHtml(str) {
    return String(str == null ? '' : str)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
  }

  function loadSettings() {
    var base = { modelId: DEFAULT_MODEL_ID, apiKey: '' };
    try {
      var localRaw = window.localStorage.getItem(SETTINGS_LOCAL_KEY);
      if (localRaw) {
        var pl = JSON.parse(localRaw);
        if (pl) {
          base.modelId = pl.modelId || DEFAULT_MODEL_ID;
          if (pl.rememberLocal && pl.apiKey) base.apiKey = pl.apiKey;
        }
      }
    } catch (_e) {
      // ignore
    }
    try {
      var sessRaw = window.sessionStorage.getItem(SETTINGS_SESSION_KEY);
      if (sessRaw) {
        var ps = JSON.parse(sessRaw);
        if (ps) {
          base.modelId = ps.modelId || base.modelId;
          if (ps.apiKey) base.apiKey = ps.apiKey;
        }
      }
    } catch (_e2) {
      // ignore
    }
    return base;
  }

  function renderMarkdownSimple(md) {
    var escaped = escapeHtml(md || '');
    return escaped
      .replace(/`([^`]+)`/g, '<code>$1</code>')
      .replace(/\*\*([^*]+)\*\*/g, '<strong>$1</strong>')
      .replace(/\n/g, '<br>');
  }

  function callGemini(systemText, userText, settings) {
    var modelId = encodeURIComponent(settings.modelId || DEFAULT_MODEL_ID);
    var apiKey = encodeURIComponent(settings.apiKey);
    var url =
      'https://generativelanguage.googleapis.com/v1beta/models/' +
      modelId +
      ':generateContent?key=' +
      apiKey;

    var controller = typeof AbortController !== 'undefined' ? new AbortController() : null;
    var timeoutId = controller
      ? window.setTimeout(function () {
          controller.abort();
        }, 25000)
      : null;

    return fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        systemInstruction: { parts: [{ text: systemText }] },
        contents: [{ role: 'user', parts: [{ text: userText }] }],
        generationConfig: { temperature: 0.35, maxOutputTokens: 1000 }
      }),
      signal: controller ? controller.signal : undefined
    })
      .then(function (res) {
        if (timeoutId) window.clearTimeout(timeoutId);
        return res.json().then(function (json) {
          if (!res.ok) {
            var msg = (json && json.error && json.error.message) || 'Erreur HTTP ' + res.status;
            if (res.status === 401 || res.status === 403) {
              throw new Error('Clé API Gemini invalide ou non autorisée.');
            }
            if (res.status === 404) {
              throw new Error('Modèle « ' + settings.modelId + ' » introuvable (Paramètres IA).');
            }
            if (res.status === 429) {
              throw new Error('Quota Gemini atteint temporairement. Réessayez dans un instant.');
            }
            throw new Error(msg);
          }
          var cand = json && json.candidates && json.candidates[0];
          var parts = cand && cand.content && cand.content.parts;
          var txt = parts ? parts.map(function (p) { return p.text || ''; }).join('\n') : '';
          if (!txt) throw new Error('Réponse vide reçue de Gemini.');
          return txt;
        });
      })
      .catch(function (err) {
        if (timeoutId) window.clearTimeout(timeoutId);
        if (err && err.name === 'AbortError') {
          throw new Error('Délai dépassé (25s). Vérifiez votre connexion.');
        }
        if (err instanceof TypeError) {
          throw new Error('Coupure réseau ou accès Gemini bloqué.');
        }
        throw err;
      });
  }

  function renderHtml(opts) {
    var st = getSheetState(opts.sheetId);
    var settings = loadSettings();
    var hasKey = Boolean(settings.apiKey && settings.apiKey.trim());
    var isPrs = opts.sheetId === 'prescriptions';

    var toneOptions = TONES.map(function (t) {
      return (
        '<option value="' +
        escapeHtml(t) +
        '"' +
        (st.tone === t ? ' selected' : '') +
        '>' +
        escapeHtml(t) +
        '</option>'
      );
    }).join('');

    var previewHtml = '';
    if (isPrs && st.prefillPreview) {
      var pf = st.prefillPreview;
      var items = [
        ['Nom', pf.last_name],
        ['Prénom', pf.first_name],
        ['Téléphone', pf.phone],
        ['E-mail', pf.email],
        ['Adresse', pf.address],
        ['Mutuelle', pf.insurance],
        ['Activités', Array.isArray(pf.activities) ? pf.activities.join(', ') : pf.activities],
        ['OD', [pf.od_sphere, pf.od_cylinder, pf.od_axis, pf.od_addition].filter(Boolean).join(' / ')],
        ['OG', [pf.og_sphere, pf.og_cylinder, pf.og_axis, pf.og_addition].filter(Boolean).join(' / ')]
      ].filter(function (row) {
        return row[1];
      });

      previewHtml =
        '<div class="ai-banner__preview">' +
        '<div style="display:flex;align-items:center;justify-content:space-between;gap:8px;flex-wrap:wrap;margin-bottom:8px;">' +
        '<strong>Aperçu structuré détecté (validation requise)</strong>' +
        '<button type="button" class="btn btn--primary btn--sm" data-aib-apply-prefill="' +
        escapeHtml(opts.sheetId) +
        '">Appliquer à la fiche Prescriptions</button>' +
        '</div>' +
        '<div class="prs-grid prs-grid--3" style="font-size:12.5px;gap:8px;">' +
        items
          .map(function (row) {
            return '<div><span class="shell-card__meta-label">' + escapeHtml(row[0]) + '</span><strong>' + escapeHtml(row[1]) + '</strong></div>';
          })
          .join('') +
        '</div>' +
        '</div>';
    }

    var replyHtml = st.replyText
      ? '<div class="ai-banner__reply">' +
        '<div style="font-size:13px;line-height:1.45;">' +
        renderMarkdownSimple(st.replyText) +
        '</div>' +
        '<div class="ai-hub-msg-actions" style="margin-top:8px;">' +
        '<button type="button" class="btn btn--secondary btn--sm" data-aib-copy="' +
        escapeHtml(opts.sheetId) +
        '">Copier</button>' +
        '<button type="button" class="btn btn--primary btn--sm" data-aib-wa="' +
        escapeHtml(opts.sheetId) +
        '">WhatsApp</button>' +
        '<button type="button" class="btn btn--secondary btn--sm" data-aib-sms="' +
        escapeHtml(opts.sheetId) +
        '">SMS</button>' +
        '</div>' +
        '</div>'
      : '';

    var errorHtml = st.errorText
      ? '<div class="prs-feedback prs-feedback--error" style="margin-top:8px;display:flex;align-items:center;justify-content:space-between;gap:8px;flex-wrap:wrap;">' +
        '<span>' +
        escapeHtml(st.errorText) +
        '</span>' +
        '<div style="display:flex;gap:6px;">' +
        (st.lastAction
          ? '<button type="button" class="btn btn--primary btn--sm" data-aib-retry="' +
            escapeHtml(opts.sheetId) +
            '">Réessayer</button>'
          : '') +
        '<button type="button" class="btn btn--secondary btn--sm" data-aib-open-settings="' +
        escapeHtml(opts.sheetId) +
        '">Paramètres IA</button>' +
        '</div>' +
        '</div>'
      : '';

    return (
      '<section class="ai-banner" id="ai-banner-' +
      escapeHtml(opts.sheetId) +
      '" aria-label="Agent Opticien IA — ' +
      escapeHtml(opts.sheetLabel) +
      '">' +
      '<div class="ai-banner__top">' +
      '<div class="ai-banner__title-wrap">' +
      '<img src="' +
      AVATAR_SRC +
      '" alt="Agent Opticien IA" class="ai-hub-avatar-sm">' +
      '<div>' +
      '<div class="ai-banner__title">Agent Opticien IA — ' +
      escapeHtml(opts.sheetLabel) +
      '</div>' +
      '<div class="ai-banner__meta">' +
      '<span class="status-badge status-badge--prete">' +
      escapeHtml(settings.modelId) +
      '</span>' +
      '<span class="status-badge ' +
      (hasKey ? 'status-badge--livree' : 'status-badge--atelier') +
      '">' +
      (hasKey ? 'Clé prête' : 'Clé API requise') +
      '</span>' +
      '</div>' +
      '</div>' +
      '</div>' +
      '<div class="ai-banner__controls">' +
      '<select class="clients-toolbar__search ai-banner__tone" aria-label="Nature de rédaction" data-aib-tone="' +
      escapeHtml(opts.sheetId) +
      '">' +
      toneOptions +
      '</select>' +
      '<button type="button" class="btn btn--primary btn--sm" data-aib-analyze="' +
      escapeHtml(opts.sheetId) +
      '"' +
      (st.isLoading ? ' disabled' : '') +
      '>Analyser la feuille</button>' +
      '<button type="button" class="btn btn--secondary btn--sm" data-aib-draft="' +
      escapeHtml(opts.sheetId) +
      '"' +
      (st.isLoading ? ' disabled' : '') +
      '>Rédiger un message</button>' +
      '<select class="clients-toolbar__search" style="width:auto;" aria-label="Langue dictée" data-aib-lang="' +
      escapeHtml(opts.sheetId) +
      '">' +
      '<option value="fr-FR"' +
      (st.micLang === 'fr-FR' ? ' selected' : '') +
      '>FR</option>' +
      '<option value="ar-MA"' +
      (st.micLang === 'ar-MA' ? ' selected' : '') +
      '>AR</option>' +
      '</select>' +
      '<button type="button" class="btn btn--secondary btn--sm ai-hub-mic-btn' +
      (st.isListening ? ' is-listening' : '') +
      '" data-aib-mic="' +
      escapeHtml(opts.sheetId) +
      '">' +
      (st.isListening ? 'Stop micro' : 'Dicter (Micro)') +
      '</button>' +
      '<button type="button" class="btn btn--secondary btn--sm" data-aib-clear="' +
      escapeHtml(opts.sheetId) +
      '" title="Effacer le texte saisi ou dicté">Effacer</button>' +
      (isPrs
        ? '<button type="button" class="btn btn--secondary btn--sm" data-aib-prefill="' +
          escapeHtml(opts.sheetId) +
          '"' +
          (st.isLoading ? ' disabled' : '') +
          '>Préremplir la fiche (aperçu)</button>' +
          '<input type="number" min="0" step="50" class="clients-toolbar__search" style="width:125px;" placeholder="Budget (MAD)" value="' +
          escapeHtml(st.budgetMad) +
          '" data-aib-budget="' +
          escapeHtml(opts.sheetId) +
          '">' +
          '<button type="button" class="btn btn--primary btn--sm" data-aib-budget-btn="' +
          escapeHtml(opts.sheetId) +
          '"' +
          (st.isLoading ? ' disabled' : '') +
          '>Proposer verres &amp; montures</button>'
        : '') +
      '<button type="button" class="btn btn--ghost btn--sm" data-aib-toggle="' +
      escapeHtml(opts.sheetId) +
      '">' +
      (st.collapsed ? 'Agrandir' : 'Réduire') +
      '</button>' +
      '</div>' +
      '</div>' +
      (st.collapsed
        ? ''
        : '<div class="ai-banner__body">' +
          '<div class="ai-banner__prompt-row">' +
          '<textarea class="ai-hub-composer__textarea" rows="3" placeholder="' +
          escapeHtml(
            isPrs
              ? 'Saisissez ou dictez les infos client / ordonnance, ou posez une question...'
              : 'Instruction personnalisée ou texte dicté pour ' + opts.sheetLabel + '...'
          ) +
          '" data-aib-input="' +
          escapeHtml(opts.sheetId) +
          '">' +
          escapeHtml(st.promptText) +
          '</textarea>' +
          '</div>' +
          (st.micNotice
            ? '<div style="font-size:12px;color:#B91C1C;font-weight:600;margin-top:6px;">' +
              escapeHtml(st.micNotice) +
              '</div>'
            : '') +
          (st.isLoading
            ? '<div style="font-size:12.5px;color:var(--color-text-secondary);margin-top:8px;">Analyse Gemini en cours (' +
              escapeHtml(settings.modelId) +
              ')...</div>'
            : '') +
          errorHtml +
          previewHtml +
          replyHtml +
          '</div>') +
      '</section>'
    );
  }

  function bindEvents(container, opts) {
    var root = container.querySelector('#ai-banner-' + opts.sheetId);
    if (!root) return;
    var st = getSheetState(opts.sheetId);

    var rerender = function () {
      if (opts.onRerender) opts.onRerender();
    };

    var toggleBtn = root.querySelector('[data-aib-toggle]');
    if (toggleBtn) {
      toggleBtn.addEventListener('click', function () {
        st.collapsed = !st.collapsed;
        rerender();
      });
    }

    var toneSel = root.querySelector('[data-aib-tone]');
    if (toneSel) {
      toneSel.addEventListener('change', function () {
        st.tone = toneSel.value;
      });
    }

    var langSel = root.querySelector('[data-aib-lang]');
    if (langSel) {
      langSel.addEventListener('change', function () {
        st.micLang = langSel.value;
      });
    }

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

    var inputEl = root.querySelector('[data-aib-input]');
    if (inputEl) {
      inputEl.addEventListener('input', function () {
        var norm = normalizeVoiceNewlines(inputEl.value);
        if (norm !== inputEl.value) {
          inputEl.value = norm;
        }
        st.promptText = inputEl.value;
      });
    }

    var budgetEl = root.querySelector('[data-aib-budget]');
    if (budgetEl) {
      budgetEl.addEventListener('input', function () {
        st.budgetMad = budgetEl.value;
      });
    }

    function parseDictatedLinesLocally(rawText) {
      var res = {
        last_name: '',
        first_name: '',
        phone: '',
        email: '',
        address: '',
        insurance: '',
        activities: [],
        od_sphere: '',
        od_cylinder: '',
        od_axis: '',
        od_addition: '',
        og_sphere: '',
        og_cylinder: '',
        og_axis: '',
        og_addition: ''
      };
      var lines = String(rawText || '').split(/\r?\n/);
      lines.forEach(function (line) {
        var clean = line.trim();
        if (!clean) return;
        var lower = clean.toLowerCase();
        var m;
        if ((m = clean.match(/^(?:nom(?:\s+de\s+famille)?)\s*[:\-]?\s+(.+)$/i))) {
          res.last_name = m[1].trim();
        } else if ((m = clean.match(/^(?:pr[ée]nom)\s*[:\-]?\s+(.+)$/i))) {
          res.first_name = m[1].trim();
        } else if ((m = clean.match(/^(?:t[ée]l[ée]phone|t[ée]l|gsm|num[ée]ro(?:\s+de\s+t[ée]l[ée]phone)?)\s*[:\-]?\s+(.+)$/i))) {
          res.phone = m[1].trim();
        } else if ((m = clean.match(/^(?:e-?mail|mail|courriel)\s*[:\-]?\s+(.+)$/i))) {
          res.email = m[1].trim();
        } else if ((m = clean.match(/^(?:adresse)\s*[:\-]?\s+(.+)$/i))) {
          res.address = m[1].trim();
        } else if ((m = clean.match(/^(?:mutuelle|assurance)\s*[:\-]?\s+(.+)$/i))) {
          res.insurance = m[1].trim();
        } else if (/^(?:activit[ée]s?)\b/i.test(lower)) {
          ['Écrans', 'Lecture', 'Conduite', 'Sport', 'Plein air', 'Conduite de nuit'].forEach(function (act) {
            if (lower.indexOf(act.toLowerCase()) !== -1) res.activities.push(act);
          });
        } else if (/^(?:od|[oœ]il\s+droit)\b/i.test(lower)) {
          var numsOd = clean.match(/[+-]?\d+(?:[.,]\d+)?/g) || [];
          if (numsOd[0]) res.od_sphere = numsOd[0].replace(',', '.');
          if (numsOd[1]) res.od_cylinder = numsOd[1].replace(',', '.');
          if (numsOd[2]) res.od_axis = numsOd[2].replace(',', '.');
          if (numsOd[3]) res.od_addition = numsOd[3].replace(',', '.');
        } else if (/^(?:og|[oœ]il\s+gauche)\b/i.test(lower)) {
          var numsOg = clean.match(/[+-]?\d+(?:[.,]\d+)?/g) || [];
          if (numsOg[0]) res.og_sphere = numsOg[0].replace(',', '.');
          if (numsOg[1]) res.og_cylinder = numsOg[1].replace(',', '.');
          if (numsOg[2]) res.og_axis = numsOg[2].replace(',', '.');
          if (numsOg[3]) res.og_addition = numsOg[3].replace(',', '.');
        }
      });
      return res;
    }

    function runAction(mode) {
      var settings = loadSettings();
      st.lastAction = mode;
      if (!settings.apiKey || !settings.apiKey.trim()) {
        if (mode === 'prefill') {
          var rawPrefill = st.promptText.trim();
          if (!rawPrefill) {
            st.errorText = 'Saisissez ou dictez d’abord les informations du client dans le champ texte.';
            rerender();
            return;
          }
          st.collapsed = false;
          st.errorText = '';
          st.prefillPreview = parseDictatedLinesLocally(rawPrefill);
          st.replyText = '';
          rerender();
          return;
        }
        st.collapsed = false;
        st.errorText = 'Clé API Gemini requise. Configurez-la dans « Agent Opticien IA → Paramètres IA ».';
        rerender();
        return;
      }

      var ctxText = opts.getContextSummary ? opts.getContextSummary() : '';
      var sysPrompt = [
        'Tu es l’Agent Opticien IA d’OPTIGEST v3.0 pour la feuille « ' + opts.sheetLabel + ' ».',
        'Magasin actif (store_id) : ' + (opts.storeId || 'MAG-A') + '.',
        'Nature de rédaction / ton demandé : ' + st.tone + '.',
        'Règles strictes : aucun diagnostic médical, aucune donnée inventée hors du contexte ci-dessous, devise MAD.',
        '',
        '=== DONNÉES RÉELLES DE LA FEUILLE ===',
        ctxText
      ].join('\n');

      var userPrompt = '';
      if (mode === 'analyze') {
        userPrompt =
          st.promptText.trim() ||
          'Analyse les données actuelles de cette feuille et donne les priorités concrètes pour l’opticien.';
      } else if (mode === 'draft') {
        userPrompt =
          st.promptText.trim() ||
          'Rédige un message prêt à envoyer au client prioritaire selon le ton sélectionné (' + st.tone + ').';
      } else if (mode === 'budget') {
        var bVal = st.budgetMad ? st.budgetMad + ' MAD' : 'budget standard';
        userPrompt =
          'Pour un budget client exact de ' +
          bVal +
          ' et les données disponibles, propose une recommandation précise de verres (indice, géométrie, traitements), monture (marque, forme, matière, couleur) et explication commerciale claire.';
      } else if (mode === 'prefill') {
        sysPrompt +=
          '\nRéponds UNIQUEMENT avec un objet JSON valide (sans texte autour) contenant les clés trouvées parmi : last_name, first_name, phone, email, address, insurance, activities (tableau), od_sphere, od_cylinder, od_axis, od_addition, og_sphere, og_cylinder, og_axis, og_addition. Laisse vide "" si absent.';
        userPrompt = st.promptText.trim();
        if (!userPrompt) {
          st.errorText = 'Saisissez ou dictez d’abord les informations du client dans le champ texte.';
          rerender();
          return;
        }
      }

      st.collapsed = false;
      st.isLoading = true;
      st.errorText = '';
      rerender();

      callGemini(sysPrompt, userPrompt, settings)
        .then(function (txt) {
          st.isLoading = false;
          if (mode === 'prefill') {
            try {
              var cleanJson = txt.replace(/```json|```/gi, '').trim();
              st.prefillPreview = JSON.parse(cleanJson);
              st.replyText = '';
            } catch (_parseErr) {
              st.prefillPreview = null;
              st.replyText = txt;
            }
          } else {
            st.replyText = txt;
          }
          rerender();
        })
        .catch(function (err) {
          st.isLoading = false;
          st.errorText = (err && err.message) || 'Erreur Gemini.';
          rerender();
        });
    }

    var analyzeBtn = root.querySelector('[data-aib-analyze]');
    if (analyzeBtn) analyzeBtn.addEventListener('click', function () { runAction('analyze'); });

    var draftBtn = root.querySelector('[data-aib-draft]');
    if (draftBtn) draftBtn.addEventListener('click', function () { runAction('draft'); });

    var prefillBtn = root.querySelector('[data-aib-prefill]');
    if (prefillBtn) prefillBtn.addEventListener('click', function () { runAction('prefill'); });

    var budgetBtn = root.querySelector('[data-aib-budget-btn]');
    if (budgetBtn) budgetBtn.addEventListener('click', function () { runAction('budget'); });

    var retryBtn = root.querySelector('[data-aib-retry]');
    if (retryBtn) retryBtn.addEventListener('click', function () { runAction(st.lastAction || 'analyze'); });

    var openSetBtn = root.querySelector('[data-aib-open-settings]');
    if (openSetBtn) {
      openSetBtn.addEventListener('click', function () {
        var navAi = document.getElementById('nav-ai-agent');
        if (navAi) navAi.click();
      });
    }

    var applyBtn = root.querySelector('[data-aib-apply-prefill]');
    if (applyBtn && st.prefillPreview && opts.onApplyPrefill) {
      applyBtn.addEventListener('click', function () {
        opts.onApplyPrefill(st.prefillPreview);
        st.prefillPreview = null;
      });
    }

    var clearBtn = root.querySelector('[data-aib-clear]');
    if (clearBtn) {
      clearBtn.addEventListener('click', function () {
        if (st.isListening && st.recognition) {
          try { st.recognition.stop(); } catch (_e) {}
          st.isListening = false;
        }
        st.promptText = '';
        st.budgetMad = '';
        st.replyText = '';
        st.errorText = '';
        st.micNotice = '';
        st.prefillPreview = null;
        if (opts.onNotify) opts.onNotify('Zone Agent IA effacée.');
        rerender();
      });
    }

    var micBtn = root.querySelector('[data-aib-mic]');
    if (micBtn) {
      micBtn.addEventListener('click', function () {
        var SpeechRec = window.SpeechRecognition || window.webkitSpeechRecognition;
        if (!SpeechRec) {
          st.collapsed = false;
          st.micNotice = 'Dictée vocale non supportée sur ce navigateur (utilisez Chrome / Edge).';
          rerender();
          return;
        }
        if (st.isListening && st.recognition) {
          st.wantListening = false;
          st.isListening = false;
          try { st.recognition.stop(); } catch (_e) {}
          micBtn.classList.remove('is-listening');
          micBtn.textContent = 'Dicter (Micro)';
          return;
        }

        if (st.collapsed) {
          st.collapsed = false;
          rerender();
        }

        var currentRoot = container.querySelector('#ai-banner-' + opts.sheetId) || root;
        var currentMicBtn = currentRoot.querySelector('[data-aib-mic]') || micBtn;
        var inputElLive = function () {
          var r = container.querySelector('#ai-banner-' + opts.sheetId);
          return r ? r.querySelector('[data-aib-input]') : null;
        };

        var committedText = st.promptText ? st.promptText.replace(/^[ \t]+|[ \t]+$/g, '') : '';
        st.wantListening = true;
        st.micNotice = '';

        function startBannerRec() {
          if (!st.wantListening) return;
          try {
            var rec = new SpeechRec();
            rec.lang = st.micLang || 'fr-FR';
            rec.interimResults = true;
            rec.continuous = true;
            rec.maxAlternatives = 1;

            rec.onstart = function () {
              st.isListening = true;
              currentMicBtn.classList.add('is-listening');
              currentMicBtn.textContent = 'Stop micro';
            };

            rec.onresult = function (ev) {
              var interim = '';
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
              for (var i = ev.resultIndex; i < ev.results.length; i++) {
                var seg = String(ev.results[i][0].transcript || '').trim();
                if (!seg) continue;
                if (ev.results[i].isFinal) {
                  committedText = appendSpoken(committedText, seg);
                } else {
                  interim = appendSpoken(interim, seg);
                }
              }
              st.promptText = interim ? appendSpoken(committedText, interim) : committedText;
              var el = inputElLive();
              if (el) {
                el.value = st.promptText;
                el.scrollTop = el.scrollHeight;
              }
            };

            rec.onerror = function (ev) {
              var errCode = ev && ev.error ? ev.error : '';
              if (errCode === 'no-speech' || errCode === 'aborted') {
                return;
              }
              st.wantListening = false;
              st.isListening = false;
              currentMicBtn.classList.remove('is-listening');
              currentMicBtn.textContent = 'Dicter (Micro)';
              st.micNotice =
                errCode === 'not-allowed' || errCode === 'service-not-allowed'
                  ? 'Microphone refusé. Autorisez l’accès micro dans votre navigateur.'
                  : 'Erreur micro (' + (errCode || 'inconnue') + ').';
              rerender();
            };

            rec.onend = function () {
              if (st.wantListening) {
                window.setTimeout(function () {
                  if (st.wantListening) startBannerRec();
                }, 120);
                return;
              }
              st.isListening = false;
              currentMicBtn.classList.remove('is-listening');
              currentMicBtn.textContent = 'Dicter (Micro)';
            };

            st.recognition = rec;
            rec.start();
          } catch (_err) {
            st.wantListening = false;
            st.isListening = false;
            currentMicBtn.classList.remove('is-listening');
            currentMicBtn.textContent = 'Dicter (Micro)';
            st.micNotice = 'Impossible de démarrer la dictée vocale.';
            rerender();
          }
        }

        startBannerRec();
      });
    }

    var copyBtn = root.querySelector('[data-aib-copy]');
    if (copyBtn && window.OPTIGEST_COMM) {
      copyBtn.addEventListener('click', function () {
        window.OPTIGEST_COMM.copyToClipboard(st.replyText, function () {
          if (opts.onNotify) opts.onNotify('Message IA copié dans le presse-papiers.');
        });
      });
    }

    var waBtn = root.querySelector('[data-aib-wa]');
    if (waBtn && window.OPTIGEST_COMM) {
      waBtn.addEventListener('click', function () {
        var target = opts.getDefaultTarget ? opts.getDefaultTarget() : {};
        window.OPTIGEST_COMM.sendWhatsApp({
          storeId: opts.storeId,
          tenantId: opts.tenantId,
          clientId: target.clientId || '',
          clientName: target.clientName || 'Client',
          phone: target.phone || '',
          orderRef: target.orderRef || 'IA',
          reminderType: 'Message Agent IA',
          message: st.replyText.replace(/\*\*/g, '').trim(),
          onNotify: opts.onNotify
        });
      });
    }

    var smsBtn = root.querySelector('[data-aib-sms]');
    if (smsBtn && window.OPTIGEST_COMM) {
      smsBtn.addEventListener('click', function () {
        var target = opts.getDefaultTarget ? opts.getDefaultTarget() : {};
        window.OPTIGEST_COMM.sendSms({
          storeId: opts.storeId,
          tenantId: opts.tenantId,
          clientId: target.clientId || '',
          clientName: target.clientName || 'Client',
          phone: target.phone || '',
          orderRef: target.orderRef || 'IA',
          reminderType: 'Message Agent IA',
          message: st.replyText.replace(/\*\*/g, '').trim(),
          onNotify: opts.onNotify
        });
      });
    }
  }

  window.OPTIGEST_AI_BANNER = {
    renderHtml: renderHtml,
    bindEvents: bindEvents,
    loadSettings: loadSettings,
    callGemini: callGemini
  };
})();
