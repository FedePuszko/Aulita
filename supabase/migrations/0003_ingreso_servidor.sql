-- Apoyo para la función de ingreso del servidor (supabase/functions/ingreso).
-- Se aplica DESPUÉS de 0001 y 0002. Todo lo nuevo es solo para service_role.
begin;

-- Límite de pedidos por dirección IP. Nunca se guarda la IP: llega ya convertida en un hash.
create table priv.pedidos_ip (
  hash text not null,
  accion text not null,
  ventana_inicio timestamptz not null default now(),
  cuenta int not null default 0,
  primary key (hash, accion)
);

-- true = el pedido puede seguir; false = se pasó del límite en la ventana (ventana fija).
create function public.srv_limite_ip(p_hash text, p_accion text, p_max int, p_ventana_seg int) returns boolean
language plpgsql security definer set search_path='' as $$
declare n int;
begin
  if p_hash is null or length(p_hash) not between 16 and 128 or p_accion is null or length(p_accion) > 30
     or p_max is null or p_max < 1 or p_ventana_seg is null or p_ventana_seg not between 1 and 86400
  then raise exception 'Parámetros inválidos'; end if;
  if random() < 0.02 then   -- limpieza ocasional
    delete from priv.pedidos_ip where ventana_inicio < now() - interval '1 day';
  end if;
  insert into priv.pedidos_ip as t (hash, accion, ventana_inicio, cuenta) values (p_hash, p_accion, now(), 1)
  on conflict (hash, accion) do update set
    cuenta = case when t.ventana_inicio < now() - make_interval(secs => p_ventana_seg) then 1 else t.cuenta + 1 end,
    ventana_inicio = case when t.ventana_inicio < now() - make_interval(secs => p_ventana_seg) then now() else t.ventana_inicio end
  returning t.cuenta into n;
  return n <= p_max;
end $$;

-- ¿Tiene un PIN temporal vigente (tiene que elegir uno propio)?
create function public.srv_estado_acceso(p_usuario uuid) returns boolean
language sql stable security definer set search_path='' as $$
  select exists (select 1 from priv.accesos where estudiante_id = p_usuario and pin_temporal_vence > now()) $$;

-- Cierra todas las sesiones abiertas de un usuario (al reiniciar o cambiar el PIN).
create function public.srv_cerrar_sesiones(p_usuario uuid) returns void
language sql security definer set search_path='' as $$
  delete from auth.sessions where user_id = p_usuario $$;

-- Permisos: en Supabase las funciones nuevas nacen ejecutables por todos, así que se quita y se da lo justo.
revoke all on priv.pedidos_ip from public, anon, authenticated;
revoke execute on function public.srv_limite_ip(text,text,int,int), public.srv_estado_acceso(uuid),
  public.srv_cerrar_sesiones(uuid) from public, anon, authenticated;
grant execute on function public.srv_limite_ip(text,text,int,int), public.srv_estado_acceso(uuid),
  public.srv_cerrar_sesiones(uuid) to service_role;

commit;
