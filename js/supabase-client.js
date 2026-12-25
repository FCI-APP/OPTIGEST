/* ==========================================================================
   OPTIGEST v3.0 — Phase 2 : Client Supabase & bascule DEMO_MODE
   Lit la configuration injectable (window.OPTIGEST_CONFIG) sans jamais
   contenir de clé service_role ni de secret Gemini.
   Tant que SUPABASE_URL et SUPABASE_ANON_KEY ne sont pas renseignées,
   DEMO_MODE reste automatiquement à true.
   ========================================================================== */

(function () {
  'use strict';

  var rawConfig = window.OPTIGEST_CONFIG || {};
  var supabaseUrl = typeof rawConfig.SUPABASE_URL === 'string' ? rawConfig.SUPABASE_URL.trim() : '';
  var supabaseAnonKey = typeof rawConfig.SUPABASE_ANON_KEY === 'string' ? rawConfig.SUPABASE_ANON_KEY.trim() : '';

  var hasCredentials = Boolean(supabaseUrl && supabaseAnonKey);
  var explicitDemo = rawConfig.DEMO_MODE === true;
  var DEMO_MODE = !hasCredentials || explicitDemo;

  var clientInstance = null;

  function isDemoMode() {
    return DEMO_MODE;
  }

  function getClient() {
    if (DEMO_MODE) {
      return null;
    }
    if (clientInstance) {
      return clientInstance;
    }
    if (window.supabase && typeof window.supabase.createClient === 'function') {
      clientInstance = window.supabase.createClient(supabaseUrl, supabaseAnonKey, {
        auth: {
          persistSession: true,
          autoRefreshToken: true
        }
      });
      return clientInstance;
    }
    return null;
  }

  async function fetchDashboardKpis(storeUuid) {
    var client = getClient();
    if (!client) {
      return { data: null, demoMode: true, error: null };
    }
    var res = await client.rpc('get_dashboard_kpis', {
      p_store_id: storeUuid || null
    });
    return {
      data: res.data && res.data[0] ? res.data[0] : null,
      demoMode: false,
      error: res.error || null
    };
  }

  async function fetchSalesSeries(storeUuid, days) {
    var client = getClient();
    if (!client) {
      return { data: null, demoMode: true, error: null };
    }
    var res = await client.rpc('get_dashboard_sales_series', {
      p_store_id: storeUuid || null,
      p_days: days || 7
    });
    return {
      data: res.data || [],
      demoMode: false,
      error: res.error || null
    };
  }

  async function fetchRecentOrders(storeUuid, limit) {
    var client = getClient();
    if (!client) {
      return { data: null, demoMode: true, error: null };
    }
    var query = client
      .from('v_dashboard_recent_orders')
      .select('*')
      .limit(limit || 20);

    if (storeUuid) {
      query = query.eq('store_id', storeUuid);
    }

    var res = await query;
    return {
      data: res.data || [],
      demoMode: false,
      error: res.error || null
    };
  }

  window.OPTIGEST_SUPABASE = {
    DEMO_MODE: DEMO_MODE,
    isDemoMode: isDemoMode,
    hasCredentials: hasCredentials,
    getClient: getClient,
    fetchDashboardKpis: fetchDashboardKpis,
    fetchSalesSeries: fetchSalesSeries,
    fetchRecentOrders: fetchRecentOrders
  };
})();
