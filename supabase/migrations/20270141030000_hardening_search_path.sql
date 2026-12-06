-- ============================================================================
-- Tanda 2 · A6 — search_path fijo en handle_new_user
--
-- La función trigger se ejecuta con SECURITY DEFINER en cada alta de
-- auth.users. Sin search_path fijo puede resolver objetos de un esquema no
-- confiable. Se fija public + pg_temp.
-- ============================================================================

begin;

alter function public.handle_new_user()
    set search_path = public, pg_temp;

commit;

notify pgrst, 'reload schema';
