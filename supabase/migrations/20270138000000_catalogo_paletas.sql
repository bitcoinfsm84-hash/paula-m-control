-- ============================================================================
-- FASE 93 — PALETAS DEL CATÁLOGO PÚBLICO (12, sin gradientes)
-- ============================================================================
-- Aditivo e idempotente:
--   * Amplía el CHECK de `negocios.tema_catalogo` de 5 a 12 valores.
--   * Suma las 7 paletas estructuradas, incluida `fucsia`.
--   * Deja afuera los 3 gradientes (`aurora`, `sunset`, `viola`): no se
--     ofrecen como tema de catálogo público.
--   * No toca datos existentes: los 5 valores previos son subconjunto de los
--     12 nuevos, así que ninguna fila queda inválida.
--   * No cambia RPCs: `catalogo_negocio_json` ya devuelve el texto tal cual.
--   * `not valid` evita el escaneo completo; el CHECK igual se aplica a toda
--     escritura nueva (mismo criterio que la Fase 18).
-- ============================================================================

begin;

alter table public.negocios
    drop constraint if exists negocios_tema_catalogo_valido;

alter table public.negocios
    add constraint negocios_tema_catalogo_valido
    check (
        tema_catalogo in (
            'libreta', 'noir', 'tinta', 'rose', 'bosque',
            'pizarra', 'cobalto', 'lavanda', 'violeta',
            'durazno', 'fucsia', 'turquesa'
        )
    )
    not valid;

comment on column public.negocios.tema_catalogo is
    'Tema visual del catálogo público: 12 paletas (5 base + 7 estructuradas). Los gradientes quedan fuera. No depende de la preferencia del visitante.';

notify pgrst, 'reload schema';

commit;
