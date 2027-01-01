/* ==========================================================================
   OPTIGEST v3.0 — Système d'Archivage 100 % TEXTE Hiérarchique (Zéro PAT client)
   - Archivage temps réel 100 % TEXTE (JSON uniquement, aucun PDF ni image)
     séparé des données actives dans Cloud Firestore :
       archives/{storeId}/{YYYY}/{MM}/{DD}/{module}_{recordId}
   - Aucun jeton GitHub (PAT) ni appel api.github.com côté navigateur/mobile :
     la synchronisation vers FCI-APP/OPTIGEST-Archives est exécutée côté
     serveur via GitHub Actions (secrets.GITHUB_TOKEN, sans expiration).
   - Export local de confort "Télécharger l'archive du jour (JSON)" structuré
     selon : {storeId}/{YYYY}/{MM}/{DD}/{module}.json
   - Isolation stricte : chaque lecture/écriture inclut obligatoirement storeId.
   ========================================================================== */

(function () {
  'use strict';

  var LOCAL_ARCHIVE_KEY = 'optigest_archives_text_v1';
  var ARCHIVE_RESET_KEY = 'optigest_archive_reset_at_v1';
  var LEGACY_GH_KEYS = [
    'optigest_gh_archive_session_v1',
    'optigest_gh_archive_local_v1',
    'optigest_gh_archive_log_v1'
  ];

  var ARCHIVE_REPO = 'FCI-APP/OPTIGEST-Archives';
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

  // Purge proactive de tout ancien jeton PAT GitHub éventuellement présent dans le navigateur
  (function purgeLegacyClientGitHubTokens() {
    LEGACY_GH_KEYS.forEach(function (k) {
      try {
        window.localStorage.removeItem(k);
      } catch (e) {}
      try {
        window.sessionStorage.removeItem(k);
      } catch (e2) {}
    });
  })();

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

  function buildExportFilePath(storeId, ymdOrParts, moduleName) {
    var safeStore = resolveConcreteStoreId(storeId, null);
    var parts = typeof ymdOrParts === 'object' && ymdOrParts.yyyy ? ymdOrParts : parseYmdParts(ymdOrParts);
    var safeMod = normalizeModuleName(moduleName) || 'prescriptions';
    return safeStore + '/' + parts.yyyy + '/' + parts.mm + '/' + parts.dd + '/' + safeMod + '.json';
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
      githubFilePath: buildExportFilePath(safeStore, parts, safeMod)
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
      app_version: window.APP_VERSION || window.OPTIGEST_APP_VERSION || '20270101-48',
      data: cleanData
    };
  }

  function emitArchiveUpdated(detail) {
    try {
      window.dispatchEvent(new CustomEvent('optigest:archive-updated', { detail: detail || {} }));
    } catch (e) {}
  }

  // Enregistrement temps réel 100 % TEXTE dans Cloud Firestore :
  // archives/{storeId}/{YYYY}/{MM}/{DD}/{module}_{recordId}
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

    // 1. Miroir local léger immédiat
    var localMap = readLocalArchiveMap();
    localMap[archiveDoc.archive_path] = archiveDoc;
    writeLocalArchiveMap(localMap);

    emitArchiveUpdated({
      storeId: archiveDoc.store_id,
      ymd: archiveDoc.operation_date,
      module: archiveDoc.module,
      archivePath: archiveDoc.archive_path
    });

    // 2. Écriture Cloud Firestore dédiée et séparée des données actives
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

  function clearStoreArchives(storeId) {
    var target = String(storeId || 'MAG-A').trim();
    var isAll = target === 'ALL';
    var nowIso = new Date().toISOString();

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

    Object.keys(remoteDayCache).forEach(function (cacheKey) {
      if (isAll || cacheKey.indexOf(target + '/') === 0) {
        remoteDayCache[cacheKey] = [];
      }
    });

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

  // Construit l'arborescence exacte : {storeId}/{YYYY}/{MM}/{DD}/{module}.json
  function buildDailyExportStructure(storeId, ymd) {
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
      var relPath = buildExportFilePath(safeStore, parts, mod);
      files[relPath] = {
        repository: ARCHIVE_REPO,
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

    return {
      schema: 'optigest-daily-archive-export-v1',
      repository: ARCHIVE_REPO,
      format: 'text/json-only',
      app_version: window.APP_VERSION || window.OPTIGEST_APP_VERSION || '20270101-48',
      store_id: safeStore,
      date: parts.ymd,
      hierarchy: safeStore + '/' + parts.yyyy + '/' + parts.mm + '/' + parts.dd + '/{module}.json',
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
    var safeStore = resolveConcreteStoreId(storeId, null);
    var parts = parseYmdParts(ymd);
    var safeMod = normalizeModuleName(moduleName) || 'prescriptions';
    var bundle = buildDailyExportStructure(safeStore, parts.ymd);
    var relPath = buildExportFilePath(safeStore, parts, safeMod);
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
    ARCHIVE_REPO: ARCHIVE_REPO,
    ARCHIVE_MODULES: ARCHIVE_MODULES,
    MODULE_LABELS: MODULE_LABELS,
    COLLECTION_TO_MODULE: COLLECTION_TO_MODULE,
    formatTodayYmd: formatTodayYmd,
    parseYmdParts: parseYmdParts,
    extractOperationDateParts: extractOperationDateParts,
    stripBinaryAndMedia: stripBinaryAndMedia,
    buildArchivePaths: buildArchivePaths,
    buildExportFilePath: buildExportFilePath,
    buildArchiveDocument: buildArchiveDocument,
    archiveRecord: archiveRecord,
    clearStoreArchives: clearStoreArchives,
    subscribeDayArchives: subscribeDayArchives,
    unsubscribeDayArchives: unsubscribeDayArchives,
    getDayArchiveEntries: getDayArchiveEntries,
    buildDailyExportStructure: buildDailyExportStructure,
    exportDailyArchiveBundle: exportDailyArchiveBundle,
    exportSingleModuleArchive: exportSingleModuleArchive
  };
})();
