-- ============================================================================
-- FASE 93 — PALETAS DEL CATÁLOGO PÚBLICO (12, sin gradientes)
-- ============================================================================
-- Espejo manual de `supabase/migrations/20270138000000_catalogo_paletas.sql`
-- para pegar en el SQL Editor de Supabase.
--
-- Aditivo e idempotente:
--   * Amplía el CHECK de `negocios.tema_catalogo` de 5 a 12 valores.
--   * Suma las 7 paletas estructuradas, incluida `fucsia`.
--   * Deja afuera los 3 gradientes (`aurora`, `sunset`, `viola`).
--   * No toca datos existentes ni RPCs.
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
