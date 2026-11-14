-- ============================================================================
-- PAULA M CONTROL — VERIFICACIÓN MULTI-TENANT (SOLO LECTURA)
-- ============================================================================
-- Archivo: supabase/sql/verificar-multitenant.sql
--
-- QUÉ ES: consultas de diagnóstico para correr DESPUÉS de aplicar
-- `supabase/sql/multi-tenant-fase1.sql`. No modifica NADA: son solo SELECT.
-- Se puede correr en Supabase → SQL Editor (como dueño de la base) o en el
-- harness local con:
--     .\.pgtest\pg.ps1 exec -File supabase\sql\verificar-multitenant.sql -Name mt
--
-- QUÉ MIRAR:
--   * Sección 4: todas las filas deben dar 0 (nada sin negocio_id, nada sin
--     creado_por). Si alguna da distinto de 0 → el backfill no terminó.
--   * Sección 7: el veredicto debe decir "OK: todos los datos quedaron en un
--     solo negocio" si querés la contabilidad toda junta. Si dice ATENCIÓN,
--     abajo aparece la lista de cuentas con datos en otros negocios.
--   * Sección 9: no debe aparecer ninguna política *_own (las viejas).
-- ============================================================================

set client_min_messages = notice;

-- ----------------------------------------------------------------------------
-- 1. ¿Existen las tablas nuevas y tienen RLS?
-- ----------------------------------------------------------------------------
select t.tablename,
       t.rowsecurity as rls_habilitada,
       (select count(*) from pg_policies p
         where p.schemaname = 'public' and p.tablename = t.tablename) as politicas
  from pg_tables t
 where t.schemaname = 'public'
   and t.tablename in (
        'negocios', 'miembros_negocio',
        'clientes', 'productos', 'ventas', 'venta_items',
        'cuotas', 'pagos', 'cash_closures'
   )
 order by t.tablename;

-- ----------------------------------------------------------------------------
-- 2. Columnas de tenant presentes (deben ser 8: las 7 tablas + clientes.creado_por)
-- ----------------------------------------------------------------------------
select table_name, column_name, data_type
  from information_schema.columns
 where table_schema = 'public'
   and (
        (column_name = 'negocio_id'
         and table_name in ('clientes', 'productos', 'ventas', 'venta_items',
                            'cuotas', 'pagos', 'cash_closures'))
        or (column_name = 'creado_por' and table_name = 'clientes')
   )
 order by table_name, column_name;

-- ----------------------------------------------------------------------------
-- 3. Negocios con su dueño y cantidad de miembros
-- ----------------------------------------------------------------------------
select n.nombre_negocio,
       n.id as negocio_id,
       u.email as dueno,
       n.dueno_id,
       (select count(*) from public.miembros_negocio m
         where m.negocio_id = n.id and m.activo) as miembros_activos,
       n.creado_en
  from public.negocios n
  left join auth.users u on u.id = n.dueno_id
 order by n.creado_en;

-- ----------------------------------------------------------------------------
-- 4. Chequeo de backfill: filas sin negocio_id / clientes sin creado_por
--    TODO debe dar 0.
-- ----------------------------------------------------------------------------
select 'clientes'      as tabla, count(*) as sin_negocio_id from public.clientes      where negocio_id is null
union all
select 'productos',     count(*) from public.productos     where negocio_id is null
union all
select 'ventas',        count(*) from public.ventas        where negocio_id is null
union all
select 'venta_items',   count(*) from public.venta_items   where negocio_id is null
union all
select 'cuotas',        count(*) from public.cuotas        where negocio_id is null
union all
select 'pagos',         count(*) from public.pagos         where negocio_id is null
union all
select 'cash_closures', count(*) from public.cash_closures where negocio_id is null
order by tabla;

select count(*) as clientes_sin_creado_por
  from public.clientes
 where creado_por is null;

select count(*) as negocios_sin_dueno
  from public.negocios
 where dueno_id is null;

-- ¿Cada negocio tiene al menos un admin activo? (debe dar 0)
select count(*) as negocios_sin_admin_activo
  from public.negocios n
 where not exists (
     select 1 from public.miembros_negocio m
      where m.negocio_id = n.id and m.activo and m.rol = 'admin'
 );

-- ----------------------------------------------------------------------------
-- 5. Filas por negocio, tabla por tabla (para chequear que todo esté junto)
-- ----------------------------------------------------------------------------
select n.nombre_negocio,
       n.id as negocio_id,
       (select count(*) from public.clientes      c where c.negocio_id = n.id) as clientes,
       (select count(*) from public.productos     p where p.negocio_id = n.id) as productos,
       (select count(*) from public.ventas        v where v.negocio_id = n.id) as ventas,
       (select count(*) from public.venta_items   i where i.negocio_id = n.id) as venta_items,
       (select count(*) from public.cuotas        q where q.negocio_id = n.id) as cuotas,
       (select count(*) from public.pagos         g where g.negocio_id = n.id) as pagos,
       (select count(*) from public.cash_closures cc where cc.negocio_id = n.id) as cash_closures
  from public.negocios n
 order by n.creado_en;

-- ----------------------------------------------------------------------------
-- 6. Miembros de cada negocio (usuario_id + rol + activo)
--    NOTA: acá NO se resuelven emails; el panel del admin lista usuario_id y el
--    superadmin/Edge Function resuelve emails en Fase 2 (auth.users no se
--    expone por RLS al cliente).
-- ----------------------------------------------------------------------------
select n.nombre_negocio,
       m.usuario_id,
       m.rol,
       m.activo,
       m.creado_en
  from public.miembros_negocio m
  join public.negocios n on n.id = m.negocio_id
 order by n.creado_en, m.creado_en;

-- ----------------------------------------------------------------------------
-- 7. ¿TODO EN UN SOLO NEGOCIO? (veredicto textual + listado de excepciones)
--    Negocio de REFERENCIA = el negocio con MÁS filas (desempate: el más
--    antiguo y luego el id). No se usa "el más antiguo" solo, porque el
--    backfill puede crear varios negocios en la MISMA transacción (mismo
--    creado_en) y elegiría uno al azar.
-- ----------------------------------------------------------------------------

-- 7.1 Negocio de referencia y cuántas filas tiene.
with filas as (
    select negocio_id from public.clientes
    union all select negocio_id from public.productos
    union all select negocio_id from public.ventas
    union all select negocio_id from public.venta_items
    union all select negocio_id from public.cuotas
    union all select negocio_id from public.pagos
    union all select negocio_id from public.cash_closures
),
conteo as (
    select negocio_id, count(*) as filas
      from filas
     where negocio_id is not null
     group by negocio_id
),
referencia as (
    select n.id
      from public.negocios n
      left join conteo c on c.negocio_id = n.id
     order by coalesce(c.filas, 0) desc, n.creado_en, n.id
     limit 1
)
select n.nombre_negocio as negocio_de_referencia,
       n.id              as negocio_id,
       coalesce(c.filas, 0) as filas
  from referencia r
  join public.negocios n on n.id = r.id
  left join conteo c on c.negocio_id = r.id;

-- 7.2 ¿Cuántas cuentas tienen datos FUERA del negocio de referencia? (debe dar 0)
with filas as (
    select user_id, negocio_id from public.clientes
    union all
    select user_id, negocio_id from public.productos
    union all
    select user_id, negocio_id from public.ventas
    union all
    select user_id, negocio_id from public.venta_items
    union all
    select user_id, negocio_id from public.cuotas
    union all
    select user_id, negocio_id from public.pagos
    union all
    select user_id, negocio_id from public.cash_closures
),
conteo as (
    select negocio_id, count(*) as filas
      from filas
     where negocio_id is not null
     group by negocio_id
),
referencia as (
    select n.id
      from public.negocios n
      left join conteo c on c.negocio_id = n.id
     order by coalesce(c.filas, 0) desc, n.creado_en, n.id
     limit 1
)
select count(*) as cuentas_con_datos_fuera_del_negocio_de_referencia
  from (
        select f.user_id
          from filas f
         where f.negocio_id is distinct from (select id from referencia)
         group by f.user_id
  ) s;

-- 7.3 Detalle de esas cuentas (debe salir vacío si todo está en un negocio).
with filas as (
    select user_id, negocio_id from public.clientes
    union all
    select user_id, negocio_id from public.productos
    union all
    select user_id, negocio_id from public.ventas
    union all
    select user_id, negocio_id from public.venta_items
    union all
    select user_id, negocio_id from public.cuotas
    union all
    select user_id, negocio_id from public.pagos
    union all
    select user_id, negocio_id from public.cash_closures
),
conteo as (
    select negocio_id, count(*) as filas
      from filas
     where negocio_id is not null
     group by negocio_id
),
referencia as (
    select n.id
      from public.negocios n
      left join conteo c on c.negocio_id = n.id
     order by coalesce(c.filas, 0) desc, n.creado_en, n.id
     limit 1
)
select u.email   as cuenta,
       f.user_id as dueno_id,
       count(*)  as filas_fuera_del_negocio_de_referencia
  from filas f
  join auth.users u on u.id = f.user_id
 where f.negocio_id is distinct from (select id from referencia)
 group by u.email, f.user_id
 order by filas_fuera_del_negocio_de_referencia desc, u.email;

-- 7.4 Veredicto final de consolidación (1 sola fila).
with filas as (
    select negocio_id from public.clientes
    union all select negocio_id from public.productos
    union all select negocio_id from public.ventas
    union all select negocio_id from public.venta_items
    union all select negocio_id from public.cuotas
    union all select negocio_id from public.pagos
    union all select negocio_id from public.cash_closures
),
conteo as (
    select negocio_id, count(*) as filas
      from filas
     where negocio_id is not null
     group by negocio_id
),
referencia as (
    select n.id, n.nombre_negocio
      from public.negocios n
      left join conteo c on c.negocio_id = n.id
     order by coalesce(c.filas, 0) desc, n.creado_en, n.id
     limit 1
),
resumen as (
    select count(distinct negocio_id) as negocios
      from filas
     where negocio_id is not null
)
select r.negocios as negocios_con_datos,
       (select nombre_negocio from referencia) as negocio_de_referencia,
       case
           when r.negocios = 0
               then 'SIN DATOS: la base está vacía (el negocio lo crea la app al primer ingreso)'
           when r.negocios = 1
               then 'OK: todos los datos quedaron en un solo negocio'
           else 'ATENCIÓN: hay datos repartidos en ' || r.negocios ||
                ' negocios. El de referencia (con más filas) es «' ||
                coalesce((select nombre_negocio from referencia), '(sin datos)') ||
                '». Si querés consolidar todo en un solo negocio, volvé a correr la migración con v_email_dueno configurado.'
       end as veredicto
  from resumen r;

-- ----------------------------------------------------------------------------
-- 8. Índices por negocio_id (para consultas rápidas)
-- ----------------------------------------------------------------------------
select tablename, indexname
  from pg_indexes
 where schemaname = 'public'
   and tablename in ('clientes', 'productos', 'ventas', 'venta_items',
                     'cuotas', 'pagos', 'cash_closures', 'miembros_negocio')
   and indexdef like '%negocio_id%'
 order by tablename, indexname;

-- ----------------------------------------------------------------------------
-- 9. Políticas RLS: matriz real (tabla, política, comando, roles, condición).
--    NO debe aparecer ninguna política terminada en `_own` (las viejas).
-- ----------------------------------------------------------------------------
select tablename,
       policyname,
       cmd,
       roles,
       qual,
       with_check
  from pg_policies
 where schemaname = 'public'
   and tablename in (
        'negocios', 'miembros_negocio',
        'clientes', 'productos', 'ventas', 'venta_items',
        'cuotas', 'pagos', 'cash_closures'
   )
 order by tablename, policyname;

-- Restos de políticas viejas (debe dar 0) y duplicados (debe dar 0).
select count(*) as politicas_viejas_own_que_sobreviven
  from pg_policies
 where schemaname = 'public'
   and tablename in ('clientes', 'productos', 'ventas', 'venta_items',
                     'cuotas', 'pagos', 'cash_closures')
   and right(policyname, 4) = '_own';

select count(*) as politicas_duplicadas
  from (
      select tablename, policyname
        from pg_policies
       where schemaname = 'public'
       group by tablename, policyname
      having count(*) > 1
  ) d;

-- Políticas del panel de superadmin y de profiles (deben seguir existiendo:
-- usuarios = 4, apps = 4, audit_log = 2, profiles = 3).
select tablename, count(*) as politicas
  from pg_policies
 where schemaname = 'public'
   and tablename in ('usuarios', 'apps', 'audit_log', 'profiles', 'impersonaciones')
 group by tablename
 order by tablename;

-- ----------------------------------------------------------------------------
-- 10. Datos de auditoría que NO se deben haber tocado (solo conteo)
-- ----------------------------------------------------------------------------
select (select count(*) from public.usuarios)     as usuarios,
       (select count(*) from public.apps)         as apps,
       (select count(*) from public.audit_log)    as audit_log,
       (select count(*) from public.impersonaciones) as impersonaciones;

-- ----------------------------------------------------------------------------
-- 11. ¿La sesión actual es superadmin? (informativo)
-- ----------------------------------------------------------------------------
select auth.uid() as usuario_actual,
       public.es_superadmin() as es_superadmin;
