-- Conserva el historial y permite contar intentos independientemente del rollback de validación.
ALTER TABLE public.codigo_verificacion
    ADD COLUMN intentos_fallidos integer NOT NULL DEFAULT 0
    CHECK (intentos_fallidos >= 0);
