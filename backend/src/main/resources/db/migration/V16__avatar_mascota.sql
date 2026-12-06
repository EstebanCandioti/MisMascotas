-- La imagen anterior se conserva y las mascotas existentes comienzan sin avatar.
ALTER TABLE public.mascota
    ADD COLUMN avatar_id varchar(64),
    ADD CONSTRAINT ck_mascota_imagen_exclusiva
        CHECK (avatar_id IS NULL OR foto_perfil IS NULL);
