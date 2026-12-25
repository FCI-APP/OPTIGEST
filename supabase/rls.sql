-- ============================================================================
-- OPTIGEST v3.0 — Phase 2 : Row-Level Security (RLS) Supabase
-- Isolation stricte par opticien (tenant_id) et par magasin (store_id)
-- À exécuter APRÈS supabase/schema.sql dans l'éditeur SQL de Supabase
-- ============================================================================

-- ============================================================================
-- 1. ACTIVATION DU RLS SUR TOUTES LES TABLES
-- ============================================================================

ALTER TABLE public.tenants       ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.stores        ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.profiles      ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.user_stores   ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.clients       ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.prescriptions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.products      ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.orders        ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.payments      ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.deliveries    ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.reminders     ENABLE ROW LEVEL SECURITY;

-- ============================================================================
-- 2. FONCTIONS HELPER SÉCURISÉES (évite la récursion RLS sur user_stores)
-- ============================================================================

-- L'utilisateur connecté appartient-il au tenant_id donné ?
CREATE OR REPLACE FUNCTION public.has_tenant_access(p_tenant_id UUID)
RETURNS BOOLEAN
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT EXISTS (
    SELECT 1
    FROM public.user_stores us
    WHERE us.user_id = auth.uid()
      AND us.tenant_id = p_tenant_id
  );
$$;

-- L'utilisateur connecté est-il owner ou admin du tenant_id donné ?
CREATE OR REPLACE FUNCTION public.is_tenant_admin(p_tenant_id UUID)
RETURNS BOOLEAN
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT EXISTS (
    SELECT 1
    FROM public.user_stores us
    WHERE us.user_id = auth.uid()
      AND us.tenant_id = p_tenant_id
      AND us.role IN ('owner', 'admin')
  );
$$;

-- L'utilisateur connecté a-t-il accès au couple (tenant_id, store_id) ?
-- - owner / admin : accès à tous les magasins du même tenant_id
-- - optician / seller : accès uniquement aux store_id affectés dans user_stores
CREATE OR REPLACE FUNCTION public.has_store_access(p_tenant_id UUID, p_store_id UUID)
RETURNS BOOLEAN
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT EXISTS (
    SELECT 1
    FROM public.user_stores us
    WHERE us.user_id = auth.uid()
      AND us.tenant_id = p_tenant_id
      AND (
        us.role IN ('owner', 'admin')
        OR us.store_id = p_store_id
      )
  );
$$;

REVOKE ALL ON FUNCTION public.has_tenant_access(UUID) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.is_tenant_admin(UUID) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.has_store_access(UUID, UUID) FROM PUBLIC;

GRANT EXECUTE ON FUNCTION public.has_tenant_access(UUID) TO authenticated;
GRANT EXECUTE ON FUNCTION public.is_tenant_admin(UUID) TO authenticated;
GRANT EXECUTE ON FUNCTION public.has_store_access(UUID, UUID) TO authenticated;

-- ============================================================================
-- 3. POLITIQUES SUR LES TABLES DE STRUCTURE
-- ============================================================================

-- TENANTS
DROP POLICY IF EXISTS tenants_select ON public.tenants;
CREATE POLICY tenants_select ON public.tenants
  FOR SELECT TO authenticated
  USING (public.has_tenant_access(id));

DROP POLICY IF EXISTS tenants_update ON public.tenants;
CREATE POLICY tenants_update ON public.tenants
  FOR UPDATE TO authenticated
  USING (public.is_tenant_admin(id))
  WITH CHECK (public.is_tenant_admin(id));

-- STORES
DROP POLICY IF EXISTS stores_select ON public.stores;
CREATE POLICY stores_select ON public.stores
  FOR SELECT TO authenticated
  USING (public.has_store_access(tenant_id, id));

DROP POLICY IF EXISTS stores_insert ON public.stores;
CREATE POLICY stores_insert ON public.stores
  FOR INSERT TO authenticated
  WITH CHECK (public.is_tenant_admin(tenant_id));

DROP POLICY IF EXISTS stores_update ON public.stores;
CREATE POLICY stores_update ON public.stores
  FOR UPDATE TO authenticated
  USING (public.is_tenant_admin(tenant_id))
  WITH CHECK (public.is_tenant_admin(tenant_id));

DROP POLICY IF EXISTS stores_delete ON public.stores;
CREATE POLICY stores_delete ON public.stores
  FOR DELETE TO authenticated
  USING (public.is_tenant_admin(tenant_id));

-- PROFILES
DROP POLICY IF EXISTS profiles_select ON public.profiles;
CREATE POLICY profiles_select ON public.profiles
  FOR SELECT TO authenticated
  USING (
    id = auth.uid()
    OR public.is_tenant_admin(tenant_id)
  );

DROP POLICY IF EXISTS profiles_update_own ON public.profiles;
CREATE POLICY profiles_update_own ON public.profiles
  FOR UPDATE TO authenticated
  USING (id = auth.uid())
  WITH CHECK (id = auth.uid());

-- USER_STORES
DROP POLICY IF EXISTS user_stores_select ON public.user_stores;
CREATE POLICY user_stores_select ON public.user_stores
  FOR SELECT TO authenticated
  USING (
    user_id = auth.uid()
    OR public.is_tenant_admin(tenant_id)
  );

DROP POLICY IF EXISTS user_stores_insert ON public.user_stores;
CREATE POLICY user_stores_insert ON public.user_stores
  FOR INSERT TO authenticated
  WITH CHECK (public.is_tenant_admin(tenant_id));

DROP POLICY IF EXISTS user_stores_update ON public.user_stores;
CREATE POLICY user_stores_update ON public.user_stores
  FOR UPDATE TO authenticated
  USING (public.is_tenant_admin(tenant_id))
  WITH CHECK (public.is_tenant_admin(tenant_id));

DROP POLICY IF EXISTS user_stores_delete ON public.user_stores;
CREATE POLICY user_stores_delete ON public.user_stores
  FOR DELETE TO authenticated
  USING (public.is_tenant_admin(tenant_id));

-- ============================================================================
-- 4. POLITIQUES SUR LES 7 TABLES MÉTIER (tenant_id + store_id)
-- ============================================================================

DO $$
DECLARE
  tbl TEXT;
BEGIN
  FOREACH tbl IN ARRAY ARRAY[
    'clients', 'prescriptions', 'products', 'orders',
    'payments', 'deliveries', 'reminders'
  ]
  LOOP
    EXECUTE format('DROP POLICY IF EXISTS %I_select ON public.%I;', tbl, tbl);
    EXECUTE format(
      'CREATE POLICY %I_select ON public.%I FOR SELECT TO authenticated USING (public.has_store_access(tenant_id, store_id));',
      tbl, tbl
    );

    EXECUTE format('DROP POLICY IF EXISTS %I_insert ON public.%I;', tbl, tbl);
    EXECUTE format(
      'CREATE POLICY %I_insert ON public.%I FOR INSERT TO authenticated WITH CHECK (public.has_store_access(tenant_id, store_id));',
      tbl, tbl
    );

    EXECUTE format('DROP POLICY IF EXISTS %I_update ON public.%I;', tbl, tbl);
    EXECUTE format(
      'CREATE POLICY %I_update ON public.%I FOR UPDATE TO authenticated USING (public.has_store_access(tenant_id, store_id)) WITH CHECK (public.has_store_access(tenant_id, store_id));',
      tbl, tbl
    );

    EXECUTE format('DROP POLICY IF EXISTS %I_delete ON public.%I;', tbl, tbl);
    EXECUTE format(
      'CREATE POLICY %I_delete ON public.%I FOR DELETE TO authenticated USING (public.has_store_access(tenant_id, store_id));',
      tbl, tbl
    );
  END LOOP;
END $$;
