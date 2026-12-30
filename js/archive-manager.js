/* ==========================================================================
   OPTIGEST v3.0 — Système d'Archivage 100 % TEXTE Hiérarchique (Modèle FCI / GA)
   - Séparé des données actives dans Cloud Firestore :
       archives/{storeId}/{YYYY}/{MM}/{DD}/{module}_{recordId}
   - Export JSON quotidien structuré pour dépôt GitHub privé séparé
     (FCI-APP/OPTIGEST-Archives) :
       {storeId}/{YYYY}/{MM}/{DD}/{module}.json
   - 100 % TEXTE (JSON léger uniquement) : zéro PDF, zéro image base64,
     zéro fichier binaire, zéro clé API ou jeton privé.
   - Isolation stricte : chaque lecture/écriture inclut obligatoirement storeId.
   ========================================================================== */

(function () {
  'use strict';

  var LOCAL_ARCHIVE_KEY = 'optigest_archives_text_v1';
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
      // Bloquer tout contenu binaire data:image, data:application/pdf, base64 lourd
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
        // Remplacer la signature canvas base64 par un simple indicateur booléen texte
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
      // Limiter le miroir local aux 500 archives les plus récentes (Firestore garde l'historique complet)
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
    } catch (e) {
      // Ignore quota errors
    }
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
      githubFilePath: safeStore + '/' + parts.yyyy + '/' + parts.mm + '/' + parts.dd + '/' + safeMod + '.json'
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
      app_version: window.OPTIGEST_APP_VERSION || '20261230-43',
      data: cleanData
    };
  }

  function emitArchiveUpdated(detail) {
    try {
      window.dispatchEvent(new CustomEvent('optigest:archive-updated', { detail: detail || {} }));
    } catch (e) {
      // Ignore
    }
  }

  // Enregistrement immédiat 100 % texte dans Firestore :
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

    // 2. Écriture Firestore séparée des données actives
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
        // Ne pas bloquer le flux métier si règles Firestore en attente ou hors-ligne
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
            return entry.store_id === safeStore;
          });

        remoteDayCache[cacheKey] = list;

        // Mettre à jour le miroir local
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
      function () {
        // Repli silencieux sur le cache local si permission-denied ou hors-ligne
      }
    );

    return unsubscribeDayArchives;
  }

  // Récupère toutes les archives 100 % texte pour un storeId + jour donné
  function getDayArchiveEntries(storeId, ymd, moduleFilter) {
    var safeStore = resolveConcreteStoreId(storeId, null);
    var parts = parseYmdParts(ymd);
    var cacheKey = safeStore + '/' + parts.ymd;
    var byKey = {};

    // 1. Entrées distantes reçues via onSnapshot sur archives/{storeId}/{YYYY}/{MM}/{DD}
    (remoteDayCache[cacheKey] || []).forEach(function (entry) {
      if (entry && entry.store_id === safeStore) {
        var k = entry.archive_path || (entry.module + '_' + entry.record_id);
        byKey[k] = entry;
      }
    });

    // 2. Entrées du miroir local filtrées strictement par storeId + date
    var localMap = readLocalArchiveMap();
    Object.keys(localMap).forEach(function (k) {
      var entry = localMap[k];
      if (
        entry &&
        entry.store_id === safeStore &&
        entry.operation_date === parts.ymd &&
        !byKey[k]
      ) {
        byKey[k] = entry;
      }
    });

    // 3. Compléter avec les fiches actives du même storeId et même jour (en JSON 100 % texte)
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
          if (built && !byKey[built.archive_path]) {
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
      var relPath = safeStore + '/' + parts.yyyy + '/' + parts.mm + '/' + parts.dd + '/' + mod + '.json';
      files[relPath] = {
        repository: 'FCI-APP/OPTIGEST-Archives',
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
      repository: 'FCI-APP/OPTIGEST-Archives',
      format: 'text/json-only',
      app_version: window.OPTIGEST_APP_VERSION || '20261230-43',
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
    var relPath = safeStore + '/' + parts.yyyy + '/' + parts.mm + '/' + parts.dd + '/' + safeMod + '.json';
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
    formatTodayYmd: formatTodayYmd,
    parseYmdParts: parseYmdParts,
    extractOperationDateParts: extractOperationDateParts,
    stripBinaryAndMedia: stripBinaryAndMedia,
    buildArchivePaths: buildArchivePaths,
    buildArchiveDocument: buildArchiveDocument,
    archiveRecord: archiveRecord,
    subscribeDayArchives: subscribeDayArchives,
    unsubscribeDayArchives: unsubscribeDayArchives,
    getDayArchiveEntries: getDayArchiveEntries,
    buildDailyExportStructure: buildDailyExportStructure,
    exportDailyArchiveBundle: exportDailyArchiveBundle,
    exportSingleModuleArchive: exportSingleModuleArchive
  };
})();
