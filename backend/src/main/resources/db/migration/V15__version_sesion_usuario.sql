-- Prepara la invalidación de credenciales sin alterar las sesiones existentes.
-- Tanto las cuentas previas como las altas que omitan el campo empiezan en cero.
ALTER TABLE public.usuario
    ADD COLUMN version_sesion bigint NOT NULL DEFAULT 0,
    ADD CONSTRAINT ck_usuario_version_sesion_no_negativa CHECK (version_sesion >= 0);
