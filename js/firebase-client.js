/* ==========================================================================
   OPTIGEST v3.0 — Client 100 % Firebase (Auth + Cloud Firestore, Plan Spark)
   - Lit window.OPTIGEST_CONFIG (sans jamais exposer de clé secrète).
   - Désactive automatiquement DEMO_MODE dès que la config Firebase est présente
     (sauf si DEMO_MODE: true est explicitement forcé).
   - Gère les 11 collections Firestore avec filtrage strict tenant_id / store_id.
   ========================================================================== */

(function () {
  'use strict';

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
    REMINDERS: 'reminders'
  };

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

  // DEMO_MODE désactivé dès que la configuration Firebase est active
  // (sauf si DEMO_MODE: true est explicitement forcé pour tests locaux).
  var DEMO_MODE = !hasFirebaseConfig || rawConfig.DEMO_MODE === true;

  var appInstance = null;
  var authInstance = null;
  var dbInstance = null;

  function ensureInitialized() {
    if (DEMO_MODE) {
      return false;
    }
    if (appInstance && authInstance && dbInstance) {
      return true;
    }
    if (!window.firebase || typeof window.firebase.initializeApp !== 'function') {
      return false;
    }
    appInstance = window.firebase.apps && window.firebase.apps.length > 0
      ? window.firebase.app()
      : window.firebase.initializeApp(activeConfig);
    authInstance = window.firebase.auth();
    dbInstance = window.firebase.firestore();
    return true;
  }

  function isDemoMode() {
    return DEMO_MODE;
  }

  function getAuth() {
    return ensureInitialized() ? authInstance : null;
  }

  function getDb() {
    return ensureInitialized() ? dbInstance : null;
  }

  function onAuthStateChanged(callback) {
    var auth = getAuth();
    if (!auth) {
      callback(null);
      return function () {};
    }
    return auth.onAuthStateChanged(callback);
  }

  function signInWithEmail(email, password) {
    var auth = getAuth();
    if (!auth) {
      return Promise.reject(new Error('Firebase Auth non initialisé (DEMO_MODE actif).'));
    }
    return auth.signInWithEmailAndPassword(email, password);
  }

  function signOut() {
    var auth = getAuth();
    if (!auth) {
      return Promise.resolve();
    }
    return auth.signOut();
  }

  /**
   * Charge le profil utilisateur, ses droits user_stores et ses magasins autorisés.
   */
  async function loadUserContext(uid) {
    var db = getDb();
    if (!db || !uid) {
      return null;
    }

    var profileSnap = await db.collection(COLLECTIONS.PROFILES).doc(uid).get();
    if (!profileSnap.exists) {
      throw new Error('Profil introuvable dans Firestore (profiles/' + uid + ').');
    }
    var profile = profileSnap.data();
    var tenantId = profile.tenant_id;
    var role = profile.role || 'seller';
    var isAdmin = role === 'owner' || role === 'admin';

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
      isAdmin: isAdmin,
      fullName: profile.full_name || '',
      allowedStoreIds: allowedStoreIds,
      stores: stores
    };
  }

  /**
   * Requête générique filtrée strictement par tenant_id et (si fourni) store_id.
   */
  async function queryStoreCollection(collectionName, tenantId, storeId) {
    var db = getDb();
    if (!db || !tenantId) {
      return [];
    }
    var ref = db.collection(collectionName).where('tenant_id', '==', tenantId);
    if (storeId && storeId !== 'ALL') {
      ref = ref.where('store_id', '==', storeId);
    }
    var snap = await ref.get();
    return snap.docs.map(function (doc) {
      return Object.assign({ id: doc.id }, doc.data());
    });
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

  /**
   * Alimente le Tableau de bord (Module 01) depuis Firestore en MAD.
   */
  async function fetchDashboardData(tenantId, storeId, periodDays, storesList) {
    var formatMad = window.OPTIGEST_DATA.formatMad;
    var todayYmd = formatDateYmd(new Date());
    var daysCount = periodDays === 14 ? 14 : 7;

    var results = await Promise.all([
      queryStoreCollection(COLLECTIONS.ORDERS, tenantId, storeId),
      queryStoreCollection(COLLECTIONS.PAYMENTS, tenantId, storeId),
      queryStoreCollection(COLLECTIONS.DELIVERIES, tenantId, storeId),
      queryStoreCollection(COLLECTIONS.PRODUCTS, tenantId, storeId)
    ]);

    var orders = results[0];
    var payments = results[1];
    var deliveries = results[2];
    var products = results[3];

    var storeMap = {};
    (storesList || []).forEach(function (s) {
      storeMap[s.id] = s.shortName || s.name;
    });

    var activeOrders = orders.filter(function (o) {
      return o.status !== 'Annulée';
    });

    var todayOrders = activeOrders.filter(function (o) {
      return o.order_date === todayYmd;
    });

    var todaySalesMad = todayOrders.reduce(function (sum, o) {
      return sum + Number(o.total_mad || 0);
    }, 0);

    var todayPaymentsMad = payments
      .filter(function (p) {
        return p.status === 'Encaissé' && String(p.paid_at || '').slice(0, 10) === todayYmd;
      })
      .reduce(function (sum, p) {
        return sum + Number(p.amount_mad || 0);
      }, 0);

    var readyCount = activeOrders.filter(function (o) {
      return o.status === 'Prête';
    }).length;

    var todayDeliveries = deliveries.filter(function (d) {
      return d.scheduled_date === todayYmd;
    });
    var todayDeliveredCount = todayDeliveries.filter(function (d) {
      return d.status === 'Livrée';
    }).length;

    var dueOrders = activeOrders.filter(function (o) {
      return Number(o.due_mad || Math.max(Number(o.total_mad || 0) - Number(o.paid_mad || 0), 0)) > 0;
    });
    var dueTotalMad = dueOrders.reduce(function (sum, o) {
      var due = o.due_mad != null ? Number(o.due_mad) : Math.max(Number(o.total_mad || 0) - Number(o.paid_mad || 0), 0);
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
        statusText: 'Données Firestore',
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
          return o.order_date === ymd;
        })
        .reduce(function (sum, o) {
          return sum + Number(o.total_mad || 0);
        }, 0);
      chartValues.push(daySum);
    }

    var recentOrders = activeOrders
      .slice()
      .sort(function (a, b) {
        return String(b.order_date || '').localeCompare(String(a.order_date || ''));
      })
      .slice(0, 20)
      .map(function (o) {
        var dueMad = o.due_mad != null ? Number(o.due_mad) : Math.max(Number(o.total_mad || 0) - Number(o.paid_mad || 0), 0);
        var dueState = dueMad <= 0 ? 'zero' : o.is_blocked ? 'blocked' : 'pending';
        return {
          ref: o.order_ref || o.id,
          client: o.client_name || 'Client',
          equipment: o.equipment_summary || '',
          storeId: o.store_id,
          storeName: storeMap[o.store_id] || o.store_id,
          totalMad: Number(o.total_mad || 0),
          dueMad: dueMad,
          dueState: dueState,
          date: formatDateFr(o.order_date),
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

  window.OPTIGEST_FIREBASE = {
    COLLECTIONS: COLLECTIONS,
    DEMO_MODE: DEMO_MODE,
    hasFirebaseConfig: hasFirebaseConfig,
    isDemoMode: isDemoMode,
    getAuth: getAuth,
    getDb: getDb,
    onAuthStateChanged: onAuthStateChanged,
    signInWithEmail: signInWithEmail,
    signOut: signOut,
    loadUserContext: loadUserContext,
    queryStoreCollection: queryStoreCollection,
    fetchDashboardData: fetchDashboardData
  };
})();
