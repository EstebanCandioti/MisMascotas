-- V13 permanece intacta: el contador pasa a representar reservas previas a la comparación.
ALTER TABLE public.codigo_verificacion
    RENAME COLUMN intentos_fallidos TO intentos_verificacion;

ALTER TABLE public.codigo_verificacion
    ADD COLUMN verificado_en timestamptz,
    ADD COLUMN orden_emision bigint GENERATED ALWAYS AS IDENTITY;

-- Conserva las filas históricas; no supone que usado=true represente un acceso exitoso.
-- Si una instalación anterior dejó varios códigos disponibles, solo conserva el más reciente.
WITH disponibles AS (
    SELECT id_codigo, row_number() OVER (
        PARTITION BY usuario_id ORDER BY creado_en DESC, orden_emision DESC
    ) AS posicion
    FROM public.codigo_verificacion WHERE usado = false
)
UPDATE public.codigo_verificacion c SET usado = true
FROM disponibles d WHERE c.id_codigo = d.id_codigo AND d.posicion > 1;

CREATE UNIQUE INDEX uq_codigo_verificacion_disponible
    ON public.codigo_verificacion(usuario_id) WHERE usado = false;
CREATE INDEX idx_codigo_verificacion_emisiones
    ON public.codigo_verificacion(usuario_id, creado_en DESC, orden_emision DESC);
