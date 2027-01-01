/* ==========================================================================
   OPTIGEST v3.0 — Client Firebase & Synchronisation Temps Réel (onSnapshot)
   - Passer DEV_MODE_BYPASS_AUTH à false à la fin du projet pour réactiver
     l'écran de connexion Firebase Auth et le contrôle multi-tenant strict.
   - Synchronisation temps réel Cloud Firestore (onSnapshot) active sur les
     collections métier filtrées par store_id :
     prescriptions, orders, products (#inventory), deliveries, payments,
     clients, reminders, client_ledger, supplier_payments.
   - Toute création, modification ou suppression est écrite dans Firestore et
     répercutée instantanément entre PC et téléphone connectés au même storeId.
   - Cache miroir localStorage + persistance hors-ligne Firestore pour un
     affichage instantané sans perte de données en cas de coupure réseau.
   ========================================================================== */

(function () {
  'use strict';

  // >>> PASSER À false À LA FIN POUR RÉACTIVER L'ÉCRAN AUTH STRICT <<<
  const DEV_MODE_BYPASS_AUTH = true;

  var COLLECTIONS = {
    TENANTS: 'tenants',
    STORES: 'stores',
    PROFILES: 'profiles',
    USER_STORES: 'user_stores',
    CLIENTS: 'clients',
    PRESCRIPTIONS: 'prescriptions',
    PRODUCTS: 'products',
    ORDERS: 'orders',
    PAYMENTS: 'payments',
    DELIVERIES: 'deliveries',
    REMINDERS: 'reminders',
    CLIENT_LEDGER: 'client_ledger',
    SUPPLIER_PAYMENTS: 'supplier_payments'
  };

  // Collections métier écoutées en temps réel via onSnapshot par storeId
  var SYNCED_COLLECTIONS = [
    COLLECTIONS.PRESCRIPTIONS,
    COLLECTIONS.ORDERS,
    COLLECTIONS.PRODUCTS,
    COLLECTIONS.DELIVERIES,
    COLLECTIONS.PAYMENTS,
    COLLECTIONS.CLIENTS,
    COLLECTIONS.REMINDERS,
    COLLECTIONS.CLIENT_LEDGER,
    COLLECTIONS.SUPPLIER_PAYMENTS
  ];

  const firebaseConfig = {
    apiKey: 'AIzaSyDyhjJXdgd8zpvn1lmPqvNTZqdUbNgS9pU',
    authDomain: 'optigest-app.firebaseapp.com',
    projectId: 'optigest-app',
    storageBucket: 'optigest-app.firebasestorage.app',
    messagingSenderId: '357946322183',
    appId: '1:357946322183:web:7b012d4332c5686f6369a2'
  };

  var rawConfig = window.OPTIGEST_CONFIG || {};
  var activeConfig = Object.assign({}, firebaseConfig, rawConfig.firebaseConfig || {});
  var hasFirebaseConfig = Boolean(
    typeof activeConfig.apiKey === 'string' &&
      activeConfig.apiKey.trim() &&
      typeof activeConfig.projectId === 'string' &&
      activeConfig.projectId.trim()
  );

  var DEMO_MODE = DEV_MODE_BYPASS_AUTH || !hasFirebaseConfig || rawConfig.DEMO_MODE === true;

  var DEV_PROFILE = {
    uid: 'dev-super-admin',
    email: 'dev@optigest.local',
    full_name: 'Super Admin (Dev)',
    role: 'super_admin',
    tenant_id: 'demo-tenant',
    store_id: 'MAG-A',
    status: 'active'
  };

  var LS_PREFIX = 'optigest_dev_v1_';

  var appInstance = null;
  var authInstance = null;
  var dbInstance = null;
  var persistenceAttempted = false;

  // État des abonnements temps réel onSnapshot
  var activeContext = {
    tenantId: DEV_PROFILE.tenant_id,
    storeId: DEV_PROFILE.store_id
  };
  var activeUnsubscribers = {};
  var activeDataChangeCallback = null;
  var cloudSyncedIdsByKey = {};
  var demoSeedIdsCache = null;

  var syncState = {
    status: 'idle', // 'idle' | 'connecting' | 'connected' | 'permission-denied' | 'offline' | 'error'
    lastSyncAt: null,
    activeListeners: 0,
    storeId: DEV_PROFILE.store_id,
    errorCode: '',
    errorMessage: ''
  };

  // ==========================================================================
  // UTILITAIRES CACHE LOCAL & ASSAINISSEMENT FIRESTORE
  // ==========================================================================

  function readLocalCollection(collectionName) {
    try {
      var raw = window.localStorage.getItem(LS_PREFIX + collectionName);
      var parsed = raw ? JSON.parse(raw) : [];
      return Array.isArray(parsed) ? parsed : [];
    } catch (e) {
      return [];
    }
  }

  function writeLocalMirrorOnly(collectionName, items) {
    try {
      window.localStorage.setItem(LS_PREFIX + collectionName, JSON.stringify(items || []));
    } catch (e) {
      // Ignore quota / private browsing errors
    }
  }

  function generateLocalId(prefix) {
    return (prefix || 'id') + '_' + Date.now().toString(36) + '_' + Math.random().toString(36).slice(2, 7);
  }

  function sanitizeForFirestore(value) {
    if (value === undefined) {
      return undefined;
    }
    if (value === null) {
      return null;
    }
    if (typeof value === 'number') {
      return isNaN(value) || !isFinite(value) ? 0 : value;
    }
    if (Array.isArray(value)) {
      return value
        .map(function (entry) {
          var clean = sanitizeForFirestore(entry);
          return clean === undefined ? null : clean;
        });
    }
    if (typeof value === 'object') {
      var out = {};
      Object.keys(value).forEach(function (k) {
        var cleanVal = sanitizeForFirestore(value[k]);
        if (cleanVal !== undefined) {
          out[k] = cleanVal;
        }
      });
      return out;
    }
    return value;
  }

  function buildDemoSeedIdIndex() {
    if (demoSeedIdsCache) {
      return demoSeedIdsCache;
    }
    var data = window.OPTIGEST_DATA || {};
    var map = {};
    var mapping = [
      [COLLECTIONS.CLIENTS, data.CLIENTS],
      [COLLECTIONS.PRESCRIPTIONS, data.PRESCRIPTIONS],
      [COLLECTIONS.PRODUCTS, data.PRODUCTS],
      [COLLECTIONS.ORDERS, data.ORDERS],
      [COLLECTIONS.PAYMENTS, data.PAYMENTS],
      [COLLECTIONS.DELIVERIES, data.DELIVERIES],
      [COLLECTIONS.REMINDERS, data.REMINDERS],
      [COLLECTIONS.CLIENT_LEDGER, data.CLIENT_LEDGER],
      [COLLECTIONS.SUPPLIER_PAYMENTS, data.SUPPLIER_PAYMENTS]
    ];
    mapping.forEach(function (pair) {
      var set = {};
      (pair[1] || []).forEach(function (item) {
        if (item && item.id) {
          set[item.id] = true;
        }
      });
      map[pair[0]] = set;
    });
    // Paiements démo additionnels définis dans pages/payments.js
    if (map[COLLECTIONS.PAYMENTS]) {
      map[COLLECTIONS.PAYMENTS].pay_006 = true;
      map[COLLECTIONS.PAYMENTS].pay_007 = true;
    }
    demoSeedIdsCache = map;
    return map;
  }

  function isDemoSeedId(collectionName, id) {
    if (!id) {
      return false;
    }
    var idx = buildDemoSeedIdIndex();
    return Boolean(idx[collectionName] && idx[collectionName][id]);
  }

  function emitSyncStatus() {
    try {
      window.dispatchEvent(
        new CustomEvent('optigest:sync-status', {
          detail: Object.assign({}, syncState)
        })
      );
    } catch (e) {
      // Ignore if CustomEvent unavailable
    }
  }

  function emitDataSyncEvent(detail) {
    try {
      window.dispatchEvent(
        new CustomEvent('optigest:data-sync', {
          detail: detail || {}
        })
      );
    } catch (e) {
      // Ignore
    }
  }

  function isSyncedCollection(collectionName) {
    return SYNCED_COLLECTIONS.indexOf(collectionName) !== -1;
  }

  function resolveWriteContext(record) {
    var fallbackStore =
      activeContext.storeId && activeContext.storeId !== 'ALL'
        ? activeContext.storeId
        : DEV_PROFILE.store_id;
    return {
      tenant_id: (record && record.tenant_id) || activeContext.tenantId || DEV_PROFILE.tenant_id,
      store_id: (record && record.store_id && record.store_id !== 'ALL') ? record.store_id : fallbackStore
    };
  }

  // ==========================================================================
  // INITIALISATION FIREBASE (FIRESTORE ACTIF POUR SYNCHRO TEMPS RÉEL PC/MOBILE)
  // ==========================================================================

  function ensureInitialized() {
    if (!hasFirebaseConfig || rawConfig.DEMO_MODE === true) {
      return false;
    }
    if (appInstance && dbInstance) {
      return true;
    }
    if (!window.firebase || typeof window.firebase.initializeApp !== 'function') {
      return false;
    }
    try {
      appInstance =
        window.firebase.apps && window.firebase.apps.length > 0
          ? window.firebase.app()
          : window.firebase.initializeApp(activeConfig);
      if (typeof window.firebase.auth === 'function') {
        authInstance = window.firebase.auth();
      }
      if (typeof window.firebase.firestore === 'function') {
        dbInstance = window.firebase.firestore();
        if (!persistenceAttempted && typeof dbInstance.enablePersistence === 'function') {
          persistenceAttempted = true;
          dbInstance.enablePersistence({ synchronizeTabs: true }).catch(function () {
            // Mode navigation privée ou multi-onglet non supporté : repli mémoire silencieux
          });
        }
      }
      return Boolean(dbInstance);
    } catch (err) {
      return false;
    }
  }

  function isBypassAuth() {
    return DEV_MODE_BYPASS_AUTH === true;
  }

  function isDemoMode() {
    return DEMO_MODE;
  }

  function getAuth() {
    if (DEV_MODE_BYPASS_AUTH) {
      return null;
    }
    return ensureInitialized() ? authInstance : null;
  }

  function getCloudAuth() {
    return ensureInitialized() ? authInstance : null;
  }

  function getCloudUser() {
    var auth = getCloudAuth();
    return auth ? auth.currentUser : null;
  }

  function onCloudAuthStateChanged(callback) {
    var auth = getCloudAuth();
    if (!auth) {
      return function () {};
    }
    return auth.onAuthStateChanged(callback);
  }

  function signInCloudSync(email, password) {
    var auth = getCloudAuth();
    if (!auth) {
      return Promise.reject(new Error('Firebase Auth non initialisé.'));
    }
    return auth.signInWithEmailAndPassword(email, password);
  }

  function signOutCloudSync() {
    var auth = getCloudAuth();
    if (!auth) {
      return Promise.resolve();
    }
    return auth.signOut();
  }

  function getDb() {
    return ensureInitialized() ? dbInstance : null;
  }

  function getSyncStatus() {
    return Object.assign({}, syncState);
  }

  // ==========================================================================
  // ÉCRITURE DIRECTE DANS CLOUD FIRESTORE (WRITE-THROUGH)
  // ==========================================================================

  function pushDocToFirestore(collectionName, docRecord) {
    if (!isSyncedCollection(collectionName) || !docRecord || !docRecord.id) {
      return Promise.resolve(false);
    }
    var ctx = resolveWriteContext(docRecord);
    var cleanedRecord =
      window.OPTIGEST_ARCHIVE && typeof window.OPTIGEST_ARCHIVE.stripBinaryAndMedia === 'function'
        ? window.OPTIGEST_ARCHIVE.stripBinaryAndMedia(docRecord)
        : docRecord;

    var payload = sanitizeForFirestore(
      Object.assign({}, cleanedRecord, {
        id: String(docRecord.id),
        tenant_id: ctx.tenant_id,
        store_id: ctx.store_id,
        updated_at: docRecord.updated_at || new Date().toISOString(),
        _deleted: false
      })
    );

    // Archivage automatique 100 % TEXTE (JSON uniquement) :
    // archives/{storeId}/{YYYY}/{MM}/{DD}/{module}_{recordId}
    if (window.OPTIGEST_ARCHIVE && typeof window.OPTIGEST_ARCHIVE.archiveRecord === 'function') {
      window.OPTIGEST_ARCHIVE.archiveRecord(collectionName, payload, {
        storeId: ctx.store_id,
        tenantId: ctx.tenant_id
      });
    }

    var db = getDb();
    if (!db) {
      return Promise.resolve(false);
    }

    return db
      .collection(collectionName)
      .doc(String(docRecord.id))
      .set(payload, { merge: true })
      .then(function () {
        if (syncState.status !== 'connected') {
          syncState.status = 'connected';
          syncState.errorCode = '';
          syncState.errorMessage = '';
        }
        syncState.lastSyncAt = new Date().toISOString();
        emitSyncStatus();
        return true;
      })
      .catch(function (err) {
        if (err && err.code === 'permission-denied') {
          syncState.status = 'permission-denied';
          syncState.errorCode = 'permission-denied';
          syncState.errorMessage = 'Règles Firestore : connexion requise pour synchroniser.';
          emitSyncStatus();
        }
        return false;
      });
  }

  function deleteDocFromFirestore(collectionName, id, existingItem) {
    if (!isSyncedCollection(collectionName) || !id) {
      return Promise.resolve(false);
    }
    var db = getDb();
    if (!db) {
      return Promise.resolve(false);
    }
    var docId = String(id);
    // En mode DEV avec jeux démo locaux, marquer les fiches démo supprimées via tombstone
    // afin que tous les appareils masquent aussi cette fiche en temps réel.
    if (DEV_MODE_BYPASS_AUTH && isDemoSeedId(collectionName, docId)) {
      var ctx = resolveWriteContext(existingItem || {});
      var tombstone = sanitizeForFirestore({
        id: docId,
        tenant_id: ctx.tenant_id,
        store_id: ctx.store_id,
        _deleted: true,
        updated_at: new Date().toISOString()
      });
      return db
        .collection(collectionName)
        .doc(docId)
        .set(tombstone, { merge: true })
        .then(function () {
          syncState.lastSyncAt = new Date().toISOString();
          emitSyncStatus();
          return true;
        })
        .catch(function () {
          return false;
        });
    }

    return db
      .collection(collectionName)
      .doc(docId)
      .delete()
      .then(function () {
        syncState.lastSyncAt = new Date().toISOString();
        emitSyncStatus();
        return true;
      })
      .catch(function (err) {
        if (err && err.code === 'permission-denied') {
          syncState.status = 'permission-denied';
          syncState.errorCode = 'permission-denied';
          syncState.errorMessage = 'Règles Firestore : connexion requise pour synchroniser.';
          emitSyncStatus();
        }
        return false;
      });
  }

  // ==========================================================================
  // ÉCOUTEURS TEMPS RÉEL FIRESTORE (onSnapshot FILTRÉS PAR storeId)
  // ==========================================================================

  function handleRemoteSnapshot(collectionName, tenantId, storeId, snapshot) {
    var key = collectionName + '::' + tenantId + '::' + storeId;
    var remoteDocs = snapshot.docs.map(function (doc) {
      var d = doc.data() || {};
      return Object.assign({}, d, { id: doc.id });
    });

    var deletedSet = {};
    var activeRemoteDocs = [];
    var nextCloudIds = {};

    remoteDocs.forEach(function (doc) {
      nextCloudIds[doc.id] = true;
      if (doc._deleted === true) {
        deletedSet[doc.id] = true;
      } else {
        activeRemoteDocs.push(doc);
      }
    });

    var prevCloudIds = cloudSyncedIdsByKey[key] || {};
    var currentItems = readLocalCollection(collectionName);
    var nextItems;

    if (!DEV_MODE_BYPASS_AUTH) {
      // Mode Production strict : Firestore est l'unique source de vérité pour ce storeId
      var outsideScope = currentItems.filter(function (item) {
        var sameTenant = !tenantId || item.tenant_id === tenantId;
        var sameStore = storeId === 'ALL' || item.store_id === storeId;
        return !(sameTenant && sameStore);
      });
      nextItems = activeRemoteDocs.concat(outsideScope);
    } else {
      // Mode Développement hybride : fusion temps réel (les docs Firestore priment toujours)
      var remoteById = {};
      activeRemoteDocs.forEach(function (doc) {
        remoteById[doc.id] = doc;
      });

      var keptLocal = [];
      currentItems.forEach(function (item) {
        if (!item || !item.id) {
          return;
        }
        // Supprimé via tombstone
        if (deletedSet[item.id]) {
          return;
        }
        // Supprimé définitivement de Firestore par un autre appareil
        if (prevCloudIds[item.id] && !nextCloudIds[item.id]) {
          return;
        }
        // Mis à jour depuis Firestore
        if (remoteById[item.id]) {
          keptLocal.push(remoteById[item.id]);
          delete remoteById[item.id];
        } else {
          keptLocal.push(item);
        }
      });

      // Nouveaux documents créés sur un autre appareil (PC -> Mobile ou Mobile -> PC)
      var newlyArrived = Object.keys(remoteById).map(function (id) {
        return remoteById[id];
      });
      newlyArrived.sort(function (a, b) {
        return String(b.updated_at || b.created_at || '').localeCompare(
          String(a.updated_at || a.created_at || '')
        );
      });

      nextItems = newlyArrived.concat(keptLocal);
    }

    cloudSyncedIdsByKey[key] = nextCloudIds;

    var prevJson = JSON.stringify(currentItems);
    var nextJson = JSON.stringify(nextItems);
    var hasChanged = prevJson !== nextJson;

    if (hasChanged) {
      writeLocalMirrorOnly(collectionName, nextItems);
    }

    syncState.status = snapshot.metadata && snapshot.metadata.fromCache && navigator.onLine === false
      ? 'offline'
      : 'connected';
    syncState.lastSyncAt = new Date().toISOString();
    syncState.errorCode = '';
    syncState.errorMessage = '';
    emitSyncStatus();

    if (hasChanged || !DEV_MODE_BYPASS_AUTH) {
      var detail = {
        collection: collectionName,
        tenantId: tenantId,
        storeId: storeId,
        count: activeRemoteDocs.length,
        fromCache: Boolean(snapshot.metadata && snapshot.metadata.fromCache),
        hasPendingWrites: Boolean(snapshot.metadata && snapshot.metadata.hasPendingWrites),
        changed: hasChanged
      };
      emitDataSyncEvent(detail);
      if (typeof activeDataChangeCallback === 'function') {
        activeDataChangeCallback(detail);
      }
    }
  }

  function handleSnapshotError(collectionName, err) {
    var code = (err && err.code) || 'unknown';
    if (code === 'permission-denied') {
      syncState.status = 'permission-denied';
      syncState.errorCode = code;
      syncState.errorMessage = 'Règles Firestore : accès non autorisé sans connexion.';
    } else if (typeof navigator !== 'undefined' && navigator.onLine === false) {
      syncState.status = 'offline';
      syncState.errorCode = 'offline';
      syncState.errorMessage = 'Hors ligne — cache local actif.';
    } else {
      syncState.status = 'error';
      syncState.errorCode = code;
      syncState.errorMessage = (err && err.message) || 'Erreur de synchronisation Firestore.';
    }
    emitSyncStatus();
  }

  function unsubscribeAllCollections() {
    Object.keys(activeUnsubscribers).forEach(function (col) {
      try {
        if (typeof activeUnsubscribers[col] === 'function') {
          activeUnsubscribers[col]();
        }
      } catch (e) {
        // Ignore
      }
    });
    activeUnsubscribers = {};
    syncState.activeListeners = 0;
  }

  function subscribeCollection(collectionName, tenantId, storeId, callback) {
    var db = getDb();
    var effectiveTenant = tenantId || activeContext.tenantId || DEV_PROFILE.tenant_id;
    var effectiveStore = storeId || activeContext.storeId || DEV_PROFILE.store_id;

    if (!db) {
      return function () {};
    }

    var ref = db.collection(collectionName).where('tenant_id', '==', effectiveTenant);
    if (effectiveStore && effectiveStore !== 'ALL') {
      ref = ref.where('store_id', '==', effectiveStore);
    }

    return ref.onSnapshot(
      function (snapshot) {
        handleRemoteSnapshot(collectionName, effectiveTenant, effectiveStore, snapshot);
        if (typeof callback === 'function') {
          callback(
            readLocalCollection(collectionName).filter(function (item) {
              var matchTenant = !effectiveTenant || item.tenant_id === effectiveTenant;
              var matchStore = !effectiveStore || effectiveStore === 'ALL' || item.store_id === effectiveStore;
              return matchTenant && matchStore;
            }),
            snapshot
          );
        }
      },
      function (err) {
        handleSnapshotError(collectionName, err);
      }
    );
  }

  function subscribeStoreCollections(tenantId, storeId, onChange) {
    unsubscribeAllCollections();

    var effectiveTenant = tenantId || DEV_PROFILE.tenant_id;
    var effectiveStore = storeId || DEV_PROFILE.store_id;
    activeContext = {
      tenantId: effectiveTenant,
      storeId: effectiveStore
    };
    activeDataChangeCallback = typeof onChange === 'function' ? onChange : null;

    var db = getDb();
    syncState.storeId = effectiveStore;

    if (!db) {
      syncState.status = typeof navigator !== 'undefined' && navigator.onLine === false ? 'offline' : 'idle';
      syncState.activeListeners = 0;
      emitSyncStatus();
      return unsubscribeAllCollections;
    }

    syncState.status = 'connecting';
    syncState.errorCode = '';
    syncState.errorMessage = '';
    emitSyncStatus();

    SYNCED_COLLECTIONS.forEach(function (col) {
      var ref = db.collection(col).where('tenant_id', '==', effectiveTenant);
      if (effectiveStore && effectiveStore !== 'ALL') {
        ref = ref.where('store_id', '==', effectiveStore);
      }
      activeUnsubscribers[col] = ref.onSnapshot(
        function (snapshot) {
          handleRemoteSnapshot(col, effectiveTenant, effectiveStore, snapshot);
        },
        function (err) {
          handleSnapshotError(col, err);
        }
      );
    });

    syncState.activeListeners = SYNCED_COLLECTIONS.length;
    emitSyncStatus();
    return unsubscribeAllCollections;
  }

  // Synchronisation instantanée entre onglets du même navigateur (même hors ligne)
  if (typeof window !== 'undefined' && typeof window.addEventListener === 'function') {
    window.addEventListener('storage', function (event) {
      if (!event || !event.key || event.key.indexOf(LS_PREFIX) !== 0) {
        return;
      }
      var col = event.key.slice(LS_PREFIX.length);
      if (!isSyncedCollection(col)) {
        return;
      }
      var detail = {
        collection: col,
        tenantId: activeContext.tenantId,
        storeId: activeContext.storeId,
        source: 'storage-tab',
        changed: true
      };
      emitDataSyncEvent(detail);
      if (typeof activeDataChangeCallback === 'function') {
        activeDataChangeCallback(detail);
      }
    });
  }

  // ==========================================================================
  // COUCHE CRUD UNIFIÉE (MIROIR LOCAL + ÉCRITURE IMMÉDIATE CLOUD FIRESTORE)
  // ==========================================================================

  function writeLocalCollection(collectionName, items, options) {
    var opts = options || {};
    var nextList = Array.isArray(items) ? items : [];

    // Seed initial purement local : ne jamais écraser Firestore avec des données démo
    if (opts.localOnly === true) {
      writeLocalMirrorOnly(collectionName, nextList);
      return;
    }

    var prevList = readLocalCollection(collectionName);
    var prevById = {};
    prevList.forEach(function (item) {
      if (item && item.id) {
        prevById[item.id] = item;
      }
    });

    var nextById = {};
    var nowIso = new Date().toISOString();
    var normalizedNext = nextList.map(function (item) {
      if (!item || typeof item !== 'object') {
        return item;
      }
      var ctx = resolveWriteContext(item);
      var id = item.id || generateLocalId(collectionName.slice(0, 3));
      var enriched = Object.assign(
        {
          id: id,
          tenant_id: ctx.tenant_id,
          store_id: ctx.store_id,
          created_at: item.created_at || nowIso,
          updated_at: item.updated_at || nowIso
        },
        item,
        { id: id }
      );
      nextById[id] = enriched;
      return enriched;
    });

    writeLocalMirrorOnly(collectionName, normalizedNext);
    if (typeof window.OPTIGEST_REFRESH_SIDEBAR_BADGES === 'function') {
      window.OPTIGEST_REFRESH_SIDEBAR_BADGES();
    }

    // Synchroniser le différentiel exact avec Cloud Firestore
    if (isSyncedCollection(collectionName) && getDb()) {
      Object.keys(nextById).forEach(function (id) {
        var prevItem = prevById[id];
        var nextItem = nextById[id];
        if (!prevItem || JSON.stringify(prevItem) !== JSON.stringify(nextItem)) {
          pushDocToFirestore(collectionName, nextItem);
        }
      });

      Object.keys(prevById).forEach(function (id) {
        if (!nextById[id]) {
          deleteDocFromFirestore(collectionName, id, prevById[id]);
        }
      });
    }
  }

  function createLocalRecord(collectionName, record) {
    var items = readLocalCollection(collectionName);
    var nowIso = new Date().toISOString();
    var ctx = resolveWriteContext(record || {});
    var newItem = Object.assign(
      {
        id: (record && record.id) || generateLocalId(collectionName.slice(0, 3)),
        tenant_id: ctx.tenant_id,
        store_id: ctx.store_id,
        created_at: nowIso,
        updated_at: nowIso
      },
      record || {}
    );
    items.unshift(newItem);
    writeLocalMirrorOnly(collectionName, items);
    if (typeof window.OPTIGEST_REFRESH_SIDEBAR_BADGES === 'function') {
      window.OPTIGEST_REFRESH_SIDEBAR_BADGES();
    }
    pushDocToFirestore(collectionName, newItem);
    return Promise.resolve(newItem);
  }

  function updateLocalRecord(collectionName, id, patch) {
    var items = readLocalCollection(collectionName);
    var updated = null;
    var nowIso = new Date().toISOString();
    var next = items.map(function (item) {
      if (item.id === id) {
        var ctx = resolveWriteContext(Object.assign({}, item, patch || {}));
        updated = Object.assign({}, item, patch, {
          tenant_id: ctx.tenant_id,
          store_id: ctx.store_id,
          updated_at: nowIso
        });
        return updated;
      }
      return item;
    });
    if (!updated && id) {
      var fallbackCtx = resolveWriteContext(patch || {});
      updated = Object.assign(
        {
          id: id,
          tenant_id: fallbackCtx.tenant_id,
          store_id: fallbackCtx.store_id,
          created_at: nowIso,
          updated_at: nowIso
        },
        patch || {}
      );
      next.unshift(updated);
    }
    writeLocalMirrorOnly(collectionName, next);
    if (typeof window.OPTIGEST_REFRESH_SIDEBAR_BADGES === 'function') {
      window.OPTIGEST_REFRESH_SIDEBAR_BADGES();
    }
    if (updated) {
      pushDocToFirestore(collectionName, updated);
    }
    return Promise.resolve(updated);
  }

  function deleteLocalRecord(collectionName, id) {
    var existing = readLocalCollection(collectionName);
    var targetItem = existing.find(function (item) {
      return item && item.id === id;
    });
    var items = existing.filter(function (item) {
      return item && item.id !== id;
    });
    writeLocalMirrorOnly(collectionName, items);
    if (typeof window.OPTIGEST_REFRESH_SIDEBAR_BADGES === 'function') {
      window.OPTIGEST_REFRESH_SIDEBAR_BADGES();
    }
    deleteDocFromFirestore(collectionName, id, targetItem);
    return Promise.resolve(true);
  }

  // ==========================================================================
  // AUTHENTIFICATION & CONTEXTE MULTI-MAGASIN
  // ==========================================================================

  function onAuthStateChanged(callback) {
    if (DEV_MODE_BYPASS_AUTH) {
      callback({
        uid: DEV_PROFILE.uid,
        email: DEV_PROFILE.email,
        displayName: DEV_PROFILE.full_name
      });
      return function () {};
    }
    var auth = getAuth();
    if (!auth) {
      callback(null);
      return function () {};
    }
    return auth.onAuthStateChanged(callback);
  }

  function signInWithEmail(email, password) {
    if (DEV_MODE_BYPASS_AUTH) {
      return Promise.resolve({ user: DEV_PROFILE });
    }
    var auth = getAuth();
    if (!auth) {
      return Promise.reject(new Error('Firebase Auth non initialisé.'));
    }
    return auth.signInWithEmailAndPassword(email, password);
  }

  function signOut() {
    if (DEV_MODE_BYPASS_AUTH) {
      return Promise.resolve();
    }
    unsubscribeAllCollections();
    var auth = getAuth();
    if (!auth) {
      return Promise.resolve();
    }
    return auth.signOut();
  }

  async function loadUserContext(uid) {
    if (DEV_MODE_BYPASS_AUTH) {
      var demoStores = (window.OPTIGEST_DATA && window.OPTIGEST_DATA.STORES) || [];
      return {
        uid: DEV_PROFILE.uid,
        tenantId: DEV_PROFILE.tenant_id,
        role: DEV_PROFILE.role,
        status: DEV_PROFILE.status,
        isAdmin: true,
        fullName: DEV_PROFILE.full_name,
        allowedStoreIds: demoStores.map(function (s) {
          return s.id;
        }),
        stores: demoStores
      };
    }

    var db = getDb();
    if (!db || !uid) {
      return null;
    }

    // 1. Priorité au Custom Claim Firebase Auth (request.auth.token.storeId)
    var auth = getCloudAuth();
    var claimStoreId = '';
    var claimTenantId = '';
    var claimRole = '';
    if (auth && auth.currentUser && typeof auth.currentUser.getIdTokenResult === 'function') {
      try {
        var tokenRes = await auth.currentUser.getIdTokenResult();
        if (tokenRes && tokenRes.claims) {
          claimStoreId = String(tokenRes.claims.storeId || tokenRes.claims.store_id || '').trim();
          claimTenantId = String(tokenRes.claims.tenantId || tokenRes.claims.tenant_id || '').trim();
          claimRole = String(tokenRes.claims.role || '').trim();
        }
      } catch (e) {
        // Repli sur profiles/{uid}
      }
    }

    var profileSnap = await db.collection(COLLECTIONS.PROFILES).doc(uid).get().catch(function () {
      return { exists: false };
    });

    if (!profileSnap.exists && claimStoreId) {
      return {
        uid: uid,
        tenantId: claimTenantId || DEV_PROFILE.tenant_id,
        role: claimRole || 'optician',
        status: 'active',
        isAdmin: claimRole === 'super_admin' || claimRole === 'owner' || claimRole === 'admin',
        fullName: (auth && auth.currentUser && (auth.currentUser.displayName || auth.currentUser.email)) || '',
        allowedStoreIds: [claimStoreId],
        stores: [
          {
            id: claimStoreId,
            code: claimStoreId,
            name: 'Magasin ' + claimStoreId,
            shortName: claimStoreId,
            scopeLabel: 'store_id = ' + claimStoreId + ' (JWT Claim)'
          }
        ]
      };
    }

    if (!profileSnap.exists) {
      throw new Error('Profil introuvable dans Firestore (profiles/' + uid + ') et aucun claim storeId trouvé.');
    }
    var profile = profileSnap.data();
    var tenantId = profile.tenant_id || claimTenantId || DEV_PROFILE.tenant_id;
    var role = profile.role || claimRole || 'seller';
    var status = profile.status || 'active';
    var isAdmin = role === 'super_admin' || role === 'owner' || role === 'admin';

    var userStoresSnap = await db
      .collection(COLLECTIONS.USER_STORES)
      .where('user_id', '==', uid)
      .where('tenant_id', '==', tenantId)
      .get();

    var allowedStoreIds = userStoresSnap.docs.map(function (doc) {
      return doc.data().store_id;
    });

    var storesSnap = await db
      .collection(COLLECTIONS.STORES)
      .where('tenant_id', '==', tenantId)
      .get();

    var stores = storesSnap.docs
      .map(function (doc) {
        var d = doc.data();
        return {
          id: doc.id,
          code: d.code || doc.id,
          name: d.name || doc.id,
          shortName: d.code || d.name || doc.id,
          scopeLabel: 'store_id = ' + (d.code || doc.id) + ' (Firestore)'
        };
      })
      .filter(function (store) {
        return isAdmin || allowedStoreIds.indexOf(store.id) !== -1;
      });

    if (isAdmin && stores.length > 1) {
      stores.push({
        id: 'ALL',
        code: 'ALL',
        name: 'Vue Globale Admin',
        shortName: 'Vue Globale',
        scopeLabel: 'Vue consolidée Admin (' + tenantId + ')'
      });
    }

    return {
      uid: uid,
      tenantId: tenantId,
      role: role,
      status: status,
      isAdmin: isAdmin,
      fullName: profile.full_name || '',
      allowedStoreIds: allowedStoreIds,
      stores: stores
    };
  }

  // Lecture synchronisée depuis le miroir alimenté en temps réel par onSnapshot
  function queryStoreCollectionSync(collectionName, tenantId, storeId) {
    var localItems = readLocalCollection(collectionName);
    return localItems.filter(function (item) {
      if (!item || item._deleted === true) {
        return false;
      }
      var matchTenant = !tenantId || item.tenant_id === tenantId;
      var matchStore = !storeId || storeId === 'ALL' || item.store_id === storeId;
      return matchTenant && matchStore;
    });
  }

  async function queryStoreCollection(collectionName, tenantId, storeId) {
    return queryStoreCollectionSync(collectionName, tenantId, storeId);
  }

  function formatDateYmd(dateObj) {
    var y = dateObj.getFullYear();
    var m = String(dateObj.getMonth() + 1).padStart(2, '0');
    var d = String(dateObj.getDate()).padStart(2, '0');
    return y + '-' + m + '-' + d;
  }

  function formatDateShort(ymd) {
    if (!ymd || ymd.length < 10) {
      return ymd || '';
    }
    return ymd.slice(8, 10) + '/' + ymd.slice(5, 7);
  }

  function formatDateFr(ymd) {
    if (!ymd || ymd.length < 10) {
      return ymd || '';
    }
    return ymd.slice(8, 10) + '/' + ymd.slice(5, 7) + '/' + ymd.slice(0, 4);
  }

  function computeDashboardDataFromCache(tenantId, storeId, periodDays, storesList) {
    var formatMad = window.OPTIGEST_DATA.formatMad;
    var todayYmd = formatDateYmd(new Date());
    var daysCount = periodDays === 14 ? 14 : 7;

    var orders = queryStoreCollectionSync(COLLECTIONS.ORDERS, tenantId, storeId);
    var payments = queryStoreCollectionSync(COLLECTIONS.PAYMENTS, tenantId, storeId);
    var deliveries = queryStoreCollectionSync(COLLECTIONS.DELIVERIES, tenantId, storeId);
    var products = queryStoreCollectionSync(COLLECTIONS.PRODUCTS, tenantId, storeId);

    var storeMap = {};
    (storesList || []).forEach(function (s) {
      storeMap[s.id] = s.shortName || s.name;
    });

    var activeOrders = orders.filter(function (o) {
      return o.status !== 'Annulée';
    });

    var todayOrders = activeOrders.filter(function (o) {
      var oDate = o.order_date || o.visit_date || '';
      return oDate === todayYmd;
    });

    var todaySalesMad = todayOrders.reduce(function (sum, o) {
      return sum + Number(o.total_mad != null ? o.total_mad : o.totalMad || 0);
    }, 0);

    var todayPaymentsMad = payments
      .filter(function (p) {
        return p.status === 'Encaissé' && String(p.paid_at || '').slice(0, 10) === todayYmd;
      })
      .reduce(function (sum, p) {
        return sum + Number(p.amount_mad || 0);
      }, 0);

    var readyCount = activeOrders.filter(function (o) {
      return o.status === 'Prête' || o.status === 'Prête en magasin';
    }).length;

    var todayDeliveries = deliveries.filter(function (d) {
      return d.scheduled_date === todayYmd;
    });
    var todayDeliveredCount = todayDeliveries.filter(function (d) {
      return d.status === 'Livrée';
    }).length;

    var dueOrders = activeOrders.filter(function (o) {
      var total = Number(o.total_mad != null ? o.total_mad : o.totalMad || 0);
      var paid = Number(o.paid_mad != null ? o.paid_mad : o.paidMad || 0);
      var due = o.due_mad != null ? Number(o.due_mad) : o.dueMad != null ? Number(o.dueMad) : Math.max(total - paid, 0);
      return due > 0;
    });
    var dueTotalMad = dueOrders.reduce(function (sum, o) {
      var total = Number(o.total_mad != null ? o.total_mad : o.totalMad || 0);
      var paid = Number(o.paid_mad != null ? o.paid_mad : o.paidMad || 0);
      var due = o.due_mad != null ? Number(o.due_mad) : o.dueMad != null ? Number(o.dueMad) : Math.max(total - paid, 0);
      return sum + due;
    }, 0);
    var blockedCount = dueOrders.filter(function (o) {
      return Boolean(o.is_blocked);
    }).length;

    var lowStockCount = products.filter(function (pr) {
      return pr.is_active !== false && Number(pr.stock_qty || 0) <= Number(pr.min_stock_threshold || 3);
    }).length;

    var paidRatio = todaySalesMad > 0 ? Math.round((todayPaymentsMad / todaySalesMad) * 100) : 0;

    var kpis = [
      {
        id: 'kpi-ventes',
        label: 'Ventes du jour',
        value: formatMad(todaySalesMad),
        detail: todayOrders.length + ' dossier(s) enregistré(s)',
        statusText: 'Sync temps réel',
        statusTone: 'success',
        cardTone: 'primary',
        icon: 'sales'
      },
      {
        id: 'kpi-encaissements',
        label: 'Encaissements',
        value: formatMad(todayPaymentsMad),
        detail: 'Espèces, TPE & virements',
        statusText: paidRatio + ' % encaissé',
        statusTone: 'success',
        cardTone: 'success',
        icon: 'cash'
      },
      {
        id: 'kpi-pretes',
        label: 'Commandes prêtes',
        value: String(readyCount),
        detail: 'Contrôle atelier validé',
        statusText: 'En attente de retrait',
        statusTone: 'primary',
        cardTone: 'primary',
        icon: 'ready'
      },
      {
        id: 'kpi-livraisons',
        label: 'Livraisons du jour',
        value: String(todayDeliveries.length),
        detail: 'Remises magasin planifiées',
        statusText: todayDeliveredCount + ' déjà livrée(s)',
        statusTone: 'success',
        cardTone: 'accent',
        icon: 'delivery'
      },
      {
        id: 'kpi-echeances',
        label: 'Échéances dues',
        value: String(dueOrders.length),
        detail: formatMad(dueTotalMad) + ' à recouvrer',
        statusText: blockedCount > 0 ? blockedCount + ' solde(s) bloqué(s)' : 'À suivre',
        statusTone: blockedCount > 0 ? 'danger' : 'warning',
        cardTone: blockedCount > 0 ? 'danger' : 'warning',
        icon: 'due'
      },
      {
        id: 'kpi-stock',
        label: 'Alertes stock bas',
        value: String(lowStockCount),
        detail: 'Montures & verres stock',
        statusText: lowStockCount > 0 ? 'Seuil atteint' : 'Stock OK',
        statusTone: lowStockCount > 0 ? 'warning' : 'success',
        cardTone: lowStockCount > 0 ? 'warning' : 'success',
        icon: 'stock'
      }
    ];

    var chartLabels = [];
    var chartValues = [];
    for (var i = daysCount - 1; i >= 0; i--) {
      var d = new Date();
      d.setDate(d.getDate() - i);
      var ymd = formatDateYmd(d);
      chartLabels.push(formatDateShort(ymd));
      var daySum = activeOrders
        .filter(function (o) {
          return (o.order_date || o.visit_date || '') === ymd;
        })
        .reduce(function (sum, o) {
          return sum + Number(o.total_mad != null ? o.total_mad : o.totalMad || 0);
        }, 0);
      chartValues.push(daySum);
    }

    var recentOrders = activeOrders
      .slice()
      .sort(function (a, b) {
        return String(b.order_date || b.visit_date || b.updated_at || '').localeCompare(
          String(a.order_date || a.visit_date || a.updated_at || '')
        );
      })
      .slice(0, 20)
      .map(function (o) {
        var totalMad = Number(o.total_mad != null ? o.total_mad : o.totalMad || 0);
        var paidMad = Number(o.paid_mad != null ? o.paid_mad : o.paidMad || 0);
        var dueMad = o.due_mad != null ? Number(o.due_mad) : o.dueMad != null ? Number(o.dueMad) : Math.max(totalMad - paidMad, 0);
        var dueState = dueMad <= 0 ? 'zero' : o.is_blocked ? 'blocked' : 'pending';
        return {
          ref: o.order_ref || o.ref || o.id,
          client: o.client_name || o.client || 'Client',
          equipment: o.equipment_summary || o.equipment || '',
          storeId: o.store_id || o.storeId,
          storeName: storeMap[o.store_id] || o.storeName || o.store_id,
          totalMad: totalMad,
          dueMad: dueMad,
          dueState: dueState,
          date: o.order_date ? formatDateFr(o.order_date) : o.date || '',
          status: o.status || 'Avance payée'
        };
      });

    return {
      kpis: kpis,
      chartLabels: chartLabels,
      chartValues: chartValues,
      orders: recentOrders
    };
  }

  var CLEARED_STORES_KEY = 'optigest_cleared_stores_v1';
  var CLEARED_COLLECTIONS_KEY = 'optigest_cleared_collections_v1';

  function readClearedStoresMap() {
    try {
      var raw = window.localStorage.getItem(CLEARED_STORES_KEY);
      var parsed = raw ? JSON.parse(raw) : {};
      return parsed && typeof parsed === 'object' ? parsed : {};
    } catch (e) {
      return {};
    }
  }

  function readClearedCollectionsMap() {
    try {
      var raw = window.localStorage.getItem(CLEARED_COLLECTIONS_KEY);
      var parsed = raw ? JSON.parse(raw) : {};
      return parsed && typeof parsed === 'object' ? parsed : {};
    } catch (e) {
      return {};
    }
  }

  function getCollectionClearedAt(storeId, collectionName) {
    if (!collectionName) return '';
    var map = readClearedCollectionsMap();
    var allTs = map['ALL::' + collectionName] || '';
    var storeTs = storeId ? map[storeId + '::' + collectionName] || '' : '';
    return storeTs > allTs ? storeTs : allTs;
  }

  function isCollectionCleared(storeId, collectionName) {
    return Boolean(getCollectionClearedAt(storeId, collectionName));
  }

  function markCollectionCleared(storeId, collectionName) {
    if (!collectionName) return;
    var map = readClearedCollectionsMap();
    var nowIso = new Date().toISOString();
    if (!storeId || storeId === 'ALL') {
      map['ALL::' + collectionName] = nowIso;
      map['MAG-A::' + collectionName] = nowIso;
      map['MAG-B::' + collectionName] = nowIso;
    } else {
      map[storeId + '::' + collectionName] = nowIso;
    }
    try {
      window.localStorage.setItem(CLEARED_COLLECTIONS_KEY, JSON.stringify(map));
    } catch (e) {}
  }

  function isStoreCleared(storeId) {
    var map = readClearedStoresMap();
    if (map.ALL === true) {
      return true;
    }
    if (!storeId || storeId === 'ALL') {
      return Boolean(map['MAG-A'] && map['MAG-B']);
    }
    return map[storeId] === true;
  }

  function markStoreCleared(storeId, cleared) {
    var map = readClearedStoresMap();
    var flag = cleared !== false;
    if (!storeId || storeId === 'ALL') {
      map.ALL = flag;
      map['MAG-A'] = flag;
      map['MAG-B'] = flag;
    } else {
      map[storeId] = flag;
      if (!flag) {
        delete map.ALL;
      }
    }
    try {
      window.localStorage.setItem(CLEARED_STORES_KEY, JSON.stringify(map));
    } catch (e) {}
  }

  function filterAllowedSeedItems(collectionName, seedItems) {
    var storeMap = readClearedStoresMap();
    if (storeMap.ALL === true) {
      return [];
    }
    return (seedItems || []).filter(function (item) {
      if (!item) return false;
      var sid = item.store_id || item.storeId || 'MAG-A';
      if (storeMap[sid] === true) {
        return false;
      }
      if (collectionName && isCollectionCleared(sid, collectionName)) {
        return false;
      }
      return true;
    });
  }

  function buildDemoSeedsMap() {
    var data = window.OPTIGEST_DATA || {};
    var demoMap = {};
    demoMap[COLLECTIONS.CLIENTS] = data.CLIENTS || [];
    demoMap[COLLECTIONS.PRESCRIPTIONS] = data.PRESCRIPTIONS || [];
    demoMap[COLLECTIONS.PRODUCTS] = data.PRODUCTS || [];
    demoMap[COLLECTIONS.ORDERS] = (data.ORDERS || []).map(function (o, idx) {
      if (!o || typeof o !== 'object') return o;
      return Object.assign({}, o, {
        id: o.id || 'ord_' + String(idx + 1).padStart(3, '0'),
        store_id: o.store_id || o.storeId || 'MAG-A'
      });
    });
    demoMap[COLLECTIONS.PAYMENTS] = (data.PAYMENTS || []).concat([
      { id: 'pay_006', tenant_id: 'demo-tenant', store_id: 'MAG-A' },
      { id: 'pay_007', tenant_id: 'demo-tenant', store_id: 'MAG-B' }
    ]);
    demoMap[COLLECTIONS.DELIVERIES] = data.DELIVERIES || [];
    demoMap[COLLECTIONS.REMINDERS] = data.REMINDERS || [];
    demoMap[COLLECTIONS.CLIENT_LEDGER] = data.CLIENT_LEDGER || [];
    demoMap[COLLECTIONS.SUPPLIER_PAYMENTS] = data.SUPPLIER_PAYMENTS || [];
    return demoMap;
  }

  function clearStoreCollections(storeId, collectionNames) {
    var targetStore = storeId || activeContext.storeId || 'MAG-A';
    var isAll = targetStore === 'ALL';
    var cols = Array.isArray(collectionNames) && collectionNames.length > 0
      ? collectionNames
      : SYNCED_COLLECTIONS;
    var demoMap = buildDemoSeedsMap();
    var deletePromises = [];
    var removedCount = 0;

    cols.forEach(function (col) {
      markCollectionCleared(targetStore, col);
      var current = readLocalCollection(col);
      var toDeleteMap = {};
      var remaining = [];

      current.forEach(function (item) {
        if (!item) return;
        var sid = item.store_id || item.storeId || 'MAG-A';
        if (isAll || sid === targetStore) {
          if (item.id) {
            toDeleteMap[item.id] = item;
          }
          removedCount += 1;
        } else {
          remaining.push(item);
        }
      });

      (demoMap[col] || []).forEach(function (seedItem) {
        if (!seedItem || !seedItem.id) return;
        var sid = seedItem.store_id || seedItem.storeId || 'MAG-A';
        if ((isAll || sid === targetStore) && !toDeleteMap[seedItem.id]) {
          toDeleteMap[seedItem.id] = seedItem;
        }
      });

      writeLocalMirrorOnly(col, remaining);

      Object.keys(toDeleteMap).forEach(function (id) {
        deletePromises.push(deleteDocFromFirestore(col, id, toDeleteMap[id]));
      });
    });

    if (typeof window.OPTIGEST_REFRESH_SIDEBAR_BADGES === 'function') {
      window.OPTIGEST_REFRESH_SIDEBAR_BADGES();
    }

    emitDataSyncEvent({
      collection: cols.length === 1 ? cols[0] : 'MULTI',
      storeId: targetStore,
      source: 'clear-sheet',
      changed: true
    });

    return Promise.all(deletePromises).then(function () {
      if (typeof window.OPTIGEST_REFRESH_SIDEBAR_BADGES === 'function') {
        window.OPTIGEST_REFRESH_SIDEBAR_BADGES();
      }
      return { ok: true, storeId: targetStore, collections: cols, removedCount: removedCount };
    });
  }

  function clearAllStoreData(storeId) {
    var targetStore = storeId || activeContext.storeId || 'MAG-A';
    markStoreCleared(targetStore, true);

    if (window.OPTIGEST_ARCHIVE && typeof window.OPTIGEST_ARCHIVE.clearStoreArchives === 'function') {
      window.OPTIGEST_ARCHIVE.clearStoreArchives(targetStore);
    }

    return clearStoreCollections(targetStore, SYNCED_COLLECTIONS);
  }

  // ==========================================================================
  // GARDE-FOUS WORKFLOW & DÉCRÉMENTATION ATOMIQUE DU STOCK (TRANSACTION)
  // ==========================================================================

  var inFlightStockOps = {};

  function updatePrescriptionWorkflow(prescriptionId, moduleKey, patch, reminderEntry) {
    if (!prescriptionId) {
      return Promise.resolve(null);
    }
    var list = readLocalCollection(COLLECTIONS.PRESCRIPTIONS);
    var existing = list.find(function (p) {
      return p && p.id === prescriptionId;
    });
    if (!existing) {
      return Promise.resolve(null);
    }

    var nowIso = new Date().toISOString();
    var prevWf = existing.workflowStatus && typeof existing.workflowStatus === 'object'
      ? JSON.parse(JSON.stringify(existing.workflowStatus))
      : {};
    var nextWf = Object.assign({}, prevWf);

    if (moduleKey && patch && typeof patch === 'object') {
      nextWf[moduleKey] = Object.assign({}, prevWf[moduleKey] || {}, patch, {
        updatedAt: nowIso
      });
    }

    var nextRemindersLog = Array.isArray(existing.remindersLog)
      ? existing.remindersLog.slice()
      : [];
    if (reminderEntry && typeof reminderEntry === 'object') {
      var entryId = reminderEntry.id || 'rlog_' + Date.now().toString(36);
      var alreadyLogged = nextRemindersLog.some(function (x) {
        return x && x.id === entryId;
      });
      if (!alreadyLogged) {
        nextRemindersLog.unshift(
          Object.assign(
            {
              id: entryId,
              sentAt: nowIso
            },
            reminderEntry
          )
        );
      }
    }

    // Mise à jour ciblée : ne touche JAMAIS aux mesures optiques ni aux champs initiaux de Prescriptions
    var updatedRecord = Object.assign({}, existing, {
      workflowStatus: nextWf,
      remindersLog: nextRemindersLog,
      updated_at: nowIso
    });
    if (moduleKey === 'commande' && patch && patch.status) {
      updatedRecord.order_status = patch.status;
    }

    var nextList = list.map(function (p) {
      return p && p.id === prescriptionId ? updatedRecord : p;
    });
    writeLocalMirrorOnly(COLLECTIONS.PRESCRIPTIONS, nextList);

    if (typeof window.OPTIGEST_REFRESH_SIDEBAR_BADGES === 'function') {
      window.OPTIGEST_REFRESH_SIDEBAR_BADGES();
    }

    // Écriture Firestore ciblée par merge uniquement sur workflowStatus / remindersLog
    var db = getDb();
    if (db && !isDemoSeedId(COLLECTIONS.PRESCRIPTIONS, prescriptionId)) {
      var targetedCloudPatch = {
        workflowStatus: nextWf,
        remindersLog: nextRemindersLog,
        updated_at: nowIso
      };
      if (moduleKey === 'commande' && patch && patch.status) {
        targetedCloudPatch.order_status = patch.status;
      }
      var cleanTargeted = sanitizeForFirestore(targetedCloudPatch);
      return db
        .collection(COLLECTIONS.PRESCRIPTIONS)
        .doc(String(prescriptionId))
        .set(cleanTargeted, { merge: true })
        .then(function () {
          return updatedRecord;
        })
        .catch(function () {
          return updatedRecord;
        });
    }

    return Promise.resolve(updatedRecord);
  }

  function normalizeSkuKey(val) {
    return String(val || '')
      .trim()
      .toUpperCase()
      .replace(/\s+/g, '');
  }

  function findLinkedStockProducts(sourceRec, storeId) {
    var targetStore = storeId || sourceRec.store_id || activeContext.storeId || 'MAG-A';
    var allProducts = readLocalCollection(COLLECTIONS.PRODUCTS) || [];
    var storeProducts = allProducts.filter(function (p) {
      if (!p) return false;
      var sid = p.store_id || p.storeId || 'MAG-A';
      return targetStore === 'ALL' || sid === targetStore;
    });

    var requests = [];
    var frameOrigin = String(sourceRec.frame_origin || '');
    var isClientFrame = frameOrigin.toLowerCase().indexOf('fournie par le client') !== -1;

    if (!isClientFrame && (sourceRec.frame_model_ref || sourceRec.frame_brand)) {
      var wantedSku = normalizeSkuKey(sourceRec.frame_model_ref);
      var wantedBrand = String(sourceRec.frame_brand || '').trim().toLowerCase();
      var frameMatch = null;
      if (wantedSku) {
        frameMatch = storeProducts.find(function (p) {
          return normalizeSkuKey(p.sku) === wantedSku;
        });
      }
      if (!frameMatch && wantedBrand) {
        frameMatch = storeProducts.find(function (p) {
          var cat = String(p.category || '').toLowerCase();
          var isFrameCat = cat === 'monture' || cat === 'solaire';
          return isFrameCat && String(p.brand || '').trim().toLowerCase() === wantedBrand;
        });
      }
      requests.push({
        kind: 'Monture',
        sku: sourceRec.frame_model_ref || sourceRec.frame_brand || 'MONTURE',
        label: [sourceRec.frame_brand, sourceRec.frame_model_ref].filter(Boolean).join(' ') || 'Monture',
        qtyNeeded: 1,
        product: frameMatch || null
      });
    }

    if (sourceRec.lens_brand || sourceRec.lens_type) {
      var lensBrand = String(sourceRec.lens_brand || '').trim().toLowerCase();
      var lensRange = String(sourceRec.lens_range || '').trim().toLowerCase();
      var lensType = String(sourceRec.lens_type || '').trim().toLowerCase();
      var lensMatch = storeProducts.find(function (p) {
        if (String(p.category || '').toLowerCase() !== 'verre') return false;
        var pBrand = String(p.brand || '').trim().toLowerCase();
        var pRange = String(p.mount_or_range || '').trim().toLowerCase();
        var pType = String(p.spec_type || '').trim().toLowerCase();
        if (lensBrand && pBrand !== lensBrand) return false;
        if (lensRange && pRange && pRange === lensRange) return true;
        if (lensType && pType && pType === lensType) return true;
        return Boolean(lensBrand && pBrand === lensBrand);
      });
      requests.push({
        kind: 'Verre',
        sku: [sourceRec.lens_brand, sourceRec.lens_range || sourceRec.lens_type].filter(Boolean).join('-') || 'VERRE',
        label: [sourceRec.lens_brand, sourceRec.lens_range, sourceRec.lens_type].filter(Boolean).join(' · ') || 'Verres',
        qtyNeeded: 2,
        product: lensMatch || null
      });
    }

    return {
      allProducts: allProducts,
      requests: requests
    };
  }

  function decrementStockForPrescription(record, triggerStage, storeId) {
    var stage = triggerStage === 'livraison' ? 'livraison' : 'commande';
    var rec = record || {};
    var prsId = rec.prescription_id || (String(rec.id || '').indexOf('prs_') === 0 ? rec.id : '');
    var lockKey = prsId || rec.id || rec.ref || 'unknown';

    if (inFlightStockOps[lockKey]) {
      return Promise.resolve({
        ok: true,
        alreadyDecremented: true,
        inProgress: true,
        decremented: [],
        alerts: [],
        summary: 'Confirmation déjà en cours (protection anti-double-clic).'
      });
    }

    var allPrescriptions = readLocalCollection(COLLECTIONS.PRESCRIPTIONS) || [];
    var linkedPrs = prsId
      ? allPrescriptions.find(function (p) {
          return p && p.id === prsId;
        })
      : null;

    var wf = (linkedPrs && linkedPrs.workflowStatus) || {};
    var alreadyDone = Boolean(
      rec.stock_decremented ||
        (wf.commande && wf.commande.stockDecremented) ||
        (wf.livraison && wf.livraison.stockDecremented)
    );
    if (alreadyDone) {
      return Promise.resolve({
        ok: true,
        alreadyDecremented: true,
        decremented: [],
        alerts: [],
        summary: 'Stock déjà décrémenté pour ce dossier (aucun doublon).'
      });
    }

    inFlightStockOps[lockKey] = true;
    var sourceRec = Object.assign({}, linkedPrs || {}, rec);
    var targetStore = storeId || sourceRec.store_id || activeContext.storeId || 'MAG-A';
    var lookup = findLinkedStockProducts(sourceRec, targetStore);
    var requests = lookup.requests;
    var allProducts = lookup.allProducts.slice();

    var decremented = [];
    var alerts = [];
    var matchedItems = [];

    requests.forEach(function (req) {
      if (!req.product) {
        alerts.push({
          type: 'sku_missing',
          kind: req.kind,
          sku: req.sku,
          label: req.label,
          requested: req.qtyNeeded,
          available: 0,
          remaining: 0,
          message: req.kind + ' « ' + req.label + ' » absent de Produits et stocks (' + targetStore + ').'
        });
      } else {
        matchedItems.push(req);
      }
    });

    function applyLocalDecrement() {
      var nowIso = new Date().toISOString();
      var touchedProducts = [];

      matchedItems.forEach(function (req) {
        var idx = allProducts.findIndex(function (p) {
          return p && p.id === req.product.id;
        });
        if (idx === -1) return;
        var prod = allProducts[idx];
        var beforeQty = Math.max(0, Number(prod.stock_qty || 0));
        var threshold = Number(prod.min_stock_threshold || 3);
        var nextQty = Math.max(0, beforeQty - req.qtyNeeded);
        var updatedProd = Object.assign({}, prod, {
          stock_qty: nextQty,
          updated_at: nowIso
        });
        allProducts[idx] = updatedProd;
        touchedProducts.push(updatedProd);

        decremented.push({
          productId: prod.id,
          sku: prod.sku || req.sku,
          name: prod.name || req.label,
          before: beforeQty,
          decrementedBy: Math.min(beforeQty, req.qtyNeeded),
          requested: req.qtyNeeded,
          after: nextQty
        });

        if (beforeQty < req.qtyNeeded || nextQty === 0) {
          alerts.push({
            type: 'out_of_stock',
            kind: req.kind,
            sku: prod.sku || req.sku,
            label: prod.name || req.label,
            requested: req.qtyNeeded,
            available: beforeQty,
            remaining: nextQty,
            message: 'Rupture de stock sur ' + (prod.name || req.label) + ' (disponible : ' + beforeQty + ', demandé : ' + req.qtyNeeded + ').'
          });
        } else if (nextQty <= threshold) {
          alerts.push({
            type: 'low_stock',
            kind: req.kind,
            sku: prod.sku || req.sku,
            label: prod.name || req.label,
            requested: req.qtyNeeded,
            available: beforeQty,
            remaining: nextQty,
            message: 'Stock faible sur ' + (prod.name || req.label) + ' : ' + nextQty + ' unité(s) restante(s) (seuil : ' + threshold + ').'
          });
        }
      });

      if (touchedProducts.length > 0) {
        writeLocalMirrorOnly(COLLECTIONS.PRODUCTS, allProducts);
        if (typeof window.OPTIGEST_REFRESH_SIDEBAR_BADGES === 'function') {
          window.OPTIGEST_REFRESH_SIDEBAR_BADGES();
        }
      }
      return touchedProducts;
    }

    var db = getDb();
    var txPromise;
    if (db && matchedItems.length > 0 && typeof db.runTransaction === 'function') {
      txPromise = db
        .runTransaction(function (transaction) {
          var refs = matchedItems.map(function (req) {
            return {
              req: req,
              ref: db.collection(COLLECTIONS.PRODUCTS).doc(String(req.product.id))
            };
          });
          return Promise.all(
            refs.map(function (entry) {
              return transaction.get(entry.ref).then(function (snap) {
                return { entry: entry, snap: snap };
              });
            })
          ).then(function (snaps) {
            var nowIso = new Date().toISOString();
            snaps.forEach(function (pair) {
              var req = pair.entry.req;
              var ref = pair.entry.ref;
              var snap = pair.snap;
              var cloudData = snap && snap.exists ? snap.data() : req.product;
              var beforeQty = Math.max(0, Number((cloudData && cloudData.stock_qty) || 0));
              var nextQty = Math.max(0, beforeQty - req.qtyNeeded);
              var payload = sanitizeForFirestore(
                Object.assign({}, cloudData || req.product, {
                  id: req.product.id,
                  stock_qty: nextQty,
                  updated_at: nowIso
                })
              );
              transaction.set(ref, payload, { merge: true });
            });
          });
        })
        .then(function () {
          applyLocalDecrement();
          return { atomicTransaction: true };
        })
        .catch(function () {
          applyLocalDecrement();
          return { atomicTransaction: false };
        });
    } else {
      applyLocalDecrement();
      txPromise = Promise.resolve({ atomicTransaction: false });
    }

    return txPromise.then(function (txMeta) {
      var resultSummary = [];
      if (decremented.length > 0) {
        resultSummary.push(
          'Stock décrémenté : ' +
            decremented
              .map(function (d) {
                return (d.sku || d.name) + ' (' + d.before + ' → ' + d.after + ')';
              })
              .join(', ')
        );
      }
      if (alerts.length > 0) {
        resultSummary.push('Alertes stock (' + alerts.length + ') : ' + alerts.map(function (a) { return a.message; }).join(' | '));
      }
      if (resultSummary.length === 0) {
        resultSummary.push('Aucun article stock magasin à décrémenter pour ce dossier.');
      }

      var resultObj = {
        ok: true,
        alreadyDecremented: false,
        atomicTransaction: Boolean(txMeta && txMeta.atomicTransaction),
        stage: stage,
        decremented: decremented,
        alerts: alerts,
        summary: resultSummary.join(' · ')
      };

      var wfPromise = prsId
        ? updatePrescriptionWorkflow(prsId, stage, {
            stockDecremented: true,
            stockDecrementResult: {
              stage: stage,
              decremented: decremented,
              alerts: alerts,
              at: new Date().toISOString()
            }
          })
        : Promise.resolve(null);

      return wfPromise.finally(function () {
        delete inFlightStockOps[lockKey];
      }).then(function () {
        return resultObj;
      });
    });
  }

  async function fetchDashboardData(tenantId, storeId, periodDays, storesList) {
    return computeDashboardDataFromCache(tenantId, storeId, periodDays, storesList);
  }

  window.OPTIGEST_FIREBASE = {
    DEV_MODE_BYPASS_AUTH: DEV_MODE_BYPASS_AUTH,
    DEV_PROFILE: DEV_PROFILE,
    COLLECTIONS: COLLECTIONS,
    SYNCED_COLLECTIONS: SYNCED_COLLECTIONS,
    DEMO_MODE: DEMO_MODE,
    hasFirebaseConfig: hasFirebaseConfig,
    isBypassAuth: isBypassAuth,
    isDemoMode: isDemoMode,
    getAuth: getAuth,
    getCloudUser: getCloudUser,
    onCloudAuthStateChanged: onCloudAuthStateChanged,
    signInCloudSync: signInCloudSync,
    signOutCloudSync: signOutCloudSync,
    getDb: getDb,
    getSyncStatus: getSyncStatus,
    onAuthStateChanged: onAuthStateChanged,
    signInWithEmail: signInWithEmail,
    signOut: signOut,
    loadUserContext: loadUserContext,
    subscribeCollection: subscribeCollection,
    subscribeStoreCollections: subscribeStoreCollections,
    unsubscribeAllCollections: unsubscribeAllCollections,
    queryStoreCollection: queryStoreCollection,
    queryStoreCollectionSync: queryStoreCollectionSync,
    computeDashboardDataFromCache: computeDashboardDataFromCache,
    fetchDashboardData: fetchDashboardData,
    isStoreCleared: isStoreCleared,
    markStoreCleared: markStoreCleared,
    isCollectionCleared: isCollectionCleared,
    getCollectionClearedAt: getCollectionClearedAt,
    clearStoreCollections: clearStoreCollections,
    clearAllStoreData: clearAllStoreData,
    updatePrescriptionWorkflow: updatePrescriptionWorkflow,
    decrementStockForPrescription: decrementStockForPrescription,
    localDb: {
      getAll: readLocalCollection,
      saveAll: function (collectionName, items, options) {
        if (options && options.localOnly === true) {
          var allowed = filterAllowedSeedItems(collectionName, items || []);
          writeLocalMirrorOnly(collectionName, allowed);
          return;
        }
        writeLocalCollection(collectionName, items, options);
      },
      seedIfEmpty: function (collectionName, seedItems) {
        var existing = readLocalCollection(collectionName);
        if (!existing || existing.length === 0) {
          var allowed = filterAllowedSeedItems(collectionName, seedItems || []);
          if (allowed.length > 0) {
            writeLocalMirrorOnly(collectionName, allowed);
          }
          return allowed.slice();
        }
        return existing;
      },
      create: createLocalRecord,
      update: updateLocalRecord,
      remove: deleteLocalRecord
    }
  };
})();
