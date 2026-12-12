-- App de rutas de aprendizaje: esquema y permisos del piloto (Supabase / PostgreSQL)
-- Borrador para revisar. Probarlo en un proyecto vacío, nunca directo con datos reales.
begin;

create schema if not exists priv;   -- funciones internas, no expuestas por la API

-- ───────── Tablas ─────────
create table public.profes (
  id uuid primary key references auth.users on delete restrict,
  nombre text not null,
  activo boolean not null default true
);
create table public.rutas (
  id uuid primary key default gen_random_uuid(),
  profe_id uuid not null default auth.uid() references public.profes,
  nombre text not null check (length(trim(nombre)) between 1 and 80),
  publicada boolean not null default false
);
create table public.modulos (
  id uuid primary key default gen_random_uuid(),
  ruta_id uuid not null references public.rutas on delete cascade,
  nombre text not null check (length(trim(nombre)) between 1 and 80),
  orden int not null default 0
);
create table public.desafios (
  id uuid primary key default gen_random_uuid(),
  modulo_id uuid not null references public.modulos on delete cascade,
  nombre text not null check (length(trim(nombre)) between 1 and 80),
  consigna text not null default '' check (length(consigna) <= 4000),
  entrega text not null check (entrega in ('codigo','pdf','clase')),
  orden int not null default 0
);
create table public.logros (
  id uuid primary key default gen_random_uuid(),
  modulo_id uuid references public.modulos on delete cascade,
  desafio_id uuid references public.desafios on delete cascade,
  nombre text not null check (length(trim(nombre)) between 1 and 60),
  xp int not null check (xp between 0 and 1000),   -- el XP sale solo de los logros
  icono text not null default 'estrella' check (icono in ('estrella','polimorfismo','uml','capsula')),
  check (num_nonnulls(modulo_id, desafio_id) = 1)
);
create table public.cursos (
  id uuid primary key default gen_random_uuid(),
  profe_id uuid not null default auth.uid() references public.profes,
  ruta_id uuid not null references public.rutas on delete restrict,
  nombre text not null check (length(trim(nombre)) between 1 and 80)
);
-- Se conservan los códigos viejos: sirven para volver a entrar, no para anotarse.
create table public.codigos_curso (
  codigo text primary key,
  curso_id uuid not null references public.cursos on delete cascade,
  vence_en timestamptz not null
);
-- Del estudiante solo se guarda el apodo. Sin nombre, correo ni fecha de nacimiento.
create table public.estudiantes (
  id uuid primary key references auth.users on delete cascade,
  curso_id uuid not null references public.cursos on delete restrict,
  apodo text not null check (apodo ~ '^[A-Za-z0-9ÁÉÍÓÚÜÑáéíóúüñ_-]{3,20}$'),
  estado text not null default 'pendiente' check (estado in ('pendiente','aprobado','baja'))
);
create unique index apodo_unico_por_curso on public.estudiantes (curso_id, lower(apodo));
create table priv.accesos (
  estudiante_id uuid primary key references public.estudiantes on delete cascade,
  intentos int not null default 0,
  pin_temporal_vence timestamptz   -- con valor: tiene que elegir un PIN propio
);
create table public.entregas (
  id uuid primary key default gen_random_uuid(),
  estudiante_id uuid not null references public.estudiantes on delete cascade,
  desafio_id uuid not null references public.desafios on delete restrict,  -- no se borra lo ya entregado
  estado text not null check (estado in ('en_revision','cambios','validada')),
  unique (estudiante_id, desafio_id)
);
create table public.versiones (
  id uuid primary key default gen_random_uuid(),
  entrega_id uuid not null references public.entregas on delete cascade,
  numero int not null,
  archivo text,          -- ruta en el bucket; null si es "mostrar en clase"
  nombre_archivo text check (length(nombre_archivo) <= 120),
  enviada_en timestamptz not null default now(),
  unique (entrega_id, numero)
);
create table public.revisiones (
  id uuid primary key default gen_random_uuid(),
  version_id uuid not null unique references public.versiones on delete cascade,
  profe_id uuid not null references public.profes,
  resultado text not null check (resultado in ('validada','cambios')),
  devolucion text check (length(devolucion) <= 2000),
  creada_en timestamptz not null default now(),
  check (resultado = 'validada' or length(trim(coalesce(devolucion,''))) > 0)
);
create table public.logros_obtenidos (
  estudiante_id uuid not null references public.estudiantes on delete cascade,
  logro_id uuid not null references public.logros on delete restrict,  -- no se quita lo ganado
  xp_otorgado int not null,   -- queda fijo aunque después cambie el logro
  obtenido_en timestamptz not null default now(),
  visto boolean not null default false,
  primary key (estudiante_id, logro_id)
);
create table priv.auditoria (
  id bigint generated always as identity primary key,
  actor uuid, accion text not null, objeto uuid,
  creado_en timestamptz not null default now()
);

-- ───────── Quién es quién ─────────
-- Profe: activo y con segundo factor (aal2).
create function priv.es_profe() returns boolean language sql stable security definer set search_path='' as $$
  select coalesce(auth.jwt()->>'aal','') = 'aal2'
     and exists (select 1 from public.profes where id = auth.uid() and activo) $$;
-- Curso del estudiante, solo si está aprobado.
create function priv.mi_curso() returns uuid language sql stable security definer set search_path='' as $$
  select e.curso_id from public.estudiantes e join priv.accesos a on a.estudiante_id = e.id
  where e.id = auth.uid() and e.estado = 'aprobado' and a.pin_temporal_vence is null $$;
create function priv.profe_de_curso(c uuid) returns boolean language sql stable security definer set search_path='' as $$
  select priv.es_profe() and exists (select 1 from public.cursos where id = c and profe_id = auth.uid()) $$;
create function priv.profe_de_ruta(r uuid) returns boolean language sql stable security definer set search_path='' as $$
  select priv.es_profe() and exists (select 1 from public.rutas where id = r and profe_id = auth.uid()) $$;
create function priv.profe_de_modulo(m uuid) returns boolean language sql stable security definer set search_path='' as $$
  select exists (select 1 from public.modulos where id = m and priv.profe_de_ruta(ruta_id)) $$;
create function priv.profe_de_alumno(e uuid) returns boolean language sql stable security definer set search_path='' as $$
  select exists (select 1 from public.estudiantes where id = e and priv.profe_de_curso(curso_id)) $$;
create function priv.alumno_ve_ruta(r uuid) returns boolean language sql stable security definer set search_path='' as $$
  select exists (select 1 from public.cursos c join public.rutas t on t.id = c.ruta_id
                 where c.id = priv.mi_curso() and t.id = r and t.publicada) $$;
create function priv.alumno_ve_modulo(m uuid) returns boolean language sql stable security definer set search_path='' as $$
  select exists (select 1 from public.modulos where id = m and priv.alumno_ve_ruta(ruta_id)) $$;
create function priv.ve_entrega(x uuid) returns boolean language sql stable security definer set search_path='' as $$
  select exists (select 1 from public.entregas where id = x
    and ((estudiante_id = auth.uid() and priv.mi_curso() is not null) or priv.profe_de_alumno(estudiante_id))) $$;

-- Una ruta publicada no vuelve a borrador.
create function priv.no_despublicar() returns trigger language plpgsql set search_path='' as $$
begin
  if old.publicada and not new.publicada then raise exception 'Una ruta publicada no vuelve a borrador'; end if;
  return new;
end $$;
create trigger rutas_no_despublicar before update on public.rutas for each row execute function priv.no_despublicar();

-- ───────── Acciones (las únicas formas de cambiar entregas y estudiantes) ─────────
create function public.generar_codigo(p_curso uuid, p_dias int default 7) returns text
language plpgsql security definer set search_path='' as $$
declare v text; h text := upper(replace(gen_random_uuid()::text,'-',''));
begin
  if not priv.profe_de_curso(p_curso) then raise exception 'Sin permiso'; end if;
  if p_dias is null or p_dias not between 1 and 30 then raise exception 'Vencimiento entre 1 y 30 días'; end if;
  update public.codigos_curso set vence_en = now() where curso_id = p_curso and vence_en > now();
  v := substr(h,1,4) || '-' || substr(h,5,4);
  insert into public.codigos_curso values (v, p_curso, now() + make_interval(days => p_dias));
  return v;
end $$;

create function public.cambiar_estado_estudiante(p_estudiante uuid, p_estado text) returns void
language plpgsql security definer set search_path='' as $$
begin
  if not priv.profe_de_alumno(p_estudiante) then raise exception 'Sin permiso'; end if;
  if p_estado is null or p_estado not in ('aprobado','baja') then raise exception 'Estado inválido'; end if;
  update public.estudiantes set estado = p_estado where id = p_estudiante;
  insert into priv.auditoria(actor,accion,objeto) values (auth.uid(), 'estudiante_'||p_estado, p_estudiante);
end $$;

create function public.enviar_entrega(p_desafio uuid, p_archivo text default null, p_nombre text default null) returns uuid
language plpgsql security definer set search_path='' as $$
declare d public.desafios; e public.entregas; v uuid; n int;
begin
  select * into d from public.desafios where id = p_desafio;
  if d.id is null or not priv.alumno_ve_modulo(d.modulo_id) then raise exception 'Sin permiso'; end if;
  if d.entrega = 'clase' then
    if p_archivo is not null then raise exception 'Este desafío se muestra en clase'; end if;
  else
    if p_archivo is null or not starts_with(p_archivo, auth.uid()||'/'||p_desafio||'/')
       or not exists (select 1 from storage.objects where bucket_id='entregas' and name=p_archivo)
    then raise exception 'Archivo inválido'; end if;
    if lower(p_archivo) !~ (case d.entrega when 'pdf' then '\.pdf$' else '\.(ino|c|cpp|h|java|py|js|zip)$' end)
    then raise exception 'Tipo de archivo no permitido'; end if;
  end if;
  insert into public.entregas(estudiante_id,desafio_id,estado) values (auth.uid(),p_desafio,'en_revision')
    on conflict (estudiante_id,desafio_id) do update set estado='en_revision'
      where public.entregas.estado='cambios'
    returning * into e;
  if e.id is null then raise exception 'Ya está en revisión o validada'; end if;
  select coalesce(max(numero),0)+1 into n from public.versiones where entrega_id = e.id;
  insert into public.versiones(entrega_id,numero,archivo,nombre_archivo) values (e.id,n,p_archivo,p_nombre) returning id into v;
  return v;
end $$;

create function public.revisar_entrega(p_version uuid, p_resultado text, p_devolucion text default null) returns void
language plpgsql security definer set search_path='' as $$
declare e public.entregas; d public.desafios; n int;
begin
  select x.* into e from public.entregas x join public.versiones v on v.entrega_id=x.id
    where v.id = p_version for update of x;
  if e.id is null or not priv.profe_de_alumno(e.estudiante_id) then raise exception 'Sin permiso'; end if;
  select numero into n from public.versiones where id = p_version;
  if e.estado <> 'en_revision' or n <> (select max(numero) from public.versiones where entrega_id=e.id)
  then raise exception 'Esa versión ya no está para revisar'; end if;
  insert into public.revisiones(version_id,profe_id,resultado,devolucion)
    values (p_version, auth.uid(), p_resultado, p_devolucion);
  select * into d from public.desafios where id = e.desafio_id;
  update public.entregas set estado = p_resultado where id = e.id;
  if p_resultado = 'validada' then
    insert into public.logros_obtenidos(estudiante_id,logro_id,xp_otorgado)
    select e.estudiante_id, l.id, l.xp from public.logros l
    where l.desafio_id = d.id
       or (l.modulo_id = d.modulo_id and not exists (
             select 1 from public.desafios o where o.modulo_id = d.modulo_id and not exists (
               select 1 from public.entregas y where y.desafio_id=o.id
                 and y.estudiante_id=e.estudiante_id and y.estado='validada')))
    on conflict do nothing;
  end if;
  insert into priv.auditoria(actor,accion,objeto) values (auth.uid(), 'revision_'||p_resultado, p_version);
end $$;

create function public.marcar_logro_visto(p_logro uuid) returns void
language sql security definer set search_path='' as $$
  update public.logros_obtenidos set visto = true
  where logro_id = p_logro and estudiante_id = auth.uid() and priv.mi_curso() is not null $$;

-- Solo para el servidor (service_role): alta e ingreso de estudiantes, y reasignación de profes.
create function public.srv_anotar(p_usuario uuid, p_codigo text, p_apodo text) returns void
language plpgsql security definer set search_path='' as $$
declare c uuid;
begin
  select curso_id into c from public.codigos_curso where codigo = upper(p_codigo) and vence_en > now();
  if c is null then raise exception 'Código inválido o vencido'; end if;
  insert into public.estudiantes(id,curso_id,apodo) values (p_usuario,c,p_apodo);
  insert into priv.accesos(estudiante_id) values (p_usuario);
end $$;
-- Cuenta el intento ANTES de probar el PIN, así no se saltea con pedidos en paralelo.
create function public.srv_iniciar_ingreso(p_codigo text, p_apodo text) returns uuid
language sql security definer set search_path='' as $$
  update priv.accesos a set intentos = intentos + 1
  from public.estudiantes e join public.codigos_curso k on k.curso_id = e.curso_id
  where a.estudiante_id = e.id and k.codigo = upper(p_codigo) and lower(e.apodo) = lower(p_apodo)
    and e.estado <> 'baja' and a.intentos < 5
    and (a.pin_temporal_vence is null or a.pin_temporal_vence > now())
  returning a.estudiante_id $$;
create function public.srv_ingreso_correcto(p_usuario uuid) returns void
language sql security definer set search_path='' as $$
  update priv.accesos set intentos = 0 where estudiante_id = p_usuario $$;
create function public.desbloquear_ingreso(p_estudiante uuid) returns void
language plpgsql security definer set search_path='' as $$
begin
  if not priv.profe_de_alumno(p_estudiante) then raise exception 'Sin permiso'; end if;
  update priv.accesos set intentos = 0 where estudiante_id = p_estudiante;
  insert into priv.auditoria(actor,accion,objeto) values (auth.uid(),'desbloqueo',p_estudiante);
end $$;
-- Reinicio de PIN. El profe lo autoriza con esta función (con su sesión); recién entonces
-- el servidor genera el PIN temporal y cambia la contraseña.
create function public.autorizar_pin_nuevo(p_estudiante uuid) returns void
language plpgsql security definer set search_path='' as $$
begin
  if not priv.profe_de_alumno(p_estudiante) then raise exception 'Sin permiso'; end if;
  update priv.accesos set intentos = 0, pin_temporal_vence = now() + interval '24 hours'
    where estudiante_id = p_estudiante;
  insert into priv.auditoria(actor,accion,objeto) values (auth.uid(),'pin_nuevo',p_estudiante);
end $$;
create function public.srv_pin_elegido(p_usuario uuid) returns void
language plpgsql security definer set search_path='' as $$
begin
  update priv.accesos set pin_temporal_vence = null
    where estudiante_id = p_usuario and pin_temporal_vence > now();
  if not found then raise exception 'No hay un PIN temporal vigente'; end if;
end $$;
create function public.srv_reasignar_profe(p_de uuid, p_a uuid) returns void
language plpgsql security definer set search_path='' as $$
begin
  if not exists (select 1 from public.profes where id=p_a and activo) then raise exception 'Destino inválido'; end if;
  update public.rutas  set profe_id = p_a where profe_id = p_de;  -- las rutas pasan con los cursos
  update public.cursos set profe_id = p_a where profe_id = p_de;
  update public.profes set activo = false where id = p_de;
  insert into priv.auditoria(actor,accion,objeto) values (p_a,'reasignacion',p_de);
end $$;

-- ───────── Permisos: primero se quita todo, después se da lo justo ─────────
revoke all on all tables in schema public, priv from public, anon, authenticated;
revoke execute on all functions in schema public, priv from public, anon, authenticated;

do $$ declare t text; begin
  foreach t in array array['profes','rutas','modulos','desafios','logros','cursos','codigos_curso',
                           'estudiantes','entregas','versiones','revisiones','logros_obtenidos'] loop
    execute format('alter table public.%I enable row level security', t);
    execute format('grant select on public.%I to authenticated', t);
  end loop;
end $$;

grant insert (nombre), update (nombre, publicada), delete on public.rutas to authenticated;
grant insert (ruta_id, nombre, orden), update (nombre, orden), delete on public.modulos to authenticated;
grant insert (modulo_id, nombre, consigna, entrega, orden),
      update (nombre, consigna, entrega, orden), delete on public.desafios to authenticated;
grant insert (modulo_id, desafio_id, nombre, xp, icono), update (nombre, xp, icono), delete on public.logros to authenticated;
grant insert (ruta_id, nombre), update (nombre) on public.cursos to authenticated;

create policy ver on public.profes for select to authenticated using (id = auth.uid());

create policy ver on public.rutas for select to authenticated
  using ((profe_id = auth.uid() and priv.es_profe()) or priv.alumno_ve_ruta(id));
create policy crear on public.rutas for insert to authenticated with check (profe_id = auth.uid() and priv.es_profe());
create policy editar on public.rutas for update to authenticated using (profe_id = auth.uid() and priv.es_profe());
create policy borrar on public.rutas for delete to authenticated using (profe_id = auth.uid() and priv.es_profe());

create policy ver on public.modulos for select to authenticated using (priv.profe_de_ruta(ruta_id) or priv.alumno_ve_ruta(ruta_id));
create policy docente on public.modulos for all to authenticated
  using (priv.profe_de_ruta(ruta_id)) with check (priv.profe_de_ruta(ruta_id));

create policy ver on public.desafios for select to authenticated using (priv.profe_de_modulo(modulo_id) or priv.alumno_ve_modulo(modulo_id));
create policy docente on public.desafios for all to authenticated
  using (priv.profe_de_modulo(modulo_id)) with check (priv.profe_de_modulo(modulo_id));

create policy ver on public.logros for select to authenticated using (
  priv.profe_de_modulo(coalesce(modulo_id, (select d.modulo_id from public.desafios d where d.id = desafio_id)))
  or priv.alumno_ve_modulo(coalesce(modulo_id, (select d.modulo_id from public.desafios d where d.id = desafio_id))));
create policy docente on public.logros for all to authenticated
  using (priv.profe_de_modulo(coalesce(modulo_id, (select d.modulo_id from public.desafios d where d.id = desafio_id))))
  with check (priv.profe_de_modulo(coalesce(modulo_id, (select d.modulo_id from public.desafios d where d.id = desafio_id))));

create policy ver on public.cursos for select to authenticated
  using ((profe_id = auth.uid() and priv.es_profe()) or id = priv.mi_curso());
create policy crear on public.cursos for insert to authenticated with check (
  profe_id = auth.uid() and priv.profe_de_ruta(ruta_id)
  and exists (select 1 from public.rutas r where r.id = ruta_id and r.publicada));
create policy editar on public.cursos for update to authenticated using (profe_id = auth.uid() and priv.es_profe());

create policy ver on public.codigos_curso for select to authenticated using (priv.profe_de_curso(curso_id));
create policy ver on public.estudiantes for select to authenticated using (id = auth.uid() or priv.profe_de_curso(curso_id));
create policy ver on public.entregas for select to authenticated using (priv.ve_entrega(id));
create policy ver on public.versiones for select to authenticated using (priv.ve_entrega(entrega_id));
create policy ver on public.revisiones for select to authenticated using (
  exists (select 1 from public.versiones v where v.id = version_id));   -- hereda la regla de versiones
create policy ver on public.logros_obtenidos for select to authenticated using (
  (estudiante_id = auth.uid() and priv.mi_curso() is not null) or priv.profe_de_alumno(estudiante_id));

grant usage on schema priv to authenticated;
grant execute on function priv.es_profe(), priv.mi_curso(), priv.profe_de_curso(uuid), priv.profe_de_ruta(uuid),
  priv.profe_de_modulo(uuid), priv.profe_de_alumno(uuid), priv.alumno_ve_ruta(uuid), priv.alumno_ve_modulo(uuid),
  priv.ve_entrega(uuid) to authenticated;
grant execute on function public.generar_codigo(uuid,int), public.cambiar_estado_estudiante(uuid,text),
  public.enviar_entrega(uuid,text,text), public.revisar_entrega(uuid,text,text),
  public.marcar_logro_visto(uuid), public.desbloquear_ingreso(uuid), public.autorizar_pin_nuevo(uuid) to authenticated;
grant execute on function public.srv_anotar(uuid,text,text), public.srv_iniciar_ingreso(text,text),
  public.srv_ingreso_correcto(uuid), public.srv_pin_elegido(uuid), public.srv_reasignar_profe(uuid,uuid) to service_role;

-- ───────── Archivos: bucket privado, 10 MB ─────────
insert into storage.buckets (id, name, public, file_size_limit) values ('entregas','entregas',false,10485760);

create policy entregas_subir on storage.objects for insert to authenticated with check (
  bucket_id = 'entregas' and priv.mi_curso() is not null
  and (storage.foldername(name))[1] = auth.uid()::text
  and exists (select 1 from public.desafios d where d.id::text = (storage.foldername(name))[2]
              and priv.alumno_ve_modulo(d.modulo_id))
  and lower(name) ~ '\.(pdf|ino|c|cpp|h|java|py|js|zip)$');
create policy entregas_ver on storage.objects for select to authenticated using (
  bucket_id = 'entregas' and (
    ((storage.foldername(name))[1] = auth.uid()::text and priv.mi_curso() is not null)
    or exists (select 1 from public.estudiantes e where e.id::text = (storage.foldername(name))[1]
               and priv.profe_de_curso(e.curso_id))));
-- Sin políticas de modificar ni borrar: lo enviado no se pisa.

commit;
