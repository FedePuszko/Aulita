-- Etapa 2: calendario y asistencias.
-- Días sin clase (por curso), asistencias P/A/T/J (por materia y estudiante) y avisos de falta o llegada tarde.
begin;

-- "Hoy" en Argentina, para que de noche no cuente como mañana.
create function priv.hoy() returns date language sql stable set search_path='' as $$
  select (now() at time zone 'America/Argentina/Buenos_Aires')::date $$;

create table public.dias_sin_clase (
  curso_id uuid not null references public.cursos on delete cascade,
  fecha date not null,
  motivo text not null check (length(trim(motivo)) between 1 and 80),
  creado_por uuid references public.profes,
  primary key (curso_id, fecha)
);
create table public.asistencias (
  materia_id uuid not null references public.materias on delete cascade,
  estudiante_id uuid not null references public.estudiantes on delete cascade,
  fecha date not null,
  estado text not null check (estado in ('P','A','T','J')),
  marcado_por uuid references public.profes,
  actualizado_en timestamptz not null default now(),
  primary key (materia_id, estudiante_id, fecha)
);
create index on public.asistencias (estudiante_id, fecha);
create table public.avisos_asistencia (
  materia_id uuid not null references public.materias on delete cascade,
  estudiante_id uuid not null references public.estudiantes on delete cascade,
  fecha date not null,
  tipo text not null check (tipo in ('falta','tarde')),
  creado_en timestamptz not null default now(),
  visto boolean not null default false,
  primary key (materia_id, estudiante_id, fecha)
);

-- Días sin clase: los marca el docente dueño del curso (afectan a todo el curso).
create function public.marcar_dia_sin_clase(p_curso uuid, p_fecha date, p_motivo text) returns void
language plpgsql security definer set search_path='' as $$
begin
  if not priv.profe_de_curso(p_curso) then raise exception 'Sin permiso'; end if;
  if p_fecha is null then raise exception 'Fecha inválida'; end if;
  if p_motivo is null or length(trim(p_motivo)) not between 1 and 80 then raise exception 'El motivo va de 1 a 80 caracteres'; end if;
  insert into public.dias_sin_clase(curso_id,fecha,motivo,creado_por) values (p_curso,p_fecha,trim(p_motivo),auth.uid())
    on conflict (curso_id,fecha) do update set motivo = excluded.motivo, creado_por = excluded.creado_por;
  insert into priv.auditoria(actor,accion,objeto) values (auth.uid(),'dia_sin_clase',p_curso);
end $$;
create function public.quitar_dia_sin_clase(p_curso uuid, p_fecha date) returns void
language plpgsql security definer set search_path='' as $$
begin
  if not priv.profe_de_curso(p_curso) then raise exception 'Sin permiso'; end if;
  delete from public.dias_sin_clase where curso_id = p_curso and fecha = p_fecha;
  insert into priv.auditoria(actor,accion,objeto) values (auth.uid(),'dia_con_clase',p_curso);
end $$;

-- Asistencia: la marca el profe de la materia (no se marca el futuro ni un día sin clase).
create function public.marcar_asistencia(p_materia uuid, p_estudiante uuid, p_fecha date, p_estado text) returns void
language plpgsql security definer set search_path='' as $$
declare c uuid;
begin
  if not priv.profe_de_materia(p_materia) then raise exception 'Sin permiso'; end if;
  select curso_id into c from public.materias where id = p_materia;
  if not exists (select 1 from public.estudiantes where id = p_estudiante and curso_id = c and estado = 'aprobado')
  then raise exception 'Ese estudiante no es de esta materia'; end if;
  if p_estado is null or p_estado not in ('P','A','T','J') then raise exception 'Estado inválido'; end if;
  if p_fecha is null or p_fecha > priv.hoy() then raise exception 'No se puede marcar un día que todavía no llegó'; end if;
  if p_fecha < priv.hoy() - 365 then raise exception 'Fecha demasiado antigua'; end if;
  if exists (select 1 from public.dias_sin_clase where curso_id = c and fecha = p_fecha) then raise exception 'Ese día no hay clase'; end if;
  insert into public.asistencias(materia_id,estudiante_id,fecha,estado,marcado_por) values (p_materia,p_estudiante,p_fecha,p_estado,auth.uid())
    on conflict (materia_id,estudiante_id,fecha) do update set estado = excluded.estado, marcado_por = excluded.marcado_por, actualizado_en = now();
  update public.avisos_asistencia set visto = true where materia_id = p_materia and estudiante_id = p_estudiante and fecha = p_fecha;
  insert into priv.auditoria(actor,accion,objeto) values (auth.uid(),'asistencia',p_estudiante);
end $$;
create function public.borrar_asistencia(p_materia uuid, p_estudiante uuid, p_fecha date) returns void
language plpgsql security definer set search_path='' as $$
begin
  if not priv.profe_de_materia(p_materia) then raise exception 'Sin permiso'; end if;
  delete from public.asistencias where materia_id = p_materia and estudiante_id = p_estudiante and fecha = p_fecha;
  insert into priv.auditoria(actor,accion,objeto) values (auth.uid(),'asistencia_borrada',p_estudiante);
end $$;

-- Aviso del estudiante: falta o llegada tarde, desde hoy hasta 14 días adelante.
create function public.avisar_asistencia(p_materia uuid, p_fecha date, p_tipo text) returns void
language plpgsql security definer set search_path='' as $$
declare c uuid := priv.mi_curso();
begin
  if c is null or not priv.alumno_de_materia(p_materia) then raise exception 'Sin permiso'; end if;
  if p_tipo is null or p_tipo not in ('falta','tarde') then raise exception 'Tipo inválido'; end if;
  if p_fecha is null or p_fecha < priv.hoy() or p_fecha > priv.hoy() + 14 then raise exception 'La fecha va desde hoy hasta 14 días adelante'; end if;
  if exists (select 1 from public.dias_sin_clase where curso_id = c and fecha = p_fecha) then raise exception 'Ese día no hay clase'; end if;
  insert into public.avisos_asistencia(materia_id,estudiante_id,fecha,tipo) values (p_materia,auth.uid(),p_fecha,p_tipo)
    on conflict (materia_id,estudiante_id,fecha) do update set tipo = excluded.tipo, visto = false, creado_en = now();
end $$;
create function public.cancelar_aviso_asistencia(p_materia uuid, p_fecha date) returns void
language plpgsql security definer set search_path='' as $$
begin
  if priv.mi_curso() is null then raise exception 'Sin permiso'; end if;
  delete from public.avisos_asistencia where materia_id = p_materia and estudiante_id = auth.uid() and fecha = p_fecha and fecha >= priv.hoy();
end $$;

-- Promedio del curso en una materia (solo el número; con menos de 3 estudiantes con registros no se muestra, para no revelar a un compañero).
-- Presente y tarde cuentan como asistencia; la justificada no entra en la cuenta.
create function public.promedio_asistencia_curso(p_materia uuid, p_desde date, p_hasta date) returns numeric
language plpgsql stable security definer set search_path='' as $$
declare r numeric; n int;
begin
  if not (priv.alumno_de_materia(p_materia) and priv.mi_curso() is not null) and not priv.profe_de_materia(p_materia) then raise exception 'Sin permiso'; end if;
  select count(*), round(avg(100.0 * pt / nullif(pt + a, 0)), 1) into n, r from (
    select estudiante_id, count(*) filter (where estado in ('P','T')) as pt, count(*) filter (where estado = 'A') as a
    from public.asistencias where materia_id = p_materia and fecha between p_desde and p_hasta group by estudiante_id
    having count(*) filter (where estado in ('P','T','A')) > 0) x;
  return case when n >= 3 then r else null end;
end $$;

-- Permisos
revoke all on public.dias_sin_clase, public.asistencias, public.avisos_asistencia from public, anon, authenticated;
alter table public.dias_sin_clase enable row level security;
alter table public.asistencias enable row level security;
alter table public.avisos_asistencia enable row level security;
grant select on public.dias_sin_clase, public.asistencias, public.avisos_asistencia to authenticated;
create policy ver on public.dias_sin_clase for select to authenticated using (curso_id = priv.mi_curso() or priv.profe_en_curso(curso_id));
create policy ver on public.asistencias for select to authenticated
  using ((estudiante_id = auth.uid() and priv.mi_curso() is not null) or priv.profe_de_materia(materia_id));
create policy ver on public.avisos_asistencia for select to authenticated
  using ((estudiante_id = auth.uid() and priv.mi_curso() is not null) or priv.profe_de_materia(materia_id));

-- En Supabase las funciones nuevas nacen ejecutables por todos: se quita y se da lo justo.
revoke execute on function priv.hoy() from public, anon, authenticated;
grant execute on function priv.hoy() to authenticated;
revoke execute on function public.marcar_dia_sin_clase(uuid,date,text), public.quitar_dia_sin_clase(uuid,date),
  public.marcar_asistencia(uuid,uuid,date,text), public.borrar_asistencia(uuid,uuid,date),
  public.avisar_asistencia(uuid,date,text), public.cancelar_aviso_asistencia(uuid,date),
  public.promedio_asistencia_curso(uuid,date,date) from public, anon, authenticated;
grant execute on function public.marcar_dia_sin_clase(uuid,date,text), public.quitar_dia_sin_clase(uuid,date),
  public.marcar_asistencia(uuid,uuid,date,text), public.borrar_asistencia(uuid,uuid,date),
  public.avisar_asistencia(uuid,date,text), public.cancelar_aviso_asistencia(uuid,date),
  public.promedio_asistencia_curso(uuid,date,date) to authenticated;

commit;
