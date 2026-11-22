-- ============================================================================
-- FASE 67 — CIERRE DE ACCESO DIRECTO A CÓDIGOS DE SOPORTE
-- ============================================================================
-- `solicitudes_soporte` tenía `grant select` para `authenticated`. La RLS
-- dejaba leer al superadmin TODAS las filas, incluida `codigo_6_digitos`:
-- eso permitía saltarse el consentimiento de la dueña leyendo el código desde
-- la API en vez de recibirlo de ella.
--
-- La app no lee la tabla directo: usa las RPC `mis_solicitudes_soporte`,
-- `generar_codigo_soporte` y `crear_solicitud_soporte`, todas SECURITY DEFINER.
-- Por eso se revoca el acceso directo y se deja sólo la vía RPC.
--
-- Además, las funciones tenían el EXECUTE por defecto de PUBLIC: `anon` podía
-- invocarlas y recibir un JSON de "no_superadmin" o "sin_sesion". Se revoca
-- PUBLIC/anon y queda sólo authenticated (más service_role para tareas
-- internas). La autorización real sigue dentro de cada función.
--
-- IDEMPOTENTE. No toca gastos, caja, balance ni sync.
-- ============================================================================

begin;

-- 1. Ninguna vía directa a la tabla (ni siquiera SELECT de metadata/código).
revoke all on public.solicitudes_soporte from anon, authenticated;

-- 2. Las 4 RPC de soporte: sólo authenticated y service_role.
revoke execute on function public.crear_solicitud_soporte(uuid, text)
    from public, anon, authenticated;
revoke execute on function public.crear_solicitud_soporte_por_usuario(uuid, text)
    from public, anon, authenticated;
revoke execute on function public.mis_solicitudes_soporte()
    from public, anon, authenticated;
revoke execute on function public.generar_codigo_soporte(uuid, text)
    from public, anon, authenticated;

grant execute on function public.crear_solicitud_soporte(uuid, text)
    to authenticated, service_role;
grant execute on function public.crear_solicitud_soporte_por_usuario(uuid, text)
    to authenticated, service_role;
grant execute on function public.mis_solicitudes_soporte()
    to authenticated, service_role;
grant execute on function public.generar_codigo_soporte(uuid, text)
    to authenticated, service_role;

comment on table public.solicitudes_soporte is
    'Solicitudes de soporte con consentimiento. Sin acceso directo: sólo RPCs SECURITY DEFINER. El código de 6 dígitos no se expone por SELECT.';

notify pgrst, 'reload schema';

commit;
