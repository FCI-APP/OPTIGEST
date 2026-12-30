/* ==========================================================================
   OPTIGEST v3.0 — Système d'Archivage 100 % TEXTE Hiérarchique (Modèle FCI / GA)
   - Séparé des données actives dans Cloud Firestore :
       archives/{storeId}/{YYYY}/{MM}/{DD}/{module}_{recordId}
   - Stockage automatique dans le dossier archives/ du dépôt GitHub privé
     (FCI-APP/OPTIGEST-Archives) via GitHub REST Contents API :
       archives/{storeId}/{YYYY}/{MM}/{DD}/{module}.json
   - 100 % TEXTE (JSON léger uniquement) : zéro PDF, zéro image base64,
     zéro fichier binaire, zéro clé API ou jeton privé dans le code poussé.
   - Isolation stricte : chaque lecture/écriture inclut obligatoirement storeId.
   ========================================================================== */

(function () {
  'use strict';

  var LOCAL_ARCHIVE_KEY = 'optigest_archives_text_v1';
  var GITHUB_SETTINGS_SESSION_KEY = 'optigest_gh_archive_session_v1';
  var GITHUB_SETTINGS_LOCAL_KEY = 'optigest_gh_archive_local_v1';
  var GITHUB_SYNC_LOG_KEY = 'optigest_gh_archive_log_v1';

  var DEFAULT_GH_CONFIG = {
    repo: 'FCI-APP/OPTIGEST-Archives',
    branch: 'main',
    folder: 'archives',
    autoPush: true,
    token: '',
    rememberLocal: false
  };

  var ARCHIVE_MODULES = ['prescriptions', 'orders', 'inventory', 'deliveries', 'payments'];

  var COLLECTION_TO_MODULE = {
    prescriptions: 'prescriptions',
    orders: 'orders',
    products: 'inventory',
    inventory: 'inventory',
    deliveries: 'deliveries',
    payments: 'payments'
  };

  var MODULE_TO_COLLECTION = {
    prescriptions: 'prescriptions',
    orders: 'orders',
    inventory: 'products',
    deliveries: 'deliveries',
    payments: 'payments'
  };

  var MODULE_LABELS = {
    prescriptions: 'Prescriptions',
    orders: 'Commandes',
    inventory: 'Produits et stock',
    deliveries: 'Livraisons',
    payments: 'Paiements et factures'
  };

  var SENSITIVE_OR_BINARY_KEYS = {
    apiKey: true,
    api_key: true,
    geminiApiKey: true,
    githubToken: true,
    accessToken: true,
    password: true
  };

  var activeDayUnsubscribe = null;
  var remoteDayCache = {};
  var ghPendingTimers = {};
  var ghPushQueue = Promise.resolve();
  var ghRuntimeState = {
    busy: false,
    lastStatus: 'idle', // 'idle' | 'syncing' | 'synced' | 'error' | 'no-token'
    lastMessage: '',
    lastUrl: '',
    lastSyncedAt: ''
  };

  function pad2(n) {
    return String(n).padStart(2, '0');
  }

  function formatTodayYmd() {
    var now = new Date();
    return now.getFullYear() + '-' + pad2(now.getMonth() + 1) + '-' + pad2(now.getDate());
  }

  function parseYmdParts(rawDate) {
    var str = String(rawDate || '').trim();
    var m;

    // Format ISO YYYY-MM-DD (ou YYYY-MM-DDTHH:mm...)
    m = str.match(/^(\d{4})-(\d{2})-(\d{2})/);
    if (m) {
      return { yyyy: m[1], mm: m[2], dd: m[3], ymd: m[1] + '-' + m[2] + '-' + m[3] };
    }

    // Format FR DD/MM/YYYY
    m = str.match(/^(\d{2})\/(\d{2})\/(\d{4})/);
    if (m) {
      return { yyyy: m[3], mm: m[2], dd: m[1], ymd: m[3] + '-' + m[2] + '-' + m[1] };
    }

    var fallback = formatTodayYmd();
    return {
      yyyy: fallback.slice(0, 4),
      mm: fallback.slice(5, 7),
      dd: fallback.slice(8, 10),
      ymd: fallback
    };
  }

  function extractOperationDateParts(record) {
    var r = record || {};
    var candidate =
      r.operation_date ||
      r.visit_date ||
      r.order_date ||
      r.paid_at ||
      r.scheduled_date ||
      r.prescription_date ||
      r.date ||
      r.updated_at ||
      r.created_at ||
      '';
    return parseYmdParts(candidate);
  }

  function normalizeModuleName(collectionOrModule) {
    return COLLECTION_TO_MODULE[String(collectionOrModule || '').toLowerCase()] || null;
  }

  function resolveConcreteStoreId(storeId, record) {
    var candidate = String((record && record.store_id) || storeId || '').trim();
    if (!candidate || candidate === 'ALL') {
      candidate = String(storeId || '').trim();
    }
    if (!candidate || candidate === 'ALL') {
      candidate = 'MAG-A';
    }
    return candidate.replace(/[^A-Za-z0-9_-]/g, '_');
  }

  function sanitizeRecordId(rawId) {
    return String(rawId || ('rec_' + Date.now().toString(36)))
      .trim()
      .replace(/[^A-Za-z0-9_-]/g, '_');
  }

  // Encodage Base64 compatible UTF-8 (accents français, arabe/darija)
  function utf8ToBase64(str) {
    if (typeof TextEncoder !== 'undefined') {
      var bytes = new TextEncoder().encode(str);
      var binary = '';
      for (var i = 0; i < bytes.length; i++) {
        binary += String.fromCharCode(bytes[i]);
      }
      return btoa(binary);
    }
    return btoa(unescape(encodeURIComponent(str)));
  }

  // Supprime toute image base64, PDF, donnée binaire ou secret pour garantir 100 % TEXTE JSON
  function stripBinaryAndMedia(value) {
    if (value === undefined) {
      return undefined;
    }
    if (value === null) {
      return null;
    }
    if (typeof value === 'number') {
      return isNaN(value) || !isFinite(value) ? 0 : value;
    }
    if (typeof value === 'boolean') {
      return value;
    }
    if (typeof value === 'string') {
      if (/^data:(image|application\/pdf|application\/octet-stream|audio|video)/i.test(value)) {
        return '[OMIS_BINAIRE_NON_ARCHIVE]';
      }
      if (value.length > 16000) {
        return value.slice(0, 16000);
      }
      return value;
    }
    if (Array.isArray(value)) {
      return value.map(function (entry) {
        var clean = stripBinaryAndMedia(entry);
        return clean === undefined ? null : clean;
      });
    }
    if (typeof value === 'object') {
      var out = {};
      Object.keys(value).forEach(function (key) {
        if (SENSITIVE_OR_BINARY_KEYS[key]) {
          return;
        }
        if (key === 'signature_data') {
          if (value[key]) {
            out.signature_present = true;
          }
          return;
        }
        var cleanVal = stripBinaryAndMedia(value[key]);
        if (cleanVal !== undefined) {
          out[key] = cleanVal;
        }
      });
      return out;
    }
    return String(value);
  }

  // ==========================================================================
  // CONFIGURATION GITHUB ARCHIVES (STOCKAGE STRICTEMENT LOCAL / SESSION)
  // ==========================================================================

  function normalizeFolderPrefix(folder) {
    return String(folder == null ? 'archives' : folder)
      .trim()
      .replace(/^\/+|\/+$/g, '');
  }

  function loadGitHubConfig() {
    var cfg = Object.assign({}, DEFAULT_GH_CONFIG);
    try {
      var localRaw = window.localStorage.getItem(GITHUB_SETTINGS_LOCAL_KEY);
      if (localRaw) {
        var pl = JSON.parse(localRaw);
        if (pl && typeof pl === 'object') {
          cfg.repo = String(pl.repo || DEFAULT_GH_CONFIG.repo).trim();
          cfg.branch = String(pl.branch || DEFAULT_GH_CONFIG.branch).trim();
          cfg.folder = normalizeFolderPrefix(pl.folder != null ? pl.folder : DEFAULT_GH_CONFIG.folder);
          cfg.autoPush = pl.autoPush !== false;
          cfg.rememberLocal = Boolean(pl.rememberLocal);
          if (pl.rememberLocal && pl.token) {
            cfg.token = String(pl.token).trim();
          }
        }
      }
    } catch (e) {}

    try {
      var sessRaw = window.sessionStorage.getItem(GITHUB_SETTINGS_SESSION_KEY);
      if (sessRaw) {
        var ps = JSON.parse(sessRaw);
        if (ps && typeof ps === 'object') {
          if (ps.repo) cfg.repo = String(ps.repo).trim();
          if (ps.branch) cfg.branch = String(ps.branch).trim();
          if (ps.folder != null) cfg.folder = normalizeFolderPrefix(ps.folder);
          if (typeof ps.autoPush === 'boolean') cfg.autoPush = ps.autoPush;
          if (ps.token) cfg.token = String(ps.token).trim();
        }
      }
    } catch (e2) {}

    return cfg;
  }

  function saveGitHubConfig(next) {
    var current = loadGitHubConfig();
    var merged = {
      repo: String((next && next.repo) || current.repo || DEFAULT_GH_CONFIG.repo).trim(),
      branch: String((next && next.branch) || current.branch || DEFAULT_GH_CONFIG.branch).trim(),
      folder: normalizeFolderPrefix(
        next && next.folder != null ? next.folder : current.folder
      ),
      autoPush: next && typeof next.autoPush === 'boolean' ? next.autoPush : current.autoPush,
      rememberLocal:
        next && typeof next.rememberLocal === 'boolean' ? next.rememberLocal : current.rememberLocal,
      token:
        next && typeof next.token === 'string' ? next.token.trim() : current.token
    };

    try {
      window.sessionStorage.setItem(
        GITHUB_SETTINGS_SESSION_KEY,
        JSON.stringify({
          repo: merged.repo,
          branch: merged.branch,
          folder: merged.folder,
          autoPush: merged.autoPush,
          token: merged.token
        })
      );
    } catch (e) {}

    try {
      window.localStorage.setItem(
        GITHUB_SETTINGS_LOCAL_KEY,
        JSON.stringify({
          repo: merged.repo,
          branch: merged.branch,
          folder: merged.folder,
          autoPush: merged.autoPush,
          rememberLocal: merged.rememberLocal,
          token: merged.rememberLocal ? merged.token : ''
        })
      );
    } catch (e2) {}

    return merged;
  }

  function readGitHubSyncLog() {
    try {
      var raw = window.localStorage.getItem(GITHUB_SYNC_LOG_KEY);
      var parsed = raw ? JSON.parse(raw) : {};
      return parsed && typeof parsed === 'object' ? parsed : {};
    } catch (e) {
      return {};
    }
  }

  function writeGitHubSyncLog(map) {
    try {
      window.localStorage.setItem(GITHUB_SYNC_LOG_KEY, JSON.stringify(map || {}));
    } catch (e) {}
  }

  function emitGitHubStatus(detail) {
    try {
      window.dispatchEvent(
        new CustomEvent('optigest:github-archive-status', {
          detail: Object.assign({}, ghRuntimeState, detail || {})
        })
      );
    } catch (e) {}
  }

  function getGitHubRuntimeState() {
    return Object.assign({}, ghRuntimeState);
  }

  function buildGitHubFilePath(storeId, ymdOrParts, moduleName, customFolder) {
    var cfg = loadGitHubConfig();
    var prefix = normalizeFolderPrefix(customFolder != null ? customFolder : cfg.folder);
    var safeStore = resolveConcreteStoreId(storeId, null);
    var parts = typeof ymdOrParts === 'object' && ymdOrParts.yyyy ? ymdOrParts : parseYmdParts(ymdOrParts);
    var safeMod = normalizeModuleName(moduleName) || 'prescriptions';
    var rel = safeStore + '/' + parts.yyyy + '/' + parts.mm + '/' + parts.dd + '/' + safeMod + '.json';
    return prefix ? prefix + '/' + rel : rel;
  }

  // ==========================================================================
  // STOCKAGE LOCAL & FIRESTORE HIÉRARCHIQUE (archives/{storeId}/{YYYY}/{MM}/{DD})
  // ==========================================================================

  function readLocalArchiveMap() {
    try {
      var raw = window.localStorage.getItem(LOCAL_ARCHIVE_KEY);
      var parsed = raw ? JSON.parse(raw) : {};
      return parsed && typeof parsed === 'object' ? parsed : {};
    } catch (e) {
      return {};
    }
  }

  function writeLocalArchiveMap(map) {
    try {
      var keys = Object.keys(map || {});
      if (keys.length > 500) {
        keys.sort(function (a, b) {
          return String((map[b] && map[b].archived_at) || '').localeCompare(
            String((map[a] && map[a].archived_at) || '')
          );
        });
        var trimmed = {};
        keys.slice(0, 500).forEach(function (k) {
          trimmed[k] = map[k];
        });
        map = trimmed;
      }
      window.localStorage.setItem(LOCAL_ARCHIVE_KEY, JSON.stringify(map || {}));
    } catch (e) {}
  }

  function buildArchivePaths(storeId, ymdOrParts, moduleName, recordId) {
    var safeStore = resolveConcreteStoreId(storeId, null);
    var parts = typeof ymdOrParts === 'object' && ymdOrParts.yyyy ? ymdOrParts : parseYmdParts(ymdOrParts);
    var safeMod = normalizeModuleName(moduleName) || 'prescriptions';
    var safeRecId = sanitizeRecordId(recordId);
    var docId = safeMod + '_' + safeRecId;
    return {
      storeId: safeStore,
      yyyy: parts.yyyy,
      mm: parts.mm,
      dd: parts.dd,
      ymd: parts.ymd,
      module: safeMod,
      recordId: safeRecId,
      docId: docId,
      firestorePath: 'archives/' + safeStore + '/' + parts.yyyy + '/' + parts.mm + '/' + parts.dd + '/' + docId,
      githubFilePath: buildGitHubFilePath(safeStore, parts, safeMod)
    };
  }

  function buildArchiveDocument(collectionOrModule, record, storeId, tenantId) {
    var mod = normalizeModuleName(collectionOrModule);
    if (!mod || !record) {
      return null;
    }
    var safeStore = resolveConcreteStoreId(storeId, record);
    var parts = extractOperationDateParts(record);
    var safeRecId = sanitizeRecordId(record.id);
    var paths = buildArchivePaths(safeStore, parts, mod, safeRecId);
    var cleanData = stripBinaryAndMedia(record);

    return {
      schema: 'optigest-archive-v1',
      format: 'text/json-only',
      archive_path: paths.firestorePath,
      git_export_path: paths.githubFilePath,
      store_id: safeStore,
      tenant_id: tenantId || record.tenant_id || 'demo-tenant',
      module: mod,
      record_id: safeRecId,
      operation_date: parts.ymd,
      year: parts.yyyy,
      month: parts.mm,
      day: parts.dd,
      archived_at: new Date().toISOString(),
      app_version: window.APP_VERSION || window.OPTIGEST_APP_VERSION || '20261230-46',
      data: cleanData
    };
  }

  function emitArchiveUpdated(detail) {
    try {
      window.dispatchEvent(new CustomEvent('optigest:archive-updated', { detail: detail || {} }));
    } catch (e) {}
  }

  // ==========================================================================
  // SYNCHRONISATION AUTOMATIQUE VERS LE DOSSIER ARCHIVES GITHUB (API REST)
  // ==========================================================================

  function pushSingleModuleToGitHubNow(storeId, ymd, moduleName, retryCount) {
    var attempt = retryCount || 0;
    var cfg = loadGitHubConfig();
    if (!cfg.token) {
      ghRuntimeState.lastStatus = 'no-token';
      ghRuntimeState.lastMessage = 'Jeton GitHub non renseigné (stockage local uniquement).';
      emitGitHubStatus();
      return Promise.resolve({ ok: false, reason: 'no-token' });
    }
    if (!/^[^/\s]+\/[^/\s]+$/.test(cfg.repo)) {
      return Promise.resolve({ ok: false, error: 'Format dépôt invalide (attendu : propriétaire/dépôt).' });
    }

    var safeStore = resolveConcreteStoreId(storeId, null);
    var parts = parseYmdParts(ymd);
    var safeMod = normalizeModuleName(moduleName) || 'prescriptions';
    var ghPath = buildGitHubFilePath(safeStore, parts, safeMod, cfg.folder);
    var bundle = buildDailyExportStructure(safeStore, parts.ymd);
    var fileObj = bundle.files[ghPath] || bundle.files[safeStore + '/' + parts.yyyy + '/' + parts.mm + '/' + parts.dd + '/' + safeMod + '.json'];

    if (!fileObj) {
      return Promise.resolve({ ok: false, error: 'Structure JSON introuvable.' });
    }

    var encodedPath = ghPath
      .split('/')
      .map(function (seg) {
        return encodeURIComponent(seg);
      })
      .join('/');
    var apiBase = 'https://api.github.com/repos/' + cfg.repo + '/contents/' + encodedPath;
    var headers = {
      Accept: 'application/vnd.github+json',
      Authorization: 'Bearer ' + cfg.token,
      'Content-Type': 'application/json'
    };

    ghRuntimeState.busy = true;
    ghRuntimeState.lastStatus = 'syncing';
    ghRuntimeState.lastMessage = 'Envoi vers GitHub : ' + ghPath + '...';
    emitGitHubStatus({ path: ghPath });

    // 1. Récupérer le SHA existant si le fichier existe déjà sur GitHub
    return fetch(apiBase + '?ref=' + encodeURIComponent(cfg.branch) + '&t=' + Date.now(), {
      method: 'GET',
      headers: headers,
      cache: 'no-store'
    })
      .then(function (getRes) {
        if (getRes.status === 200) {
          return getRes.json().then(function (meta) {
            return meta && meta.sha ? meta.sha : null;
          });
        }
        if (getRes.status === 404) {
          return null;
        }
        return getRes.json().catch(function () { return {}; }).then(function (errBody) {
          var msg = (errBody && errBody.message) || 'Erreur GitHub HTTP ' + getRes.status;
          throw new Error(msg);
        });
      })
      .then(function (existingSha) {
        var jsonText = JSON.stringify(fileObj, null, 2) + '\n';
        var body = {
          message:
            'archive(' +
            safeStore +
            '): ' +
            parts.ymd +
            ' ' +
            safeMod +
            ' (' +
            fileObj.count +
            ' fiche(s))',
          content: utf8ToBase64(jsonText),
          branch: cfg.branch
        };
        if (existingSha) {
          body.sha = existingSha;
        }

        return fetch(apiBase, {
          method: 'PUT',
          headers: headers,
          body: JSON.stringify(body)
        }).then(function (putRes) {
          if (putRes.status === 409 && attempt < 1) {
            // Conflit concurrent (PC + téléphone simultanés) : nouvel essai immédiat
            return pushSingleModuleToGitHubNow(safeStore, parts.ymd, safeMod, attempt + 1);
          }
          if (!putRes.ok) {
            return putRes.json().catch(function () { return {}; }).then(function (errBody) {
              var msg = (errBody && errBody.message) || 'Erreur écriture GitHub HTTP ' + putRes.status;
              throw new Error(msg);
            });
          }
          return putRes.json().then(function (data) {
            var htmlUrl =
              (data && data.content && data.content.html_url) ||
              'https://github.com/' + cfg.repo + '/blob/' + cfg.branch + '/' + ghPath;
            var syncedAt = new Date().toISOString();

            var log = readGitHubSyncLog();
            log[ghPath] = {
              status: 'synced',
              repo: cfg.repo,
              branch: cfg.branch,
              path: ghPath,
              count: fileObj.count,
              synced_at: syncedAt,
              html_url: htmlUrl
            };
            writeGitHubSyncLog(log);

            ghRuntimeState.busy = false;
            ghRuntimeState.lastStatus = 'synced';
            ghRuntimeState.lastSyncedAt = syncedAt;
            ghRuntimeState.lastUrl = htmlUrl;
            ghRuntimeState.lastMessage = 'Stocké sur GitHub : ' + ghPath;
            emitGitHubStatus({ path: ghPath, htmlUrl: htmlUrl, count: fileObj.count });

            return {
              ok: true,
              path: ghPath,
              htmlUrl: htmlUrl,
              count: fileObj.count,
              syncedAt: syncedAt
            };
          });
        });
      })
      .catch(function (err) {
        var msg = (err && err.message) || 'Échec de synchronisation GitHub.';
        ghRuntimeState.busy = false;
        ghRuntimeState.lastStatus = 'error';
        ghRuntimeState.lastMessage = msg;
        emitGitHubStatus({ path: ghPath, error: msg });
        return { ok: false, path: ghPath, error: msg };
      });
  }

  function enqueueGitHubPush(storeId, ymd, moduleName) {
    var resultPromise = ghPushQueue.then(function () {
      return pushSingleModuleToGitHubNow(storeId, ymd, moduleName, 0);
    });
    ghPushQueue = resultPromise.catch(function () {});
    return resultPromise;
  }

  function scheduleGitHubAutoSync(storeId, ymd, moduleName) {
    var cfg = loadGitHubConfig();
    if (!cfg.autoPush || !cfg.token) {
      return;
    }
    var safeStore = resolveConcreteStoreId(storeId, null);
    var parts = parseYmdParts(ymd);
    var safeMod = normalizeModuleName(moduleName);
    if (!safeMod) {
      return;
    }
    var key = safeStore + '|' + parts.ymd + '|' + safeMod;
    if (ghPendingTimers[key]) {
      window.clearTimeout(ghPendingTimers[key]);
    }
    ghPendingTimers[key] = window.setTimeout(function () {
      delete ghPendingTimers[key];
      enqueueGitHubPush(safeStore, parts.ymd, safeMod);
    }, 900);
  }

  function testGitHubConnection() {
    var cfg = loadGitHubConfig();
    if (!cfg.token) {
      return Promise.resolve({ ok: false, error: 'Veuillez saisir un jeton GitHub (PAT).' });
    }
    if (!/^[^/\s]+\/[^/\s]+$/.test(cfg.repo)) {
      return Promise.resolve({ ok: false, error: 'Dépôt invalide (format attendu : FCI-APP/OPTIGEST-Archives).' });
    }
    return fetch('https://api.github.com/repos/' + cfg.repo, {
      method: 'GET',
      headers: {
        Accept: 'application/vnd.github+json',
        Authorization: 'Bearer ' + cfg.token
      },
      cache: 'no-store'
    })
      .then(function (res) {
        return res.json().catch(function () { return {}; }).then(function (body) {
          if (!res.ok) {
            return { ok: false, error: (body && body.message) || 'Accès refusé (HTTP ' + res.status + ').' };
          }
          return {
            ok: true,
            fullName: body.full_name || cfg.repo,
            isPrivate: Boolean(body.private),
            defaultBranch: body.default_branch || cfg.branch,
            canPush: Boolean(!body.permissions || body.permissions.push !== false)
          };
        });
      })
      .catch(function (err) {
        return { ok: false, error: (err && err.message) || 'Erreur réseau vers api.github.com.' };
      });
  }

  // Envoie tous les modules non vides d'une journée donnée vers GitHub
  function syncDayToGitHub(storeId, ymd) {
    var cfg = loadGitHubConfig();
    if (!cfg.token) {
      return Promise.resolve({ ok: false, error: 'Configurez votre jeton GitHub local dans la section ci-dessus.' });
    }
    var safeStore = resolveConcreteStoreId(storeId, null);
    var parts = parseYmdParts(ymd);
    var bundle = buildDailyExportStructure(safeStore, parts.ymd);
    var modulesToPush = ARCHIVE_MODULES.filter(function (mod) {
      var ghPath = buildGitHubFilePath(safeStore, parts, mod, cfg.folder);
      var f = bundle.files[ghPath];
      return f && f.count > 0;
    });

    if (modulesToPush.length === 0) {
      // S'il n'y a aucune fiche pour ce jour, pousser tout de même prescriptions.json si demandé ?
      // Non : informer proprement qu'aucune fiche n'est présente sur ce jour.
      return Promise.resolve({ ok: true, pushed: 0, errors: [], message: 'Aucune archive à envoyer pour cette date.' });
    }

    var results = [];
    var chain = Promise.resolve();
    modulesToPush.forEach(function (mod) {
      chain = chain.then(function () {
        return enqueueGitHubPush(safeStore, parts.ymd, mod).then(function (r) {
          results.push(r);
        });
      });
    });

    return chain.then(function () {
      var okCount = results.filter(function (r) { return r && r.ok; }).length;
      var errors = results.filter(function (r) { return !r || !r.ok; }).map(function (r) { return (r && r.error) || 'Erreur'; });
      return {
        ok: errors.length === 0,
        pushed: okCount,
        total: modulesToPush.length,
        errors: errors
      };
    });
  }

  // Envoie TOUTES les archives présentes dans BDD (toutes dates confondues) pour le magasin actif
  function syncAllBddArchivesToGitHub(storeId) {
    var cfg = loadGitHubConfig();
    if (!cfg.token) {
      return Promise.resolve({ ok: false, error: 'Configurez votre jeton GitHub local avant la synchronisation.' });
    }
    var safeStore = resolveConcreteStoreId(storeId, null);
    var dayModPairs = {};

    // 1. Depuis les archives locales
    var localMap = readLocalArchiveMap();
    Object.keys(localMap).forEach(function (k) {
      var entry = localMap[k];
      if (entry && entry.store_id === safeStore && entry.operation_date && entry.module) {
        dayModPairs[entry.operation_date + '|' + entry.module] = { ymd: entry.operation_date, mod: entry.module };
      }
    });

    // 2. Depuis les 5 collections actives du magasin (BDD complète)
    var fb = window.OPTIGEST_FIREBASE;
    if (fb && fb.localDb) {
      ARCHIVE_MODULES.forEach(function (mod) {
        var col = MODULE_TO_COLLECTION[mod];
        var records = fb.localDb.getAll(col) || [];
        records.forEach(function (rec) {
          if (!rec || rec._deleted === true || rec.store_id !== safeStore) {
            return;
          }
          var recParts = extractOperationDateParts(rec);
          dayModPairs[recParts.ymd + '|' + mod] = { ymd: recParts.ymd, mod: mod };
        });
      });
    }

    var jobs = Object.keys(dayModPairs)
      .sort()
      .map(function (k) {
        return dayModPairs[k];
      });

    if (jobs.length === 0) {
      return Promise.resolve({ ok: true, pushed: 0, total: 0, errors: [] });
    }

    var results = [];
    var chain = Promise.resolve();
    jobs.forEach(function (job) {
      chain = chain.then(function () {
        return enqueueGitHubPush(safeStore, job.ymd, job.mod).then(function (r) {
          results.push(r);
        });
      });
    });

    return chain.then(function () {
      var okCount = results.filter(function (r) { return r && r.ok; }).length;
      var errors = results.filter(function (r) { return !r || !r.ok; }).map(function (r) { return (r && r.error) || 'Erreur'; });
      return {
        ok: errors.length === 0,
        pushed: okCount,
        total: jobs.length,
        errors: errors
      };
    });
  }

  // Supprime tous les fichiers .json d'archives du magasin actif dans le dossier archives/ GitHub
  // (conserve README.md et n'affecte jamais les autres storeId)
  function clearGitHubArchives(storeId) {
    var cfg = loadGitHubConfig();
    if (!cfg.token) {
      return Promise.resolve({
        ok: false,
        error: 'Configurez votre jeton GitHub local (Configurer GitHub) avant de vider les archives sur GitHub.'
      });
    }
    if (!/^[^/\s]+\/[^/\s]+$/.test(cfg.repo)) {
      return Promise.resolve({ ok: false, error: 'Dépôt GitHub invalide.' });
    }

    var isAll = storeId === 'ALL';
    var safeStore = isAll ? 'ALL' : resolveConcreteStoreId(storeId, null);
    var prefixFolder = normalizeFolderPrefix(cfg.folder);
    var targetPrefix = isAll
      ? (prefixFolder ? prefixFolder + '/' : '')
      : (prefixFolder ? prefixFolder + '/' + safeStore + '/' : safeStore + '/');

    var headers = {
      Accept: 'application/vnd.github+json',
      Authorization: 'Bearer ' + cfg.token,
      'Content-Type': 'application/json'
    };

    ghRuntimeState.busy = true;
    ghRuntimeState.lastStatus = 'syncing';
    ghRuntimeState.lastMessage = 'Analyse des archives GitHub (' + (targetPrefix || 'racine') + ')...';
    emitGitHubStatus();

    var treeUrl =
      'https://api.github.com/repos/' +
      cfg.repo +
      '/git/trees/' +
      encodeURIComponent(cfg.branch) +
      '?recursive=1&t=' +
      Date.now();

    return fetch(treeUrl, {
      method: 'GET',
      headers: headers,
      cache: 'no-store'
    })
      .then(function (res) {
        return res.json().catch(function () { return {}; }).then(function (body) {
          if (!res.ok) {
            throw new Error((body && body.message) || 'Impossible de lister le dépôt GitHub (HTTP ' + res.status + ').');
          }
          var tree = Array.isArray(body.tree) ? body.tree : [];
          return tree.filter(function (node) {
            if (!node || node.type !== 'blob' || !node.path || !node.sha) return false;
            if (!/\.json$/i.test(node.path)) return false;
            if (targetPrefix && node.path.indexOf(targetPrefix) !== 0) return false;
            return true;
          });
        });
      })
      .then(function (filesToDelete) {
        if (filesToDelete.length === 0) {
          ghRuntimeState.busy = false;
          ghRuntimeState.lastStatus = 'synced';
          ghRuntimeState.lastMessage = 'Aucune archive JSON présente sur GitHub pour ' + safeStore + '.';
          emitGitHubStatus();
          return {
            ok: true,
            deleted: 0,
            total: 0,
            targetPrefix: targetPrefix,
            errors: []
          };
        }

        var deletedCount = 0;
        var errors = [];
        var chain = Promise.resolve();

        filesToDelete.forEach(function (fileNode, idx) {
          chain = chain.then(function () {
            var encodedPath = fileNode.path
              .split('/')
              .map(function (seg) { return encodeURIComponent(seg); })
              .join('/');
            var delUrl = 'https://api.github.com/repos/' + cfg.repo + '/contents/' + encodedPath;

            ghRuntimeState.lastMessage =
              'Suppression GitHub (' + (idx + 1) + '/' + filesToDelete.length + ') : ' + fileNode.path;
            emitGitHubStatus();

            return fetch(delUrl, {
              method: 'DELETE',
              headers: headers,
              body: JSON.stringify({
                message: 'chore(archive): vider archive GitHub ' + fileNode.path + ' (' + safeStore + ')',
                sha: fileNode.sha,
                branch: cfg.branch
              })
            })
              .then(function (delRes) {
                if (delRes.ok || delRes.status === 404) {
                  deletedCount += 1;
                  return;
                }
                return delRes.json().catch(function () { return {}; }).then(function (errBody) {
                  errors.push(
                    fileNode.path + ': ' + ((errBody && errBody.message) || 'HTTP ' + delRes.status)
                  );
                });
              })
              .catch(function (err) {
                errors.push(fileNode.path + ': ' + ((err && err.message) || 'Erreur réseau'));
              });
          });
        });

        return chain.then(function () {
          // Nettoyer le journal local des fichiers supprimés sur GitHub
          var ghLog = readGitHubSyncLog();
          var nextLog = {};
          Object.keys(ghLog).forEach(function (p) {
            if (targetPrefix && p.indexOf(targetPrefix) === 0) {
              return;
            }
            if (!targetPrefix && /\.json$/i.test(p)) {
              return;
            }
            nextLog[p] = ghLog[p];
          });
          writeGitHubSyncLog(nextLog);

          ghRuntimeState.busy = false;
          ghRuntimeState.lastStatus = errors.length === 0 ? 'synced' : 'error';
          ghRuntimeState.lastSyncedAt = new Date().toISOString();
          ghRuntimeState.lastMessage =
            deletedCount + ' fichier(s) JSON supprimé(s) sur GitHub (' + (targetPrefix || cfg.repo) + ').';
          emitGitHubStatus();

          return {
            ok: errors.length === 0,
            deleted: deletedCount,
            total: filesToDelete.length,
            targetPrefix: targetPrefix,
            errors: errors
          };
        });
      })
      .catch(function (err) {
        var msg = (err && err.message) || 'Erreur lors de la suppression des archives GitHub.';
        ghRuntimeState.busy = false;
        ghRuntimeState.lastStatus = 'error';
        ghRuntimeState.lastMessage = msg;
        emitGitHubStatus({ error: msg });
        return { ok: false, deleted: 0, total: 0, targetPrefix: targetPrefix, error: msg, errors: [msg] };
      });
  }

  // ==========================================================================
  // ARCHIVAGE AUTOMATIQUE À CHAQUE SAUVEGARDE (FIRESTORE + GITHUB AUTO)
  // ==========================================================================

  function archiveRecord(collectionOrModule, record, options) {
    var opts = options || {};
    var mod = normalizeModuleName(collectionOrModule);
    if (!mod || !record || record._deleted === true) {
      return Promise.resolve(null);
    }

    var fb = window.OPTIGEST_FIREBASE;
    var activeStore = opts.storeId || (record && record.store_id) || 'MAG-A';
    var activeTenant =
      opts.tenantId ||
      (record && record.tenant_id) ||
      (fb && fb.DEV_PROFILE && fb.DEV_PROFILE.tenant_id) ||
      'demo-tenant';

    var archiveDoc = buildArchiveDocument(mod, record, activeStore, activeTenant);
    if (!archiveDoc) {
      return Promise.resolve(null);
    }

    // 1. Miroir local léger immédiat (visible dans Archives & BDD)
    var localMap = readLocalArchiveMap();
    localMap[archiveDoc.archive_path] = archiveDoc;
    writeLocalArchiveMap(localMap);

    emitArchiveUpdated({
      storeId: archiveDoc.store_id,
      ymd: archiveDoc.operation_date,
      module: archiveDoc.module,
      archivePath: archiveDoc.archive_path
    });

    // 2. Envoi automatique vers le dossier archives/ GitHub (si jeton local configuré)
    if (opts.skipGitHub !== true) {
      scheduleGitHubAutoSync(archiveDoc.store_id, archiveDoc.operation_date, archiveDoc.module);
    }

    // 3. Écriture Firestore séparée des données actives
    var db = fb && typeof fb.getDb === 'function' ? fb.getDb() : null;
    if (!db) {
      return Promise.resolve(archiveDoc);
    }

    return db
      .collection('archives')
      .doc(archiveDoc.store_id)
      .collection(archiveDoc.year)
      .doc(archiveDoc.month)
      .collection(archiveDoc.day)
      .doc(archiveDoc.module + '_' + archiveDoc.record_id)
      .set(archiveDoc, { merge: true })
      .then(function () {
        return archiveDoc;
      })
      .catch(function () {
        return archiveDoc;
      });
  }

  function unsubscribeDayArchives() {
    if (typeof activeDayUnsubscribe === 'function') {
      try {
        activeDayUnsubscribe();
      } catch (e) {}
    }
    activeDayUnsubscribe = null;
  }

  var ARCHIVE_RESET_KEY = 'optigest_archive_reset_at_v1';

  function readArchiveResetMap() {
    try {
      var raw = window.localStorage.getItem(ARCHIVE_RESET_KEY);
      var parsed = raw ? JSON.parse(raw) : {};
      return parsed && typeof parsed === 'object' ? parsed : {};
    } catch (e) {
      return {};
    }
  }

  function getStoreResetTimestamp(storeId) {
    var map = readArchiveResetMap();
    var allTs = map.ALL || '';
    var storeTs = map[storeId] || '';
    return storeTs > allTs ? storeTs : allTs;
  }

  function isEntryBeforeReset(entry, storeId) {
    if (!entry) return true;
    var resetTs = getStoreResetTimestamp(storeId || entry.store_id);
    if (!resetTs) return false;
    var entryTs = String(entry.archived_at || (entry.data && entry.data.updated_at) || '');
    return Boolean(entryTs && entryTs <= resetTs);
  }

  function clearStoreArchives(storeId) {
    var target = String(storeId || 'MAG-A').trim();
    var isAll = target === 'ALL';
    var nowIso = new Date().toISOString();

    // 1. Mémoriser l'horodatage de remise à zéro pour masquer les anciennes archives distantes immuables
    var resetMap = readArchiveResetMap();
    if (isAll) {
      resetMap.ALL = nowIso;
      resetMap['MAG-A'] = nowIso;
      resetMap['MAG-B'] = nowIso;
    } else {
      resetMap[target] = nowIso;
    }
    try {
      window.localStorage.setItem(ARCHIVE_RESET_KEY, JSON.stringify(resetMap));
    } catch (e) {}

    // 2. Annuler les envois GitHub en attente pour ce magasin
    Object.keys(ghPendingTimers).forEach(function (k) {
      if (isAll || k.indexOf(target + '|') === 0) {
        window.clearTimeout(ghPendingTimers[k]);
        delete ghPendingTimers[k];
      }
    });

    // 3. Nettoyer le miroir local d'archives + tentative de suppression Firestore si règles dev
    var localMap = readLocalArchiveMap();
    var fb = window.OPTIGEST_FIREBASE;
    var db = fb && typeof fb.getDb === 'function' ? fb.getDb() : null;
    var keptMap = {};

    Object.keys(localMap).forEach(function (k) {
      var entry = localMap[k];
      if (!entry) return;
      if (isAll || entry.store_id === target) {
        if (db && entry.store_id && entry.year && entry.month && entry.day && entry.module && entry.record_id) {
          db.collection('archives')
            .doc(entry.store_id)
            .collection(entry.year)
            .doc(entry.month)
            .collection(entry.day)
            .doc(entry.module + '_' + entry.record_id)
            .delete()
            .catch(function () {});
        }
      } else {
        keptMap[k] = entry;
      }
    });
    writeLocalArchiveMap(keptMap);

    // 4. Vider le cache distant en mémoire pour ce magasin
    Object.keys(remoteDayCache).forEach(function (cacheKey) {
      if (isAll || cacheKey.indexOf(target + '/') === 0) {
        remoteDayCache[cacheKey] = [];
      }
    });

    // 5. Nettoyer le journal d'état GitHub (sans toucher au jeton GitHub !)
    var ghLog = readGitHubSyncLog();
    var keptLog = {};
    Object.keys(ghLog).forEach(function (path) {
      if (!isAll && path.indexOf('/' + target + '/') === -1 && path.indexOf(target + '/') !== 0) {
        keptLog[path] = ghLog[path];
      }
    });
    writeGitHubSyncLog(keptLog);

    emitArchiveUpdated({
      storeId: target,
      cleared: true,
      clearedAt: nowIso
    });
    return true;
  }

  // Écouteur temps réel onSnapshot sur archives/{storeId}/{YYYY}/{MM}/{DD}
  function subscribeDayArchives(storeId, ymd, onUpdate) {
    unsubscribeDayArchives();

    var safeStore = resolveConcreteStoreId(storeId, null);
    var parts = parseYmdParts(ymd);
    var cacheKey = safeStore + '/' + parts.ymd;
    var fb = window.OPTIGEST_FIREBASE;
    var db = fb && typeof fb.getDb === 'function' ? fb.getDb() : null;

    if (!db || !safeStore) {
      return unsubscribeDayArchives;
    }

    var ref = db
      .collection('archives')
      .doc(safeStore)
      .collection(parts.yyyy)
      .doc(parts.mm)
      .collection(parts.dd);

    activeDayUnsubscribe = ref.onSnapshot(
      function (snapshot) {
        var list = snapshot.docs
          .map(function (doc) {
            return Object.assign({ id: doc.id }, doc.data() || {});
          })
          .filter(function (entry) {
            return entry.store_id === safeStore && !isEntryBeforeReset(entry, safeStore);
          });

        remoteDayCache[cacheKey] = list;

        var localMap = readLocalArchiveMap();
        list.forEach(function (entry) {
          if (entry.archive_path) {
            localMap[entry.archive_path] = entry;
          }
        });
        writeLocalArchiveMap(localMap);

        if (typeof onUpdate === 'function') {
          onUpdate(list);
        }
        emitArchiveUpdated({
          storeId: safeStore,
          ymd: parts.ymd,
          count: list.length,
          source: 'firestore-onSnapshot'
        });
      },
      function () {}
    );

    return unsubscribeDayArchives;
  }

  // Récupère toutes les archives 100 % texte pour un storeId + jour donné
  function getDayArchiveEntries(storeId, ymd, moduleFilter) {
    var safeStore = resolveConcreteStoreId(storeId, null);
    var parts = parseYmdParts(ymd);
    var cacheKey = safeStore + '/' + parts.ymd;
    var byKey = {};

    (remoteDayCache[cacheKey] || []).forEach(function (entry) {
      if (entry && entry.store_id === safeStore && !isEntryBeforeReset(entry, safeStore)) {
        var k = entry.archive_path || (entry.module + '_' + entry.record_id);
        byKey[k] = entry;
      }
    });

    var localMap = readLocalArchiveMap();
    Object.keys(localMap).forEach(function (k) {
      var entry = localMap[k];
      if (
        entry &&
        entry.store_id === safeStore &&
        entry.operation_date === parts.ymd &&
        !isEntryBeforeReset(entry, safeStore) &&
        !byKey[k]
      ) {
        byKey[k] = entry;
      }
    });

    var fb = window.OPTIGEST_FIREBASE;
    if (fb && fb.localDb) {
      ARCHIVE_MODULES.forEach(function (mod) {
        var col = MODULE_TO_COLLECTION[mod];
        var records = fb.localDb.getAll(col) || [];
        records.forEach(function (rec) {
          if (!rec || rec._deleted === true || rec.store_id !== safeStore) {
            return;
          }
          var recParts = extractOperationDateParts(rec);
          if (recParts.ymd !== parts.ymd) {
            return;
          }
          var built = buildArchiveDocument(mod, rec, safeStore, rec.tenant_id);
          if (built && !isEntryBeforeReset(built, safeStore) && !byKey[built.archive_path]) {
            byKey[built.archive_path] = built;
          }
        });
      });
    }

    var all = Object.keys(byKey).map(function (k) {
      return byKey[k];
    });

    if (moduleFilter && moduleFilter !== 'ALL') {
      all = all.filter(function (entry) {
        return entry.module === moduleFilter;
      });
    }

    all.sort(function (a, b) {
      return String(b.archived_at || '').localeCompare(String(a.archived_at || ''));
    });

    return all;
  }

  // Construit l'arborescence exacte : {folder}/{storeId}/{YYYY}/{MM}/{DD}/{module}.json
  function buildDailyExportStructure(storeId, ymd) {
    var cfg = loadGitHubConfig();
    var safeStore = resolveConcreteStoreId(storeId, null);
    var parts = parseYmdParts(ymd);
    var entries = getDayArchiveEntries(safeStore, parts.ymd, 'ALL');
    var grouped = {};

    ARCHIVE_MODULES.forEach(function (mod) {
      grouped[mod] = [];
    });

    entries.forEach(function (entry) {
      if (grouped[entry.module]) {
        grouped[entry.module].push({
          record_id: entry.record_id,
          firestore_path: entry.archive_path,
          operation_date: entry.operation_date,
          archived_at: entry.archived_at,
          data: stripBinaryAndMedia(entry.data)
        });
      }
    });

    var files = {};
    ARCHIVE_MODULES.forEach(function (mod) {
      var relPath = buildGitHubFilePath(safeStore, parts, mod, cfg.folder);
      files[relPath] = {
        repository: cfg.repo || 'FCI-APP/OPTIGEST-Archives',
        target_path: relPath,
        firestore_prefix: 'archives/' + safeStore + '/' + parts.yyyy + '/' + parts.mm + '/' + parts.dd + '/',
        format: 'text/json-only',
        store_id: safeStore,
        module: mod,
        date: parts.ymd,
        count: grouped[mod].length,
        exported_at: new Date().toISOString(),
        records: grouped[mod]
      };
    });

    var prefixPart = cfg.folder ? cfg.folder + '/' : '';
    return {
      schema: 'optigest-daily-archive-export-v1',
      repository: cfg.repo || 'FCI-APP/OPTIGEST-Archives',
      format: 'text/json-only',
      app_version: window.APP_VERSION || window.OPTIGEST_APP_VERSION || '20261230-46',
      store_id: safeStore,
      date: parts.ymd,
      hierarchy: prefixPart + safeStore + '/' + parts.yyyy + '/' + parts.mm + '/' + parts.dd + '/{module}.json',
      exported_at: new Date().toISOString(),
      total_records: entries.length,
      files: files
    };
  }

  function triggerJsonDownload(filename, payloadObj) {
    var jsonText = JSON.stringify(payloadObj, null, 2);
    var blob = new Blob([jsonText], { type: 'application/json;charset=utf-8' });
    var url = URL.createObjectURL(blob);
    var a = document.createElement('a');
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    window.setTimeout(function () {
      document.body.removeChild(a);
      URL.revokeObjectURL(url);
    }, 300);
    return filename;
  }

  function exportDailyArchiveBundle(storeId, ymd) {
    var safeStore = resolveConcreteStoreId(storeId, null);
    var parts = parseYmdParts(ymd);
    var bundle = buildDailyExportStructure(safeStore, parts.ymd);
    var filename = safeStore + '_' + parts.yyyy + '-' + parts.mm + '-' + parts.dd + '_archive.json';
    triggerJsonDownload(filename, bundle);
    return {
      filename: filename,
      totalRecords: bundle.total_records,
      hierarchy: bundle.hierarchy
    };
  }

  function exportSingleModuleArchive(storeId, ymd, moduleName) {
    var cfg = loadGitHubConfig();
    var safeStore = resolveConcreteStoreId(storeId, null);
    var parts = parseYmdParts(ymd);
    var safeMod = normalizeModuleName(moduleName) || 'prescriptions';
    var bundle = buildDailyExportStructure(safeStore, parts.ymd);
    var relPath = buildGitHubFilePath(safeStore, parts, safeMod, cfg.folder);
    var fileObj = bundle.files[relPath];
    var filename = safeMod + '.json';
    triggerJsonDownload(filename, fileObj);
    return {
      filename: filename,
      targetPath: relPath,
      count: fileObj ? fileObj.count : 0
    };
  }

  window.OPTIGEST_ARCHIVE = {
    ARCHIVE_MODULES: ARCHIVE_MODULES,
    MODULE_LABELS: MODULE_LABELS,
    COLLECTION_TO_MODULE: COLLECTION_TO_MODULE,
    DEFAULT_GH_CONFIG: DEFAULT_GH_CONFIG,
    formatTodayYmd: formatTodayYmd,
    parseYmdParts: parseYmdParts,
    extractOperationDateParts: extractOperationDateParts,
    stripBinaryAndMedia: stripBinaryAndMedia,
    buildArchivePaths: buildArchivePaths,
    buildGitHubFilePath: buildGitHubFilePath,
    buildArchiveDocument: buildArchiveDocument,
    archiveRecord: archiveRecord,
    clearStoreArchives: clearStoreArchives,
    subscribeDayArchives: subscribeDayArchives,
    unsubscribeDayArchives: unsubscribeDayArchives,
    getDayArchiveEntries: getDayArchiveEntries,
    buildDailyExportStructure: buildDailyExportStructure,
    exportDailyArchiveBundle: exportDailyArchiveBundle,
    exportSingleModuleArchive: exportSingleModuleArchive,
    loadGitHubConfig: loadGitHubConfig,
    saveGitHubConfig: saveGitHubConfig,
    readGitHubSyncLog: readGitHubSyncLog,
    getGitHubRuntimeState: getGitHubRuntimeState,
    testGitHubConnection: testGitHubConnection,
    pushModuleToGitHub: enqueueGitHubPush,
    syncDayToGitHub: syncDayToGitHub,
    syncAllBddArchivesToGitHub: syncAllBddArchivesToGitHub,
    clearGitHubArchives: clearGitHubArchives
  };
})();
