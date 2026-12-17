CREATE TABLE IF NOT EXISTS public.store_settings (
    id INT PRIMARY KEY DEFAULT 1 CHECK (id = 1),
    origin_label VARCHAR(160) NOT NULL DEFAULT '',
    origin_area_id VARCHAR(120) NOT NULL DEFAULT '',
    origin_postal_code VARCHAR(10) NOT NULL DEFAULT '',
    updated_by UUID NULL REFERENCES public.users(id) ON DELETE SET NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

INSERT INTO public.store_settings (id, origin_label, origin_area_id, origin_postal_code)
VALUES (1, 'Kebayoran Baru, Jakarta Selatan', 'IDNP6JKT12110', '12110')
ON CONFLICT (id) DO NOTHING;

ALTER TABLE public.store_settings ENABLE ROW LEVEL SECURITY;

DO $$
BEGIN
    IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'anon') THEN
        REVOKE ALL ON TABLE public.store_settings FROM anon;
    END IF;
    IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'authenticated') THEN
        REVOKE ALL ON TABLE public.store_settings FROM authenticated;
    END IF;
END
$$;
