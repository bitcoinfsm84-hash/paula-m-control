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
-- No toca gastos, caja, balance ni sync.
-- ============================================================================

begin;

revoke all on public.solicitudes_soporte from anon, authenticated;

comment on table public.solicitudes_soporte is
    'Solicitudes de soporte con consentimiento. Sin acceso directo: sólo RPCs SECURITY DEFINER. El código de 6 dígitos no se expone por SELECT.';

notify pgrst, 'reload schema';

commit;
