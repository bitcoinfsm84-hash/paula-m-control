-- ============================================================================
-- 102_seed_catalogo.sql — VERIFICA EL SEED DE 20 PRODUCTOS
-- ============================================================================
-- Requiere: Fases 1..10.1 + 86_seed_productos_catalogo.sql.
-- Comprueba el dataset y que la RPC pública oculte el producto con stock 0.
-- ============================================================================

set client_min_messages = notice;

create table if not exists pg_temp.seed_checks (
    orden   serial primary key,
    mensaje text not null
);

create or replace function pg_temp.seed_ok(p_ok boolean, p_mensaje text)
returns void
language plpgsql
as $fn$
begin
    if p_ok is not true then
        raise exception 'FALLÓ la verificación: %', p_mensaje;
    end if;
    insert into pg_temp.seed_checks (mensaje) values (p_mensaje);
    raise notice 'OK: %', p_mensaje;
end;
$fn$;

do $t$
declare
    v_cat  jsonb;
    v_c    bigint;
    v_ids  text;
begin
    select count(*) into v_c
      from public.productos
     where id::text like 'e0000000-0000-4000-8000-%';
    perform pg_temp.seed_ok(v_c = 21, 'el seed tiene 21 productos');

    select count(*) into v_c
      from public.productos
     where id::text like 'e0000000-0000-4000-8000-%'
       and stock_actual > 0;
    perform pg_temp.seed_ok(v_c = 20, '20 productos tienen stock > 0');

    select count(*) into v_c
      from public.productos
     where id::text like 'e0000000-0000-4000-8000-%'
       and stock_actual = 0;
    perform pg_temp.seed_ok(v_c = 1, '1 producto tiene stock 0');

    select count(distinct categoria) into v_c
      from public.productos
     where id::text like 'e0000000-0000-4000-8000-%';
    perform pg_temp.seed_ok(v_c >= 5, 'el seed cubre al menos 5 categorías');

    select count(distinct codigo) into v_c
      from public.productos
     where id::text like 'e0000000-0000-4000-8000-%';
    perform pg_temp.seed_ok(v_c = 21, 'los 21 SKU del seed son únicos');

    select count(*) into v_c
      from public.productos
     where id::text like 'e0000000-0000-4000-8000-%'
       and imagen_url like 'https://images.unsplash.com/photo-%?auto=format&fit=crop&w=800&h=1000&q=80';
    perform pg_temp.seed_ok(v_c = 21, 'todos usan fotos Unsplash verticales 800x1000');

    execute 'set local role anon';
    perform set_config('request.jwt.claims', '{"role":"anon"}', true);
    execute 'select public.catalogo_publico(''paula-m-control'')' into v_cat;
    execute 'reset role';
    perform set_config('request.jwt.claims', '{}', true);

    perform pg_temp.seed_ok(v_cat is not null, 'el catálogo público responde');

    select count(*) into v_c
      from jsonb_array_elements(v_cat->'productos') p
     where p->>'id' like 'e0000000-0000-4000-8000-%';
    perform pg_temp.seed_ok(v_c = 20, 'el catálogo público lista los 20 visibles');

    perform pg_temp.seed_ok(
        position('e0000000-0000-4000-8000-000000000021' in v_cat::text) = 0,
        'el producto agotado del seed NO aparece en el catálogo');

    select count(*) into v_c
      from jsonb_array_elements(v_cat->'productos') p
     where p->>'id' = 'e0000000-0000-4000-8000-000000000002'
       and p->>'codigo' = 'COU-ROP-002'
       and p->>'categoria' = 'Ropa';
    perform pg_temp.seed_ok(v_c = 1, 'un producto del seed conserva SKU y categoría');

    select count(*) into v_c
      from jsonb_array_elements(v_cat->'productos') p
     where (p->>'stock_actual')::int <= 0;
    perform pg_temp.seed_ok(v_c = 0, 'el catálogo no devuelve stock 0');

    select count(*) into v_c from pg_temp.seed_checks;
    raise notice 'SEED CATÁLOGO: % verificaciones aprobadas', v_c;
    raise notice 'TODO OK — seed de catálogo verificado (% aserciones)', v_c;
end;
$t$;

select 'SEED CATÁLOGO: ' || count(*) || ' verificaciones aprobadas' as resumen
  from pg_temp.seed_checks;

select 'TODO OK — seed de catálogo verificado' as resultado;