-- Sprint 2: columnas nuevas para bases que ya existen (no borra datos).
ALTER TABLE equipos      ADD COLUMN IF NOT EXISTS disponible BOOLEAN       NOT NULL DEFAULT TRUE;   -- HU-01b
ALTER TABLE cotizaciones ADD COLUMN IF NOT EXISTS envio      NUMERIC(12,2) NOT NULL DEFAULT 0;      -- HU-13b

-- Sprint 3: seguimiento de la cotización (no borra datos).
ALTER TABLE cotizaciones ADD COLUMN IF NOT EXISTS motivo_rechazo       TEXT;          -- HU-15b
ALTER TABLE cotizaciones ADD COLUMN IF NOT EXISTS respondida_en        TIMESTAMPTZ;   -- HU-08
ALTER TABLE cotizaciones ADD COLUMN IF NOT EXISTS enviada_operativa_en TIMESTAMPTZ;   -- HU-12
ALTER TABLE cotizaciones ADD COLUMN IF NOT EXISTS actualizada_en       TIMESTAMPTZ;   -- HU-09

-- A4 (re-presentación del Sprint 1): código postal y colonia del cliente.
