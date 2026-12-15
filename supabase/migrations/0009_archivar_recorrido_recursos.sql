-- Pendientes de la etapa 1 y etapa 3:
--  · archivar materias y tareas publicadas, registrar quién abre una entrega, elegir docente de una materia;
--  · recorrido (unidades con subtemas y fechas), autoevaluación 1 a 5 con subtemas a repasar, y recursos en 5 categorías.
-- Se aplica DESPUÉS de 0001 a 0008.
begin;

-- ───────── Archivar ─────────
alter table public.materias add column archivada boolean not null default false;
alter table public.tareas add column archivada boolean not null default false;
alter table priv.auditoria add column detalle text;

create function public.archivar_materia(p_materia uuid, p_archivar boolean) returns void
language plpgsql security definer set search_path='' as $$
begin
  if not exists (select 1 from public.materias where id = p_materia and priv.profe_de_curso(curso_id)) then raise exception 'Sin permiso'; end if;
  update public.materias set archivada = coalesce(p_archivar,false) where id = p_materia;
  insert into priv.auditoria(actor,accion,objeto) values (auth.uid(), case when p_archivar then 'materia_archivada' else 'materia_restaurada' end, p_materia);
end $$;
create function public.archivar_tarea(p_tarea uuid, p_archivar boolean) returns void
language plpgsql security definer set search_path='' as $$
declare t public.tareas;
begin
  select * into t from public.tareas where id = p_tarea;
  if t.id is null or not priv.profe_de_materia(t.materia_id) then raise exception 'Sin permiso'; end if;
  if t.estado <> 'publicada' then raise exception 'Solo se archivan tareas publicadas (un borrador se elimina)'; end if;
  update public.tareas set archivada = coalesce(p_archivar,false) where id = p_tarea;
  insert into priv.auditoria(actor,accion,objeto) values (auth.uid(), case when p_archivar then 'tarea_archivada' else 'tarea_restaurada' end, p_tarea);
end $$;

-- Una tarea archivada no se ve ni se entrega; una materia archivada no recibe tareas nuevas.
create or replace function priv.ve_tarea(t uuid) returns boolean language sql stable security definer set search_path='' as $$
  select exists (select 1 from public.tareas where id = t
    and (priv.profe_de_materia(materia_id) or (estado = 'publicada' and not archivada and priv.alumno_de_materia(materia_id)))) $$;
drop policy ver on public.tareas;
create policy ver on public.tareas for select to authenticated
  using (priv.profe_de_materia(materia_id) or (estado = 'publicada' and not archivada and priv.alumno_de_materia(materia_id)));
create function priv.materia_activa() returns trigger language plpgsql security definer set search_path='' as $$
begin
  if exists (select 1 from public.materias where id = new.materia_id and archivada) then raise exception 'La materia está archivada'; end if;
  return new;
end $$;
create trigger tareas_materia_activa before insert on public.tareas for each row execute function priv.materia_activa();
create function priv.entrega_no_archivada() returns trigger language plpgsql security definer set search_path='' as $$
begin
  if new.estado = 'entregada' and exists (select 1 from public.tareas where id = new.tarea_id and archivada) then raise exception 'La tarea está archivada'; end if;
  return new;
end $$;
create trigger entregas_no_archivada before insert or update on public.tarea_entregas for each row execute function priv.entrega_no_archivada();
drop policy material_ver on storage.objects;
create policy material_ver on storage.objects for select to authenticated using (
  bucket_id = 'material' and exists (select 1 from public.tareas t
    where t.id::text = (storage.foldername(name))[2] and t.materia_id::text = (storage.foldername(name))[1]
      and (priv.profe_de_materia(t.materia_id) or (t.estado = 'publicada' and not t.archivada and priv.alumno_de_materia(t.materia_id)))));
drop policy entregas_subir_tarea on storage.objects;
create policy entregas_subir_tarea on storage.objects for insert to authenticated with check (
  bucket_id = 'entregas' and priv.mi_curso() is not null
  and (storage.foldername(name))[1] = auth.uid()::text
  and exists (select 1 from public.tareas t where t.id::text = (storage.foldername(name))[2]
              and t.estado = 'publicada' and not t.archivada and priv.alumno_de_materia(t.materia_id))
  and lower(name) ~ '\.(pdf|ino|c|cpp|h|java|py|js|zip)$');

-- ───────── Quién abrió una entrega ─────────
create function public.registrar_apertura(p_ruta text) returns void
language plpgsql security definer set search_path='' as $$
declare partes text[] := string_to_array(p_ruta, '/'); est uuid; tar uuid;
begin
  if p_ruta is null or length(p_ruta) > 300 or array_length(partes,1) <> 3 then raise exception 'Ruta inválida'; end if;
  begin est := partes[1]::uuid; tar := partes[2]::uuid; exception when others then raise exception 'Ruta inválida'; end;
  if not priv.profe_de_tarea(tar) then raise exception 'Sin permiso'; end if;
  insert into priv.auditoria(actor,accion,objeto,detalle) values (auth.uid(),'entrega_abierta',est,left(p_ruta,300));
end $$;

-- ───────── Elegir docente de una materia ─────────
create function public.lista_profes() returns table(id uuid, nombre text)
language sql stable security definer set search_path='' as $$
  select p.id, p.nombre from public.profes p where p.activo and priv.es_profe() order by p.nombre $$;

-- ───────── Recorrido: unidades con subtemas y fechas ─────────
create table public.unidades (
  id uuid primary key default gen_random_uuid(),
  materia_id uuid not null references public.materias on delete cascade,
  orden int not null default 0,
  nombre text not null check (length(trim(nombre)) between 1 and 80),
  fecha_inicio date,
  fecha_fin date,
  check (fecha_fin is null or fecha_inicio is null or fecha_fin >= fecha_inicio)
);
create index on public.unidades (materia_id);
create table public.subtemas (
  id uuid primary key default gen_random_uuid(),
  unidad_id uuid not null references public.unidades on delete cascade,
  orden int not null default 0,
  nombre text not null check (length(trim(nombre)) between 1 and 100)
);
create index on public.subtemas (unidad_id);
create table public.autoevaluaciones (
  unidad_id uuid not null references public.unidades on delete restrict,
  estudiante_id uuid not null references public.estudiantes on delete cascade,
  nivel int not null check (nivel between 1 and 5),
  actualizada_en timestamptz not null default now(),
  primary key (unidad_id, estudiante_id)
);
create table public.repasos (
  subtema_id uuid not null references public.subtemas on delete cascade,
  estudiante_id uuid not null references public.estudiantes on delete cascade,
  primary key (subtema_id, estudiante_id)
);
create table public.recursos (
  id uuid primary key default gen_random_uuid(),
  materia_id uuid not null references public.materias on delete cascade,
  categoria text not null check (categoria in ('material_docente','recomendado','herramienta','sitio','otro')),
  titulo text not null check (length(trim(titulo)) between 1 and 80),
  descripcion text not null default '' check (length(descripcion) <= 300),
  url text check (url is null or (url ~* '^https://[^[:space:]]+$' and length(url) <= 300)),
  creado_en timestamptz not null default now()
);
create index on public.recursos (materia_id);

create function priv.profe_de_unidad(u uuid) returns boolean language sql stable security definer set search_path='' as $$
  select exists (select 1 from public.unidades x where x.id = u and priv.profe_de_materia(x.materia_id)) $$;
create function priv.ve_unidad(u uuid) returns boolean language sql stable security definer set search_path='' as $$
  select exists (select 1 from public.unidades x where x.id = u and (priv.profe_de_materia(x.materia_id) or priv.alumno_de_materia(x.materia_id))) $$;

create function priv.unidad_sin_autoevaluaciones() returns trigger language plpgsql security definer set search_path='' as $$
begin
  if exists (select 1 from public.autoevaluaciones where unidad_id = old.id) then raise exception 'La unidad ya tiene autoevaluaciones: no se puede eliminar'; end if;
  return old;
end $$;
create trigger unidades_sin_autoevaluaciones before delete on public.unidades for each row execute function priv.unidad_sin_autoevaluaciones();
create function priv.max_unidades() returns trigger language plpgsql security definer set search_path='' as $$
begin
  if (select count(*) from public.unidades where materia_id = new.materia_id) >= 40 then raise exception 'Hasta 40 unidades por materia'; end if;
  return new;
end $$;
create function priv.max_subtemas() returns trigger language plpgsql security definer set search_path='' as $$
begin
  if (select count(*) from public.subtemas where unidad_id = new.unidad_id) >= 40 then raise exception 'Hasta 40 subtemas por unidad'; end if;
  return new;
end $$;
create function priv.max_recursos() returns trigger language plpgsql security definer set search_path='' as $$
begin
  if (select count(*) from public.recursos where materia_id = new.materia_id) >= 100 then raise exception 'Hasta 100 recursos por materia'; end if;
  return new;
end $$;
create trigger unidades_max before insert on public.unidades for each row execute function priv.max_unidades();
create trigger subtemas_max before insert on public.subtemas for each row execute function priv.max_subtemas();
create trigger recursos_max before insert on public.recursos for each row execute function priv.max_recursos();

-- El estudiante se autoevalúa cuando el docente ya terminó de dictar la unidad (hay fecha de fin y ya pasó).
create function public.autoevaluar(p_unidad uuid, p_nivel int, p_repasar uuid[] default '{}') returns void
language plpgsql security definer set search_path='' as $$
declare u public.unidades; r uuid[] := coalesce(p_repasar,'{}'::uuid[]);
begin
  select * into u from public.unidades where id = p_unidad;
  if u.id is null or priv.mi_curso() is null or not priv.alumno_de_materia(u.materia_id) then raise exception 'Sin permiso'; end if;
  if p_nivel is null or p_nivel not between 1 and 5 then raise exception 'El nivel va de 1 a 5'; end if;
  if u.fecha_fin is null or u.fecha_fin > priv.hoy() then raise exception 'La unidad todavía no terminó'; end if;
  if array_length(r,1) > 40 or exists (select 1 from unnest(r) s where not exists (select 1 from public.subtemas where id = s and unidad_id = p_unidad))
  then raise exception 'Subtemas inválidos'; end if;
  insert into public.autoevaluaciones(unidad_id,estudiante_id,nivel) values (p_unidad,auth.uid(),p_nivel)
    on conflict (unidad_id,estudiante_id) do update set nivel = excluded.nivel, actualizada_en = now();
  delete from public.repasos where estudiante_id = auth.uid() and subtema_id in (select id from public.subtemas where unidad_id = p_unidad);
  insert into public.repasos(subtema_id,estudiante_id) select distinct s, auth.uid() from unnest(r) s;
end $$;

-- ───────── Permisos ─────────
do $$ declare t text; begin
  foreach t in array array['unidades','subtemas','autoevaluaciones','repasos','recursos'] loop
    execute format('revoke all on public.%I from public, anon, authenticated', t);
    execute format('alter table public.%I enable row level security', t);
    execute format('grant select on public.%I to authenticated', t);
  end loop;
end $$;
grant insert (materia_id, orden, nombre, fecha_inicio, fecha_fin), update (orden, nombre, fecha_inicio, fecha_fin), delete on public.unidades to authenticated;
create policy ver on public.unidades for select to authenticated using (priv.profe_de_materia(materia_id) or priv.alumno_de_materia(materia_id));
create policy crear on public.unidades for insert to authenticated with check (priv.profe_de_materia(materia_id));
create policy editar on public.unidades for update to authenticated using (priv.profe_de_materia(materia_id)) with check (priv.profe_de_materia(materia_id));
create policy borrar on public.unidades for delete to authenticated using (priv.profe_de_materia(materia_id));
grant insert (unidad_id, orden, nombre), update (orden, nombre), delete on public.subtemas to authenticated;
create policy ver on public.subtemas for select to authenticated using (priv.ve_unidad(unidad_id));
create policy crear on public.subtemas for insert to authenticated with check (priv.profe_de_unidad(unidad_id));
create policy editar on public.subtemas for update to authenticated using (priv.profe_de_unidad(unidad_id)) with check (priv.profe_de_unidad(unidad_id));
create policy borrar on public.subtemas for delete to authenticated using (priv.profe_de_unidad(unidad_id));
create policy ver on public.autoevaluaciones for select to authenticated
  using ((estudiante_id = auth.uid() and priv.mi_curso() is not null) or priv.profe_de_unidad(unidad_id));
create policy ver on public.repasos for select to authenticated
  using ((estudiante_id = auth.uid() and priv.mi_curso() is not null)
         or exists (select 1 from public.subtemas s where s.id = subtema_id and priv.profe_de_unidad(s.unidad_id)));
grant insert (materia_id, categoria, titulo, descripcion, url), update (categoria, titulo, descripcion, url), delete on public.recursos to authenticated;
create policy ver on public.recursos for select to authenticated using (priv.profe_de_materia(materia_id) or priv.alumno_de_materia(materia_id));
create policy crear on public.recursos for insert to authenticated with check (priv.profe_de_materia(materia_id));
create policy editar on public.recursos for update to authenticated using (priv.profe_de_materia(materia_id)) with check (priv.profe_de_materia(materia_id));
create policy borrar on public.recursos for delete to authenticated using (priv.profe_de_materia(materia_id));

-- En Supabase las funciones nuevas nacen ejecutables por todos: se quita y se da lo justo.
revoke execute on function priv.profe_de_unidad(uuid), priv.ve_unidad(uuid) from public, anon, authenticated;
grant execute on function priv.profe_de_unidad(uuid), priv.ve_unidad(uuid) to authenticated;
revoke execute on function public.archivar_materia(uuid,boolean), public.archivar_tarea(uuid,boolean), public.registrar_apertura(text),
  public.lista_profes(), public.autoevaluar(uuid,int,uuid[]) from public, anon, authenticated;
grant execute on function public.archivar_materia(uuid,boolean), public.archivar_tarea(uuid,boolean), public.registrar_apertura(text),
  public.lista_profes(), public.autoevaluar(uuid,int,uuid[]) to authenticated;

commit;
