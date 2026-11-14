<#
  ============================================================================
  30_backfill_modos.ps1 — EVIDENCIA DE LOS 3 MODOS DEL BACKFILL MULTI-TENANT
  ============================================================================
  SOLO PARA EL ENTORNO LOCAL DE PRUEBAS. No toca la base `mt` ni el servidor
  de PostgreSQL del usuario: usa el harness aislado `.pgtest\pg.ps1`.

  Qué prueba (los 3 escenarios que pidió el Lead):

    MODO A — default (v_email_dueno = '') con UNA SOLA cuenta con datos.
             Resultado: 1 negocio (el de Paula) con TODOS los datos.
             (Es el caso de la instalación real de Paula.)

    MODO B — default (v_email_dueno = '') con DOS cuentas con datos.
             Resultado: 2 negocios separados y aislados (uno por cuenta).
             (Es el caso de la base de prueba: Paula + Otra Dueña.)

    MODO C — consolidado (v_email_dueno configurado con el email de Paula).
             Resultado: 1 negocio (el de Paula) con TODOS los datos, incluidos
             los de la otra cuenta, que queda como admin activa.
             (Es lo que pide el usuario: «asignar el negocio de Paula a TODOS
             los datos existentes».)

  Cómo ejecutarlo (PowerShell 5.1, desde la RAÍZ del proyecto):

      .\supabase\tests\local\30_backfill_modos.ps1

  El script hace todo solo:
      1. recrea las bases mt_auto / mt_b / mt_consol con el harness,
      2. corre bootstrap + schema.sql + seed,
      3. corre la migración en el modo correspondiente,
      4. corre asserts SQL que fallan con RAISE EXCEPTION si el resultado no es
         el esperado,
      5. imprime "MODOS DE BACKFILL: TODO OK" al final.

  Para el MODO C el script NO modifica el archivo entregable: copia
  `supabase/sql/multi-tenant-fase1.sql` a un temporal y cambia SOLO la línea
  `v_email_dueno  text := '';` por el email de Paula. El hash del archivo
  original se informa en el reporte.
  ============================================================================
#>

$ErrorActionPreference = 'Stop'

# ---------------------------------------------------------------------------
# 0. Rutas y precondiciones (se corre desde la raíz del proyecto)
# ---------------------------------------------------------------------------
$Raiz    = (Get-Location).Path
$Harness = Join-Path $Raiz '.pgtest\pg.ps1'
$Migracion = Join-Path $Raiz 'supabase\sql\multi-tenant-fase1.sql'
$Bootstrap = Join-Path $Raiz 'supabase\tests\local\00_bootstrap.sql'
$Seeds = Join-Path $Raiz 'supabase\tests\local\01_seed_datos.sql'
$Schema = Join-Path $Raiz 'schema.sql'

foreach ($requerido in @($Harness, $Migracion, $Bootstrap, $Seeds, $Schema)) {
    if (-not (Test-Path -LiteralPath $requerido)) {
        throw "Falta el archivo requerido: $requerido. ¿Estás en la raíz del proyecto?"
    }
}

$Temporales = New-Object System.Collections.ArrayList
$Utf8SinBom = New-Object System.Text.UTF8Encoding($false)

function Guardar-Temporal {
    param([string]$Contenido, [string]$Sufijo)
    $ruta = Join-Path ([System.IO.Path]::GetTempPath()) ('mt_modo_' + $Sufijo + '_' + [guid]::NewGuid().ToString('N') + '.sql')
    [System.IO.File]::WriteAllText($ruta, $Contenido, $Utf8SinBom)
    $null = $Temporales.Add($ruta)
    return $ruta
}

function Invoke-Harness {
    param([string]$Accion, [string]$Base, [string]$Archivo)
    if ($Archivo) {
        & $script:Harness $Accion -File $Archivo -Name $Base
    } else {
        & $script:Harness $Accion -Name $Base
    }
    if ($LASTEXITCODE -ne 0) {
        throw "El harness falló en '$Accion' (base $Base): exit $LASTEXITCODE"
    }
}

function Invoke-SqlTemporal {
    param([string]$Base, [string]$Contenido, [string]$Sufijo)
    $ruta = Guardar-Temporal -Contenido $Contenido -Sufijo $Sufijo
    Invoke-Harness -Accion 'exec' -Base $Base -Archivo $ruta
}

function Initialize-Base {
    param([string]$Base)
    Write-Host ""
    Write-Host "=== Preparando base $Base (bootstrap + schema.sql + seed) ==="
    Invoke-Harness -Accion 'reset' -Base $Base
    Invoke-Harness -Accion 'exec' -Base $Base -Archivo $Bootstrap
    Invoke-Harness -Accion 'exec' -Base $Base -Archivo $Schema
    Invoke-Harness -Accion 'exec' -Base $Base -Archivo $Seeds
}

# ---------------------------------------------------------------------------
# SQL de apoyo
# ---------------------------------------------------------------------------

# Deja SOLO los datos de Paula (simula la instalación real: una sola cuenta con
# datos). En una base recién sembrada es la diferencia entre MODO A y MODO B.
$SqlSoloPaula = @'
begin;
delete from public.pagos         where user_id = '55555555-5555-5555-5555-555555555555';
delete from public.cuotas        where user_id = '55555555-5555-5555-5555-555555555555';
delete from public.venta_items   where user_id = '55555555-5555-5555-5555-555555555555';
delete from public.ventas        where user_id = '55555555-5555-5555-5555-555555555555';
delete from public.clientes      where user_id = '55555555-5555-5555-5555-555555555555';
delete from public.productos     where user_id = '55555555-5555-5555-5555-555555555555';
delete from public.cash_closures where user_id = '55555555-5555-5555-5555-555555555555';
delete from public.usuarios      where user_id = '55555555-5555-5555-5555-555555555555';
delete from public.profiles      where id      = '55555555-5555-5555-5555-555555555555';
commit;
'@

$ChequeoModoA = @'
do $t$
declare
    v_negocios bigint;
    v_nego     uuid;
    v_cuantas  bigint;
    v_tabla    text;
    v_tablas   text[] := array['clientes','productos','ventas','venta_items','cuotas','pagos','cash_closures'];
begin
    select count(*) into v_negocios from public.negocios;
    if v_negocios <> 1 then
        raise exception 'MODO A: se esperaba 1 negocio, hay %', v_negocios;
    end if;

    select id into v_nego from public.negocios;
    if not exists (
        select 1 from public.negocios
         where id = v_nego and dueno_id = '11111111-1111-1111-1111-111111111111'
    ) then
        raise exception 'MODO A: el único negocio no es de Paula';
    end if;

    foreach v_tabla in array v_tablas loop
        execute format('select count(*) from public.%I where negocio_id is null', v_tabla)
           into v_cuantas;
        if v_cuantas <> 0 then
            raise exception 'MODO A: % fila(s) sin negocio_id en public.%', v_cuantas, v_tabla;
        end if;

        execute format('select count(*) from public.%I where negocio_id is distinct from %L', v_tabla, v_nego)
           into v_cuantas;
        if v_cuantas <> 0 then
            raise exception 'MODO A: % fila(s) en otro negocio en public.%', v_cuantas, v_tabla;
        end if;
    end loop;

    if exists (select 1 from public.clientes where user_id = '55555555-5555-5555-5555-555555555555') then
        raise exception 'MODO A: quedaron datos de la otra dueña (la limpieza previa falló)';
    end if;

    raise notice 'MODO A OK (default + una cuenta con datos): 1 negocio de Paula con TODOS los datos';
end;
$t$;

select 'MODO A' as modo,
       count(*) as negocios,
       (select count(*) from public.clientes) as clientes,
       (select count(*) from public.ventas)   as ventas
  from public.negocios;
'@

$ChequeoModoB = @'
do $t$
declare
    v_negocios bigint;
    v_paula    uuid;
    v_otra     uuid;
    v_cuantas  bigint;
begin
    select count(*) into v_negocios from public.negocios;
    if v_negocios <> 2 then
        raise exception 'MODO B: se esperaban 2 negocios (uno por cuenta con datos), hay %', v_negocios;
    end if;

    select id into v_paula from public.negocios
     where dueno_id = '11111111-1111-1111-1111-111111111111'
     order by creado_en limit 1;
    select id into v_otra from public.negocios
     where dueno_id = '55555555-5555-5555-5555-555555555555'
     order by creado_en limit 1;

    if v_paula is null or v_otra is null or v_paula = v_otra then
        raise exception 'MODO B: los negocios por cuenta no se crearon bien';
    end if;

    select count(*) into v_cuantas from public.clientes where negocio_id = v_paula;
    if v_cuantas <> 3 then
        raise exception 'MODO B: se esperaban 3 clientes de Paula en su negocio, hay %', v_cuantas;
    end if;

    select count(*) into v_cuantas from public.clientes where negocio_id = v_otra;
    if v_cuantas <> 1 then
        raise exception 'MODO B: se esperaba 1 cliente de la otra dueña en su negocio, hay %', v_cuantas;
    end if;

    if exists (
        select 1 from public.clientes
         where user_id = '55555555-5555-5555-5555-555555555555'
           and negocio_id = v_paula
    ) then
        raise exception 'MODO B: datos cruzados entre negocios';
    end if;

    if not exists (
        select 1 from public.miembros_negocio
         where negocio_id = v_paula
           and usuario_id = '11111111-1111-1111-1111-111111111111'
           and rol = 'admin' and activo
    ) then
        raise exception 'MODO B: Paula no quedó como admin activa de su negocio';
    end if;

    if not exists (
        select 1 from public.miembros_negocio
         where negocio_id = v_otra
           and usuario_id = '55555555-5555-5555-5555-555555555555'
           and rol = 'admin' and activo
    ) then
        raise exception 'MODO B: la otra dueña no quedó como admin activa de su negocio';
    end if;

    raise notice 'MODO B OK (default + dos cuentas con datos): 2 negocios separados y aislados';
end;
$t$;

select 'MODO B' as modo,
       count(*) as negocios,
       (select count(*) from public.clientes) as clientes,
       (select count(*) from public.cuotas)   as cuotas
  from public.negocios;
'@

$ChequeoModoC = @'
do $t$
declare
    v_negocios bigint;
    v_nego     uuid;
    v_cuantas  bigint;
    v_tabla    text;
    v_tablas   text[] := array['clientes','productos','ventas','venta_items','cuotas','pagos','cash_closures'];
begin
    select count(*) into v_negocios from public.negocios;
    if v_negocios <> 1 then
        raise exception 'MODO C: se esperaba 1 negocio consolidado, hay %', v_negocios;
    end if;

    select id into v_nego from public.negocios;
    if not exists (
        select 1 from public.negocios
         where id = v_nego and dueno_id = '11111111-1111-1111-1111-111111111111'
    ) then
        raise exception 'MODO C: el negocio consolidado no es de Paula';
    end if;

    foreach v_tabla in array v_tablas loop
        execute format('select count(*) from public.%I where negocio_id is null', v_tabla)
           into v_cuantas;
        if v_cuantas <> 0 then
            raise exception 'MODO C: % fila(s) sin negocio_id en public.%', v_cuantas, v_tabla;
        end if;

        execute format('select count(*) from public.%I where negocio_id is distinct from %L', v_tabla, v_nego)
           into v_cuantas;
        if v_cuantas <> 0 then
            raise exception 'MODO C: % fila(s) en otro negocio en public.%', v_cuantas, v_tabla;
        end if;
    end loop;

    -- Los datos de la otra dueña también quedaron en el negocio de Paula...
    select count(*) into v_cuantas
      from public.clientes
     where user_id = '55555555-5555-5555-5555-555555555555'
       and negocio_id = v_nego;
    if v_cuantas <> 1 then
        raise exception 'MODO C: el cliente de la otra dueña no quedó en el negocio de Paula';
    end if;

    -- ...y la otra dueña quedó como admin activa (no pierde acceso).
    if not exists (
        select 1 from public.miembros_negocio
         where negocio_id = v_nego
           and usuario_id = '55555555-5555-5555-5555-555555555555'
           and rol = 'admin' and activo
    ) then
        raise exception 'MODO C: la otra dueña no quedó como admin activa del negocio consolidado';
    end if;

    select count(*) into v_cuantas from public.clientes where negocio_id = v_nego;
    if v_cuantas <> 4 then
        raise exception 'MODO C: se esperaban los 4 clientes en el negocio consolidado, hay %', v_cuantas;
    end if;

    raise notice 'MODO C OK (consolidado): 1 negocio de Paula con TODOS los datos; la otra dueña quedó admin activa';
end;
$t$;

select 'MODO C' as modo,
       count(*) as negocios,
       (select count(*) from public.clientes) as clientes,
       (select count(*) from public.miembros_negocio) as miembros
  from public.negocios;
'@

try {
    # =======================================================================
    # MODO A: default + una sola cuenta con datos → 1 negocio con todo
    # =======================================================================
    Write-Host ""
    Write-Host "############################################################"
    Write-Host "# MODO A: default (v_email_dueno = '') + 1 cuenta con datos"
    Write-Host "#         esperado: 1 negocio de Paula con TODOS los datos"
    Write-Host "############################################################"

    Initialize-Base -Base 'mt_auto'
    Write-Host "--- Dejando solo los datos de Paula (simula la instalación real) ---"
    Invoke-SqlTemporal -Base 'mt_auto' -Contenido $SqlSoloPaula -Sufijo 'solo_paula'
    Write-Host "--- Migración (default) ---"
    Invoke-Harness -Accion 'exec' -Base 'mt_auto' -Archivo $Migracion
    Write-Host "--- Verificación MODO A ---"
    Invoke-SqlTemporal -Base 'mt_auto' -Contenido $ChequeoModoA -Sufijo 'check_a'

    # =======================================================================
    # MODO B: default + dos cuentas con datos → 2 negocios aislados
    # =======================================================================
    Write-Host ""
    Write-Host "############################################################"
    Write-Host "# MODO B: default (v_email_dueno = '') + 2 cuentas con datos"
    Write-Host "#         esperado: 2 negocios separados y aislados"
    Write-Host "############################################################"

    Initialize-Base -Base 'mt_b'
    Write-Host "--- Migración (default) ---"
    Invoke-Harness -Accion 'exec' -Base 'mt_b' -Archivo $Migracion
    Write-Host "--- Verificación MODO B ---"
    Invoke-SqlTemporal -Base 'mt_b' -Contenido $ChequeoModoB -Sufijo 'check_b'

    # =======================================================================
    # MODO C: consolidado (email configurado) → 1 negocio con todo
    # =======================================================================
    Write-Host ""
    Write-Host "############################################################"
    Write-Host "# MODO C: consolidado (v_email_dueno = 'paula@test.local')"
    Write-Host "#         esperado: 1 negocio de Paula con TODOS los datos"
    Write-Host "############################################################"

    Initialize-Base -Base 'mt_consol'

    $contenidoOriginal = [System.IO.File]::ReadAllText($Migracion)

    # Se reemplaza SOLO la línea de configuración real (no los comentarios):
    #     v_email_dueno  text := '';
    $patron = "(?m)^(\s*)v_email_dueno\s+text\s*:=\s*'';"
    $reemplazo = "`$1v_email_dueno  text := 'paula@test.local';"
    $ocurrencias = [System.Text.RegularExpressions.Regex]::Matches($contenidoOriginal, $patron).Count
    if ($ocurrencias -ne 1) {
        throw "MODO C: se esperaba 1 línea de configuración v_email_dueno, se encontraron $ocurrencias."
    }
    $contenidoConsolidado = [System.Text.RegularExpressions.Regex]::Replace($contenidoOriginal, $patron, $reemplazo)
    if ($contenidoConsolidado -eq $contenidoOriginal) {
        throw 'MODO C: no se pudo inyectar el email en la copia temporal de la migración.'
    }

    $migracionConsolidada = Guardar-Temporal -Contenido $contenidoConsolidado -Sufijo 'consolidado'

    Write-Host "--- Migración (consolidada: v_email_dueno = 'paula@test.local') ---"
    Invoke-Harness -Accion 'exec' -Base 'mt_consol' -Archivo $migracionConsolidada
    Write-Host "--- Verificación MODO C ---"
    Invoke-SqlTemporal -Base 'mt_consol' -Contenido $ChequeoModoC -Sufijo 'check_c'

    Write-Host ""
    Write-Host "============================================================"
    Write-Host "MODOS DE BACKFILL: TODO OK"
    Write-Host "  A) default + 1 cuenta con datos  -> 1 negocio de Paula con todo"
    Write-Host "  B) default + 2 cuentas con datos -> 2 negocios aislados"
    Write-Host "  C) consolidado con email         -> 1 negocio de Paula con todo"
    Write-Host "============================================================"
}
finally {
    foreach ($ruta in $Temporales) {
        Remove-Item -LiteralPath $ruta -Force -ErrorAction SilentlyContinue
    }
}
