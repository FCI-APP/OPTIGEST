-- ============================================================================
-- OPTIGEST v3.0 — Phase 2 : Schéma PostgreSQL (Supabase)
-- Architecture multi-opticiens (tenant_id) et multi-magasins (store_id)
-- Devise : MAD · Sans diagnostic médical
-- ============================================================================

CREATE EXTENSION IF NOT EXISTS pgcrypto;

-- ----------------------------------------------------------------------------
-- Fonction utilitaire de mise à jour automatique de updated_at
-- ----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.set_updated_at()
RETURNS TRIGGER
LANGUAGE plpgsql
AS $$
BEGIN
  NEW.updated_at = now();
  RETURN NEW;
END;
$$;

-- ============================================================================
-- 1. TABLES DE STRUCTURE MULTI-ENSEIGNES & MULTI-MAGASINS
-- ============================================================================

CREATE TABLE IF NOT EXISTS public.tenants (
  id         UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  name       TEXT NOT NULL,
  ice        TEXT,
  rc         TEXT,
  phone      TEXT,
  email      TEXT,
  is_active  BOOLEAN NOT NULL DEFAULT true,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.stores (
  id         UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id  UUID NOT NULL REFERENCES public.tenants(id) ON DELETE CASCADE,
  code       TEXT NOT NULL,
  name       TEXT NOT NULL,
  city       TEXT,
  address    TEXT,
  phone      TEXT,
  is_active  BOOLEAN NOT NULL DEFAULT true,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (tenant_id, code),
  UNIQUE (tenant_id, id)
);

CREATE TABLE IF NOT EXISTS public.profiles (
  id         UUID PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  tenant_id  UUID NOT NULL REFERENCES public.tenants(id) ON DELETE CASCADE,
  full_name  TEXT NOT NULL,
  phone      TEXT,
  is_active  BOOLEAN NOT NULL DEFAULT true,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.user_stores (
  id         UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id    UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  tenant_id  UUID NOT NULL REFERENCES public.tenants(id) ON DELETE CASCADE,
  store_id   UUID NOT NULL,
  role       TEXT NOT NULL CHECK (role IN ('owner', 'admin', 'optician', 'seller')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  FOREIGN KEY (tenant_id, store_id) REFERENCES public.stores(tenant_id, id) ON DELETE CASCADE,
  UNIQUE (user_id, store_id)
);

-- ============================================================================
-- 2. TABLES MÉTIER OPTIGEST (tenant_id + store_id + UUID serveur obligatoires)
-- ============================================================================

CREATE TABLE IF NOT EXISTS public.clients (
  id         UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id  UUID NOT NULL REFERENCES public.tenants(id) ON DELETE CASCADE,
  store_id   UUID NOT NULL,
  full_name  TEXT NOT NULL,
  phone      TEXT,
  email      TEXT,
  city       TEXT,
  address    TEXT,
  notes      TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  FOREIGN KEY (tenant_id, store_id) REFERENCES public.stores(tenant_id, id) ON DELETE RESTRICT,
  UNIQUE (tenant_id, id)
);

-- Archivage administratif des paramètres optiques issus d'une ordonnance externe
-- (aucun diagnostic médical n'est stocké ni suggéré)
CREATE TABLE IF NOT EXISTS public.prescriptions (
  id                 UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id          UUID NOT NULL REFERENCES public.tenants(id) ON DELETE CASCADE,
  store_id           UUID NOT NULL,
  client_id          UUID NOT NULL,
  prescriber_name    TEXT,
  prescription_date  DATE,
  od_sphere          NUMERIC(5, 2),
  od_cylinder        NUMERIC(5, 2),
  od_axis            INTEGER CHECK (od_axis IS NULL OR (od_axis >= 0 AND od_axis <= 180)),
  od_addition        NUMERIC(4, 2),
  og_sphere          NUMERIC(5, 2),
  og_cylinder        NUMERIC(5, 2),
  og_axis            INTEGER CHECK (og_axis IS NULL OR (og_axis >= 0 AND og_axis <= 180)),
  og_addition        NUMERIC(4, 2),
  pupillary_distance NUMERIC(4, 1),
  notes              TEXT,
  created_at         TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at         TIMESTAMPTZ NOT NULL DEFAULT now(),
  FOREIGN KEY (tenant_id, store_id) REFERENCES public.stores(tenant_id, id) ON DELETE RESTRICT,
  FOREIGN KEY (tenant_id, client_id) REFERENCES public.clients(tenant_id, id) ON DELETE CASCADE,
  UNIQUE (tenant_id, id)
);

CREATE TABLE IF NOT EXISTS public.products (
  id                  UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id           UUID NOT NULL REFERENCES public.tenants(id) ON DELETE CASCADE,
  store_id            UUID NOT NULL,
  sku                 TEXT NOT NULL,
  name                TEXT NOT NULL,
  category            TEXT NOT NULL CHECK (category IN ('Monture', 'Verre', 'Solaire', 'Lentille', 'Accessoire')),
  brand               TEXT,
  unit_price_mad      NUMERIC(12, 2) NOT NULL DEFAULT 0 CHECK (unit_price_mad >= 0),
  stock_qty           INTEGER NOT NULL DEFAULT 0 CHECK (stock_qty >= 0),
  min_stock_threshold INTEGER NOT NULL DEFAULT 3 CHECK (min_stock_threshold >= 0),
  is_active           BOOLEAN NOT NULL DEFAULT true,
  created_at          TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at          TIMESTAMPTZ NOT NULL DEFAULT now(),
  FOREIGN KEY (tenant_id, store_id) REFERENCES public.stores(tenant_id, id) ON DELETE RESTRICT,
  UNIQUE (tenant_id, store_id, sku),
  UNIQUE (tenant_id, id)
);

CREATE TABLE IF NOT EXISTS public.orders (
  id                UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id         UUID NOT NULL REFERENCES public.tenants(id) ON DELETE CASCADE,
  store_id          UUID NOT NULL,
  client_id         UUID NOT NULL,
  prescription_id   UUID,
  order_ref         TEXT NOT NULL,
  equipment_summary TEXT NOT NULL,
  total_mad         NUMERIC(12, 2) NOT NULL DEFAULT 0 CHECK (total_mad >= 0),
  paid_mad          NUMERIC(12, 2) NOT NULL DEFAULT 0 CHECK (paid_mad >= 0),
  due_mad           NUMERIC(12, 2) GENERATED ALWAYS AS (GREATEST(total_mad - paid_mad, 0)) STORED,
  due_date          DATE,
  status            TEXT NOT NULL DEFAULT 'Avance payée'
                      CHECK (status IN ('Avance payée', 'En atelier', 'Prête', 'Livrée', 'Annulée')),
  is_blocked        BOOLEAN NOT NULL DEFAULT false,
  order_date        DATE NOT NULL DEFAULT CURRENT_DATE,
  created_by        UUID REFERENCES auth.users(id) ON DELETE SET NULL,
  created_at        TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at        TIMESTAMPTZ NOT NULL DEFAULT now(),
  FOREIGN KEY (tenant_id, store_id) REFERENCES public.stores(tenant_id, id) ON DELETE RESTRICT,
  FOREIGN KEY (tenant_id, client_id) REFERENCES public.clients(tenant_id, id) ON DELETE RESTRICT,
  FOREIGN KEY (tenant_id, prescription_id) REFERENCES public.prescriptions(tenant_id, id) ON DELETE SET NULL,
  UNIQUE (tenant_id, order_ref),
  UNIQUE (tenant_id, id)
);

CREATE TABLE IF NOT EXISTS public.payments (
  id             UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id      UUID NOT NULL REFERENCES public.tenants(id) ON DELETE CASCADE,
  store_id       UUID NOT NULL,
  order_id       UUID NOT NULL,
  client_id      UUID NOT NULL,
  amount_mad     NUMERIC(12, 2) NOT NULL CHECK (amount_mad > 0),
  payment_method TEXT NOT NULL CHECK (payment_method IN ('Espèces', 'TPE', 'Virement', 'Chèque')),
  paid_at        TIMESTAMPTZ NOT NULL DEFAULT now(),
  due_date       DATE,
  status         TEXT NOT NULL DEFAULT 'Encaissé'
                   CHECK (status IN ('Encaissé', 'Échéance due', 'En retard')),
  invoice_ref    TEXT,
  created_by     UUID REFERENCES auth.users(id) ON DELETE SET NULL,
  created_at     TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at     TIMESTAMPTZ NOT NULL DEFAULT now(),
  FOREIGN KEY (tenant_id, store_id) REFERENCES public.stores(tenant_id, id) ON DELETE RESTRICT,
  FOREIGN KEY (tenant_id, order_id) REFERENCES public.orders(tenant_id, id) ON DELETE CASCADE,
  FOREIGN KEY (tenant_id, client_id) REFERENCES public.clients(tenant_id, id) ON DELETE RESTRICT
);

CREATE TABLE IF NOT EXISTS public.deliveries (
  id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id       UUID NOT NULL REFERENCES public.tenants(id) ON DELETE CASCADE,
  store_id        UUID NOT NULL,
  order_id        UUID NOT NULL,
  client_id       UUID NOT NULL,
  scheduled_date  DATE NOT NULL DEFAULT CURRENT_DATE,
  delivered_at    TIMESTAMPTZ,
  status          TEXT NOT NULL DEFAULT 'Planifiée'
                    CHECK (status IN ('Planifiée', 'Prête', 'Livrée')),
  quality_checked BOOLEAN NOT NULL DEFAULT false,
  notes           TEXT,
  created_at      TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at      TIMESTAMPTZ NOT NULL DEFAULT now(),
  FOREIGN KEY (tenant_id, store_id) REFERENCES public.stores(tenant_id, id) ON DELETE RESTRICT,
  FOREIGN KEY (tenant_id, order_id) REFERENCES public.orders(tenant_id, id) ON DELETE CASCADE,
  FOREIGN KEY (tenant_id, client_id) REFERENCES public.clients(tenant_id, id) ON DELETE RESTRICT
);

CREATE TABLE IF NOT EXISTS public.reminders (
  id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id       UUID NOT NULL REFERENCES public.tenants(id) ON DELETE CASCADE,
  store_id        UUID NOT NULL,
  client_id       UUID NOT NULL,
  order_id        UUID,
  channel         TEXT NOT NULL CHECK (channel IN ('WhatsApp', 'SMS')),
  message_preview TEXT NOT NULL,
  scheduled_for   TIMESTAMPTZ NOT NULL DEFAULT now(),
  sent_at         TIMESTAMPTZ,
  status          TEXT NOT NULL DEFAULT 'En attente'
                    CHECK (status IN ('En attente', 'Envoyé', 'Échoué')),
  created_at      TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at      TIMESTAMPTZ NOT NULL DEFAULT now(),
  FOREIGN KEY (tenant_id, store_id) REFERENCES public.stores(tenant_id, id) ON DELETE RESTRICT,
  FOREIGN KEY (tenant_id, client_id) REFERENCES public.clients(tenant_id, id) ON DELETE CASCADE,
  FOREIGN KEY (tenant_id, order_id) REFERENCES public.orders(tenant_id, id) ON DELETE SET NULL
);

-- ============================================================================
-- 3. INDEX DE PERFORMANCE & TRIGGERS updated_at
-- ============================================================================

CREATE INDEX IF NOT EXISTS idx_stores_tenant           ON public.stores (tenant_id);
CREATE INDEX IF NOT EXISTS idx_user_stores_user        ON public.user_stores (user_id, tenant_id, store_id);
CREATE INDEX IF NOT EXISTS idx_clients_tenant_store    ON public.clients (tenant_id, store_id);
CREATE INDEX IF NOT EXISTS idx_presc_tenant_store      ON public.prescriptions (tenant_id, store_id, client_id);
CREATE INDEX IF NOT EXISTS idx_products_stock_alert    ON public.products (tenant_id, store_id, stock_qty, min_stock_threshold);
CREATE INDEX IF NOT EXISTS idx_orders_tdb              ON public.orders (tenant_id, store_id, order_date DESC, status);
CREATE INDEX IF NOT EXISTS idx_payments_tdb            ON public.payments (tenant_id, store_id, paid_at DESC, status);
CREATE INDEX IF NOT EXISTS idx_deliveries_tdb          ON public.deliveries (tenant_id, store_id, scheduled_date, status);
CREATE INDEX IF NOT EXISTS idx_reminders_tenant_store  ON public.reminders (tenant_id, store_id, status, scheduled_for);

DO $$
DECLARE
  tbl TEXT;
BEGIN
  FOREACH tbl IN ARRAY ARRAY[
    'tenants', 'stores', 'profiles', 'user_stores',
    'clients', 'prescriptions', 'products', 'orders',
    'payments', 'deliveries', 'reminders'
  ]
  LOOP
    EXECUTE format('DROP TRIGGER IF EXISTS trg_%I_updated_at ON public.%I;', tbl, tbl);
    EXECUTE format(
      'CREATE TRIGGER trg_%I_updated_at BEFORE UPDATE ON public.%I FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();',
      tbl, tbl
    );
  END LOOP;
END $$;

-- ============================================================================
-- 4. VUE & FONCTIONS RPC POUR LE TABLEAU DE BORD (EN MAD, TEMPS RÉEL)
-- ============================================================================

-- Vue sécurisée (SECURITY INVOKER) pour les commandes récentes du Tableau de bord
CREATE OR REPLACE VIEW public.v_dashboard_recent_orders
WITH (security_invoker = true) AS
SELECT
  o.id,
  o.tenant_id,
  o.store_id,
  s.code        AS store_code,
  s.name        AS store_name,
  o.order_ref   AS ref,
  c.full_name   AS client_name,
  o.equipment_summary AS equipment,
  o.total_mad,
  o.paid_mad,
  o.due_mad,
  o.due_date,
  o.is_blocked,
  o.order_date,
  o.status,
  o.created_at
FROM public.orders o
JOIN public.clients c ON c.tenant_id = o.tenant_id AND c.id = o.client_id
JOIN public.stores  s ON s.tenant_id = o.tenant_id AND s.id = o.store_id
ORDER BY o.order_date DESC, o.created_at DESC;

-- RPC 1 : 6 KPI du Tableau de bord (filtrés automatiquement par RLS)
-- p_store_id = NULL => agrège tous les magasins autorisés pour l'utilisateur connecté
CREATE OR REPLACE FUNCTION public.get_dashboard_kpis(p_store_id UUID DEFAULT NULL)
RETURNS TABLE (
  ventes_jour_mad        NUMERIC,
  dossiers_jour          BIGINT,
  encaissements_jour_mad NUMERIC,
  commandes_pretes       BIGINT,
  livraisons_jour        BIGINT,
  livraisons_livrees     BIGINT,
  echeances_dues_count   BIGINT,
  echeances_dues_mad     NUMERIC,
  soldes_bloques_count   BIGINT,
  alertes_stock_bas      BIGINT
)
LANGUAGE sql
STABLE
SECURITY INVOKER
AS $$
  SELECT
    COALESCE((
      SELECT SUM(o.total_mad)
      FROM public.orders o
      WHERE o.order_date = CURRENT_DATE
        AND o.status <> 'Annulée'
        AND (p_store_id IS NULL OR o.store_id = p_store_id)
    ), 0) AS ventes_jour_mad,

    COALESCE((
      SELECT COUNT(*)
      FROM public.orders o
      WHERE o.order_date = CURRENT_DATE
        AND o.status <> 'Annulée'
        AND (p_store_id IS NULL OR o.store_id = p_store_id)
    ), 0) AS dossiers_jour,

    COALESCE((
      SELECT SUM(p.amount_mad)
      FROM public.payments p
      WHERE p.paid_at::date = CURRENT_DATE
        AND p.status = 'Encaissé'
        AND (p_store_id IS NULL OR p.store_id = p_store_id)
    ), 0) AS encaissements_jour_mad,

    COALESCE((
      SELECT COUNT(*)
      FROM public.orders o
      WHERE o.status = 'Prête'
        AND (p_store_id IS NULL OR o.store_id = p_store_id)
    ), 0) AS commandes_pretes,

    COALESCE((
      SELECT COUNT(*)
      FROM public.deliveries d
      WHERE d.scheduled_date = CURRENT_DATE
        AND (p_store_id IS NULL OR d.store_id = p_store_id)
    ), 0) AS livraisons_jour,

    COALESCE((
      SELECT COUNT(*)
      FROM public.deliveries d
      WHERE d.scheduled_date = CURRENT_DATE
        AND d.status = 'Livrée'
        AND (p_store_id IS NULL OR d.store_id = p_store_id)
    ), 0) AS livraisons_livrees,

    COALESCE((
      SELECT COUNT(*)
      FROM public.orders o
      WHERE o.due_mad > 0
        AND o.status <> 'Annulée'
        AND (p_store_id IS NULL OR o.store_id = p_store_id)
    ), 0) AS echeances_dues_count,

    COALESCE((
      SELECT SUM(o.due_mad)
      FROM public.orders o
      WHERE o.due_mad > 0
        AND o.status <> 'Annulée'
        AND (p_store_id IS NULL OR o.store_id = p_store_id)
    ), 0) AS echeances_dues_mad,

    COALESCE((
      SELECT COUNT(*)
      FROM public.orders o
      WHERE o.due_mad > 0
        AND o.is_blocked = true
        AND o.status <> 'Annulée'
        AND (p_store_id IS NULL OR o.store_id = p_store_id)
    ), 0) AS soldes_bloques_count,

    COALESCE((
      SELECT COUNT(*)
      FROM public.products pr
      WHERE pr.is_active = true
        AND pr.stock_qty <= pr.min_stock_threshold
        AND (p_store_id IS NULL OR pr.store_id = p_store_id)
    ), 0) AS alertes_stock_bas;
$$;

-- RPC 2 : Courbe d'évolution des ventes en MAD sur 7 ou 14 jours
CREATE OR REPLACE FUNCTION public.get_dashboard_sales_series(
  p_store_id UUID DEFAULT NULL,
  p_days     INTEGER DEFAULT 7
)
RETURNS TABLE (
  sale_date DATE,
  total_mad NUMERIC
)
LANGUAGE sql
STABLE
SECURITY INVOKER
AS $$
  WITH days_window AS (
    SELECT generate_series(
      CURRENT_DATE - (GREATEST(LEAST(p_days, 30), 1) - 1),
      CURRENT_DATE,
      INTERVAL '1 day'
    )::date AS d
  )
  SELECT
    dw.d AS sale_date,
    COALESCE(SUM(o.total_mad), 0) AS total_mad
  FROM days_window dw
  LEFT JOIN public.orders o
    ON o.order_date = dw.d
   AND o.status <> 'Annulée'
   AND (p_store_id IS NULL OR o.store_id = p_store_id)
  GROUP BY dw.d
  ORDER BY dw.d ASC;
$$;
