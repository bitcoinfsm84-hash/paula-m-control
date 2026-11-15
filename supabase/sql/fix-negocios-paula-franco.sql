-- ============================================================================
-- FIX PUNTUAL — SEPARACIÓN FRANCO / PAULA
-- ============================================================================
-- Objetivo:
--   1. Quitar a paulamirandaok@gmail.com del negocio cuyo dueño es
--      francofsm84@gmail.com.
--   2. Si Paula no tiene ningún negocio como dueña, crear "Boutique de Paula"
--      vacío (0 clientes y 0 productos).
--
-- Seguridad:
--   * Sólo usa estos dos correos exactos.
--   * Falla si alguno no existe o si el dueño tiene más de un negocio
--     (para no borrar membresías del negocio equivocado).
--   * Es idempotente: una segunda ejecución no borra ni duplica nada.
--   * NO toca clientes, productos, ventas ni pagos.
--
-- Ejecutar en el SQL Editor de Supabase, revisando el resultado final.
-- ============================================================================

begin;

do $fix$
declare
    v_franco_id       uuid;
    v_paula_id        uuid;
    v_franco_count    int;
    v_negocio_franco  uuid;
    v_negocio_paula   uuid;
    v_miembro_paula   int;
begin
    -- Serializa ejecuciones concurrentes de este mismo fix.
    perform pg_advisory_xact_lock(hashtext('gadus-fix-franco-paula'));

    -- 1. Resolver las dos cuentas por email exacto (case-insensitive).
    select id
      into v_franco_id
      from auth.users
     where lower(btrim(email)) = 'francofsm84@gmail.com'
     order by id
     limit 1;

    select count(*)
      into v_franco_count
      from auth.users
     where lower(btrim(email)) = 'francofsm84@gmail.com';

    if v_franco_count <> 1 then
        raise exception 'Se esperaba una cuenta para francofsm84@gmail.com y se encontraron %.',
            v_franco_count;
    end if;

    select id
      into v_paula_id
      from auth.users
     where lower(btrim(email)) = 'paulamirandaok@gmail.com'
     order by id
     limit 1;

    select count(*)
      into v_franco_count
      from auth.users
     where lower(btrim(email)) = 'paulamirandaok@gmail.com';

    if v_franco_count <> 1 then
        raise exception 'Se esperaba una cuenta para paulamirandaok@gmail.com y se encontraron %.',
            v_franco_count;
    end if;

    -- 2. Resolver el negocio de Franco. Si tiene más de uno, no adivinamos.
    select id
      into v_negocio_franco
      from public.negocios
     where dueno_id = v_franco_id
     order by creado_en, id
     limit 1;

    select count(*)
      into v_franco_count
      from public.negocios
     where dueno_id = v_franco_id;

    if v_franco_count = 0 then
        raise exception 'francofsm84@gmail.com no tiene ningún negocio como dueño.';
    end if;
    if v_franco_count > 1 then
        raise exception 'francofsm84@gmail.com tiene % negocios como dueño; revisar manualmente antes de borrar.',
            v_franco_count;
    end if;

    -- 3. Quitar SÓLO la membresía de Paula en ese negocio.
    delete from public.miembros_negocio
     where negocio_id = v_negocio_franco
       and usuario_id = v_paula_id;

    get diagnostics v_miembro_paula = row_count;
    raise notice 'Membresías de Paula eliminadas del negocio de Franco: %', v_miembro_paula;

    -- 4. ¿Paula ya tiene un negocio como dueña?
    select id
      into v_negocio_paula
      from public.negocios
     where dueno_id = v_paula_id
     order by creado_en, id
     limit 1;

    if v_negocio_paula is null then
        insert into public.negocios (nombre_negocio, dueno_id)
        values ('Boutique de Paula', v_paula_id)
        returning id into v_negocio_paula;

        -- El trigger trg_mt_negocio_alta_dueno debería crear la membresía.
        -- Lo verificamos y, si el trigger no está aplicado, la creamos.
        select count(*)
          into v_miembro_paula
          from public.miembros_negocio
         where negocio_id = v_negocio_paula
           and usuario_id = v_paula_id
           and rol = 'admin'
           and activo = true;

        if v_miembro_paula = 0 then
            insert into public.miembros_negocio (negocio_id, usuario_id, rol, activo)
            values (v_negocio_paula, v_paula_id, 'admin', true)
            on conflict (negocio_id, usuario_id)
            do update set rol = 'admin', activo = true;
        end if;

        raise notice 'Negocio creado para Paula: % (Boutique de Paula)', v_negocio_paula;
    else
        raise notice 'Paula ya tenía negocio como dueña: % (no se creó otro)', v_negocio_paula;
    end if;

    raise notice 'Fix aplicado. Franco=% Paula=% negocioFranco=% negocioPaula=%',
        v_franco_id, v_paula_id, v_negocio_franco, v_negocio_paula;
end;
$fix$;

commit;

-- Diagnóstico final: no debe quedar Paula en el negocio de Franco y debe haber
-- un negocio propio de Paula (posiblemente con 0 clientes/productos).
select
    n.id                         as negocio_id,
    n.nombre_negocio,
    u.email                      as dueno_email,
    (select count(*) from public.clientes c where c.negocio_id = n.id) as clientes,
    (select count(*) from public.productos p where p.negocio_id = n.id) as productos
from public.negocios n
join auth.users u on u.id = n.dueno_id
where lower(btrim(u.email)) in (
    'francofsm84@gmail.com',
    'paulamirandaok@gmail.com'
)
order by u.email, n.creado_en;

select
    m.negocio_id,
    u.email,
    m.rol,
    m.activo,
    (m.usuario_id = n.dueno_id) as es_dueno
from public.miembros_negocio m
join auth.users u on u.id = m.usuario_id
join public.negocios n on n.id = m.negocio_id
where lower(btrim(u.email)) in (
    'francofsm84@gmail.com',
    'paulamirandaok@gmail.com'
)
order by u.email, m.negocio_id;
