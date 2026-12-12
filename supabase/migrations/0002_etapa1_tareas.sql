-- Etapa 1: materias, tareas, entregas, comentarios privados, notas, anuncios y notificaciones.
-- Se aplica DESPUÉS de 0001_base.sql. Probarlo en un proyecto vacío, nunca directo con datos reales.
-- Las tablas "desafios / entregas" de la base inicial siguen existiendo; en la etapa 3 (recorrido)
-- se van a unificar con las tareas.
begin;

-- ───────── Tablas ─────────
-- Un curso tiene varias materias; cada materia tiene un profe responsable.
create table public.materias (
  id uuid primary key default gen_random_uuid(),
  curso_id uuid not null references public.cursos on delete restrict,
  profe_id uuid not null default auth.uid() references public.profes,
  nombre text not null check (length(trim(nombre)) between 1 and 60),
  color text not null default 'lila' check (color in ('lila','rosa','celeste','menta','durazno','amarillo'))
);
create unique index materia_unica_por_curso on public.materias (curso_id, lower(nombre));

alter table public.estudiantes add column avisos_silenciados boolean not null default false;

create table public.tareas (
  id uuid primary key default gen_random_uuid(),
  materia_id uuid not null references public.materias on delete restrict,
  titulo text not null check (length(trim(titulo)) between 1 and 80),
  consigna text not null default '' check (length(consigna) <= 4000),
  con_nota boolean not null default true,
  obligatoria boolean not null default true,
  fecha_limite date,
  duracion text not null default 'semanal' check (duracion in ('semanal','mensual','bimestral')),
  bimestre int not null check (bimestre between 1 and 4),
  xp int not null default 0 check (xp in (0,50,100,150,200)),
  estado text not null default 'borrador' check (estado in ('borrador','publicada')),
  creada_en timestamptz not null default now()
);
create index on public.tareas (materia_id);
create table public.tarea_items (        -- checklist
  id uuid primary key default gen_random_uuid(),
  tarea_id uuid not null references public.tareas on delete cascade,
  orden int not null default 0,
  texto text not null check (length(trim(texto)) between 1 and 120)
);
create table public.tarea_criterios (    -- rúbrica
  id uuid primary key default gen_random_uuid(),
  tarea_id uuid not null references public.tareas on delete cascade,
  orden int not null default 0,
  nombre text not null check (length(trim(nombre)) between 1 and 60),
  peso int not null check (peso between 1 and 100),
  descripcion text not null default '' check (length(descripcion) <= 120)
);
create table public.tarea_archivos (     -- material del profe (hasta 3)
  id uuid primary key default gen_random_uuid(),
  tarea_id uuid not null references public.tareas on delete cascade,
  archivo text not null,
  nombre text check (length(nombre) <= 120)
);
create table public.tarea_entregas (
  id uuid primary key default gen_random_uuid(),
  tarea_id uuid not null references public.tareas on delete restrict,
  estudiante_id uuid not null references public.estudiantes on delete cascade,
  estado text not null check (estado in ('entregada','a_corregir','completa')),  -- "pendiente" = todavía no hay fila
  envio int not null default 1,
  checks uuid[] not null default '{}',
  nota numeric(3,1) check (nota between 1 and 10),
  devolucion text check (length(devolucion) <= 2000),
  xp_otorgado int not null default 0,    -- queda fijo aunque después cambie la tarea
  entregada_en timestamptz not null default now(),
  corregida_en timestamptz,
  unique (tarea_id, estudiante_id)
);
create index on public.tarea_entregas (estudiante_id);
create table public.tarea_entrega_archivos (   -- hasta 3 por envío
  id uuid primary key default gen_random_uuid(),
  entrega_id uuid not null references public.tarea_entregas on delete cascade,
  envio int not null,
  archivo text not null,
  nombre text check (length(nombre) <= 120)
);
create table public.entrega_puntajes (
  entrega_id uuid not null references public.tarea_entregas on delete cascade,
  criterio_id uuid not null references public.tarea_criterios on delete cascade,
  nivel int not null check (nivel between 1 and 4),
  primary key (entrega_id, criterio_id)
);
-- Un hilo privado por (tarea, estudiante): lo ven solo ese estudiante y el profe de la materia.
create table public.tarea_comentarios (
  id uuid primary key default gen_random_uuid(),
  tarea_id uuid not null references public.tareas on delete cascade,
  estudiante_id uuid not null references public.estudiantes on delete cascade,
  de text not null check (de in ('profe','estudiante')),
  autor_id uuid not null,
  texto text not null check (length(trim(texto)) between 1 and 300),
  creado_en timestamptz not null default now()
);
create index on public.tarea_comentarios (tarea_id, estudiante_id);
create table public.notas_bimestre (
  estudiante_id uuid not null references public.estudiantes on delete cascade,
  materia_id uuid not null references public.materias on delete restrict,
  bimestre int not null check (bimestre between 1 and 4),
  nota numeric(3,1) not null check (nota between 1 and 10),
  manual boolean not null default false,   -- true: la puso el profe a mano y no se recalcula sola
  primary key (estudiante_id, materia_id, bimestre)
);
create table public.anuncios (
  id uuid primary key default gen_random_uuid(),
  curso_id uuid not null references public.cursos on delete cascade,
  materia_id uuid references public.materias on delete cascade,   -- null: para todo el curso
  profe_id uuid not null references public.profes,
  titulo text not null check (length(trim(titulo)) between 1 and 80),
  texto text not null check (length(trim(texto)) between 1 and 300),
  fijado boolean not null default false,
  creado_en timestamptz not null default now()
);
create table public.anuncios_leidos (
  estudiante_id uuid not null references public.estudiantes on delete cascade,
  anuncio_id uuid not null references public.anuncios on delete cascade,
  primary key (estudiante_id, anuncio_id)
);
create table public.notificaciones (
  id uuid primary key default gen_random_uuid(),
  estudiante_id uuid not null references public.estudiantes on delete cascade,
  tipo text not null check (tipo in ('tarea_nueva','tarea_corregida','nota','comentario','anuncio','logro')),
  titulo text not null check (length(titulo) <= 100),
  detalle text not null default '' check (length(detalle) <= 200),
  creada_en timestamptz not null default now(),
  leida boolean not null default false
);
create index on public.notificaciones (estudiante_id, creada_en desc);

-- ───────── Quién es quién ─────────
-- Profe de una materia: el responsable de la materia o el dueño del curso. Siempre con segundo factor.
create function priv.profe_de_materia(m uuid) returns boolean language sql stable security definer set search_path='' as $$
  select priv.es_profe() and exists (
    select 1 from public.materias x join public.cursos c on c.id = x.curso_id
    where x.id = m and (x.profe_id = auth.uid() or c.profe_id = auth.uid())) $$;
-- Profe con algún vínculo con el curso (dueño o de alguna materia).
create function priv.profe_en_curso(c uuid) returns boolean language sql stable security definer set search_path='' as $$
  select priv.es_profe() and (
    exists (select 1 from public.cursos where id = c and profe_id = auth.uid())
    or exists (select 1 from public.materias where curso_id = c and profe_id = auth.uid())) $$;
create function priv.alumno_de_materia(m uuid) returns boolean language sql stable security definer set search_path='' as $$
  select exists (select 1 from public.materias where id = m and curso_id = priv.mi_curso()) $$;
create function priv.profe_de_tarea(t uuid) returns boolean language sql stable security definer set search_path='' as $$
  select exists (select 1 from public.tareas where id = t and priv.profe_de_materia(materia_id)) $$;
create function priv.ve_tarea(t uuid) returns boolean language sql stable security definer set search_path='' as $$
  select exists (select 1 from public.tareas where id = t
    and (priv.profe_de_materia(materia_id) or (estado = 'publicada' and priv.alumno_de_materia(materia_id)))) $$;
create function priv.ve_tarea_entrega(x uuid) returns boolean language sql stable security definer set search_path='' as $$
  select exists (select 1 from public.tarea_entregas where id = x
    and ((estudiante_id = auth.uid() and priv.mi_curso() is not null) or priv.profe_de_tarea(tarea_id))) $$;
create function priv.tiene_entregas(t uuid) returns boolean language sql stable security definer set search_path='' as $$
  select exists (select 1 from public.tarea_entregas where tarea_id = t) $$;
create function priv.material_ok(t uuid, ruta text) returns boolean language sql stable security definer set search_path='' as $$
  select exists (select 1 from public.tareas x where x.id = t and starts_with(ruta, x.materia_id||'/'||x.id||'/')
                 and exists (select 1 from storage.objects where bucket_id = 'material' and name = ruta)) $$;

-- Reglas de integridad: lo que ya tiene entregas no se cambia por debajo.
create function priv.tarea_congelada() returns trigger language plpgsql security definer set search_path='' as $$
begin
  if priv.tiene_entregas(old.id) and (new.con_nota <> old.con_nota or new.xp <> old.xp or new.bimestre <> old.bimestre)
  then raise exception 'La tarea ya tiene entregas: no se puede cambiar nota, XP ni bimestre'; end if;
  return new;
end $$;
create trigger tareas_congelada before update on public.tareas for each row execute function priv.tarea_congelada();
create function priv.sin_entregas() returns trigger language plpgsql security definer set search_path='' as $$
declare t uuid := coalesce(new.tarea_id, old.tarea_id);
begin
  if priv.tiene_entregas(t) then raise exception 'La tarea ya tiene entregas: no se puede cambiar su checklist ni su rúbrica'; end if;
  return coalesce(new, old);
end $$;
create trigger items_sin_entregas before insert or update or delete on public.tarea_items for each row execute function priv.sin_entregas();
create trigger criterios_sin_entregas before insert or update or delete on public.tarea_criterios for each row execute function priv.sin_entregas();
create function priv.max_tres_archivos() returns trigger language plpgsql security definer set search_path='' as $$
begin
  if (select count(*) from public.tarea_archivos where tarea_id = new.tarea_id) >= 3
  then raise exception 'Hasta 3 archivos por tarea'; end if;
  return new;
end $$;
create trigger archivos_max before insert on public.tarea_archivos for each row execute function priv.max_tres_archivos();

-- ───────── Funciones internas ─────────
create function priv.notificar(p_est uuid, p_tipo text, p_titulo text, p_detalle text default '') returns void
language sql security definer set search_path='' as $$
  insert into public.notificaciones(estudiante_id,tipo,titulo,detalle) values (p_est,p_tipo,left(p_titulo,100),left(coalesce(p_detalle,''),200)) $$;

-- Nota del bimestre = promedio de las tareas con nota completas. No pisa lo que el profe puso a mano.
create function priv.recalcular_nota(p_est uuid, p_materia uuid, p_bim int) returns void
language plpgsql security definer set search_path='' as $$
declare v numeric;
begin
  if exists (select 1 from public.notas_bimestre where estudiante_id=p_est and materia_id=p_materia and bimestre=p_bim and manual)
  then return; end if;
  select round(avg(e.nota),1) into v from public.tarea_entregas e join public.tareas t on t.id = e.tarea_id
   where e.estudiante_id = p_est and t.materia_id = p_materia and t.bimestre = p_bim
     and t.con_nota and e.estado = 'completa' and e.nota is not null;
  if v is null then
    delete from public.notas_bimestre where estudiante_id=p_est and materia_id=p_materia and bimestre=p_bim;
  else
    insert into public.notas_bimestre(estudiante_id,materia_id,bimestre,nota,manual) values (p_est,p_materia,p_bim,v,false)
      on conflict (estudiante_id,materia_id,bimestre) do update set nota = excluded.nota, manual = false;
  end if;
end $$;

-- ───────── Acciones ─────────
create function public.asignar_profe_materia(p_materia uuid, p_profe uuid) returns void
language plpgsql security definer set search_path='' as $$
begin
  if not exists (select 1 from public.materias where id = p_materia and priv.profe_de_curso(curso_id))
  then raise exception 'Sin permiso'; end if;
  if not exists (select 1 from public.profes where id = p_profe and activo) then raise exception 'Profe inválido'; end if;
  update public.materias set profe_id = p_profe where id = p_materia;
  insert into priv.auditoria(actor,accion,objeto) values (auth.uid(),'materia_profe',p_materia);
end $$;

create function public.publicar_tarea(p_tarea uuid) returns void
language plpgsql security definer set search_path='' as $$
declare t public.tareas; s int; c uuid;
begin
  select * into t from public.tareas where id = p_tarea;
  if t.id is null or not priv.profe_de_materia(t.materia_id) then raise exception 'Sin permiso'; end if;
  if t.estado = 'publicada' then raise exception 'La tarea ya está publicada'; end if;
  if t.fecha_limite is null then raise exception 'Falta la fecha límite'; end if;
  select coalesce(sum(peso),0) into s from public.tarea_criterios where tarea_id = p_tarea;
  if s not in (0,100) then raise exception 'Los pesos de la rúbrica tienen que sumar 100'; end if;
  update public.tareas set estado = 'publicada' where id = p_tarea;
  select curso_id into c from public.materias where id = t.materia_id;
  insert into public.notificaciones(estudiante_id,tipo,titulo,detalle)
    select e.id,'tarea_nueva','Nueva tarea: '||left(t.titulo,80),
           (select nombre from public.materias where id = t.materia_id)||' · vence '||to_char(t.fecha_limite,'DD/MM')
    from public.estudiantes e where e.curso_id = c and e.estado = 'aprobado';
  insert into priv.auditoria(actor,accion,objeto) values (auth.uid(),'tarea_publicada',p_tarea);
end $$;

create function public.enviar_tarea(p_tarea uuid, p_archivos text[], p_nombres text[], p_checks uuid[] default '{}') returns uuid
language plpgsql security definer set search_path='' as $$
declare t public.tareas; e public.tarea_entregas; n int; a text;
begin
  select * into t from public.tareas where id = p_tarea;
  if t.id is null or t.estado <> 'publicada' or not priv.alumno_de_materia(t.materia_id) then raise exception 'Sin permiso'; end if;
  n := coalesce(cardinality(p_archivos),0);
  if n < 1 or n > 3 then raise exception 'Se entregan entre 1 y 3 archivos'; end if;
  if coalesce(cardinality(p_nombres),0) <> n then raise exception 'Faltan los nombres de los archivos'; end if;
  if (select count(distinct x) from unnest(p_archivos) x) <> n then raise exception 'Archivos repetidos'; end if;
  foreach a in array p_archivos loop
    if a is null or not starts_with(a, auth.uid()||'/'||p_tarea||'/')
       or not exists (select 1 from storage.objects where bucket_id = 'entregas' and name = a)
    then raise exception 'Archivo inválido'; end if;
    if lower(a) !~ '\.(pdf|ino|c|cpp|h|java|py|js|zip)$' then raise exception 'Tipo de archivo no permitido'; end if;
  end loop;
  if exists (select 1 from unnest(coalesce(p_checks,'{}'::uuid[])) c
             where not exists (select 1 from public.tarea_items i where i.id = c and i.tarea_id = p_tarea))
  then raise exception 'Checklist inválido'; end if;
  insert into public.tarea_entregas(tarea_id,estudiante_id,estado,checks)
    values (p_tarea, auth.uid(), 'entregada', coalesce(p_checks,'{}'::uuid[]))
    on conflict (tarea_id,estudiante_id) do update
      set estado = 'entregada', envio = public.tarea_entregas.envio + 1, checks = excluded.checks,
          entregada_en = now(), corregida_en = null
      where public.tarea_entregas.estado = 'a_corregir'
    returning * into e;
  if e.id is null then raise exception 'Ya está entregada o completa'; end if;
  insert into public.tarea_entrega_archivos(entrega_id,envio,archivo,nombre)
    select e.id, e.envio, f.a, left(p_nombres[f.i],120) from unnest(p_archivos) with ordinality as f(a,i);
  return e.id;
end $$;

create function public.corregir_tarea(p_entrega uuid, p_resultado text, p_nota numeric default null,
                                      p_devolucion text default null, p_niveles jsonb default '[]'::jsonb) returns void
language plpgsql security definer set search_path='' as $$
declare e public.tarea_entregas; t public.tareas; it jsonb; m text;
begin
  select * into e from public.tarea_entregas where id = p_entrega for update;
  select * into t from public.tareas where id = e.tarea_id;
  if e.id is null or not priv.profe_de_materia(t.materia_id) then raise exception 'Sin permiso'; end if;
  if e.estado <> 'entregada' then raise exception 'Esa entrega ya no está para corregir'; end if;
  if p_resultado is null or p_resultado not in ('completa','a_corregir') then raise exception 'Resultado inválido'; end if;
  if p_resultado = 'a_corregir' and length(trim(coalesce(p_devolucion,''))) = 0
  then raise exception 'Pedir correcciones exige una devolución'; end if;
  if p_resultado = 'completa' and t.con_nota and (p_nota is null or p_nota not between 1 and 10)
  then raise exception 'La nota va de 1 a 10'; end if;
  if p_nota is not null and (p_resultado <> 'completa' or not t.con_nota) then raise exception 'Esta tarea no lleva nota'; end if;
  if jsonb_typeof(coalesce(p_niveles,'[]'::jsonb)) <> 'array' then raise exception 'Niveles inválidos'; end if;
  delete from public.entrega_puntajes where entrega_id = e.id;
  for it in select * from jsonb_array_elements(coalesce(p_niveles,'[]'::jsonb)) loop
    if not exists (select 1 from public.tarea_criterios where id = (it->>'criterio')::uuid and tarea_id = t.id)
       or (it->>'nivel')::int not between 1 and 4 then raise exception 'Rúbrica inválida'; end if;
    insert into public.entrega_puntajes(entrega_id,criterio_id,nivel) values (e.id,(it->>'criterio')::uuid,(it->>'nivel')::int);
  end loop;
  update public.tarea_entregas set estado = p_resultado, nota = p_nota, devolucion = nullif(trim(coalesce(p_devolucion,'')),''),
         corregida_en = now(),
         xp_otorgado = case when p_resultado = 'completa' and xp_otorgado = 0 then t.xp else xp_otorgado end
   where id = e.id;
  if p_resultado = 'completa' and t.con_nota then perform priv.recalcular_nota(e.estudiante_id, t.materia_id, t.bimestre); end if;
  select nombre into m from public.materias where id = t.materia_id;
  if p_resultado = 'completa' then
    perform priv.notificar(e.estudiante_id, case when t.con_nota then 'nota' else 'tarea_corregida' end,
      case when t.con_nota then 'Nueva nota: ' else 'Tarea completa: ' end || t.titulo,
      case when t.con_nota then 'Sacaste '||p_nota||' en '||m else '+'||t.xp||' XP en '||m end);
  else
    perform priv.notificar(e.estudiante_id, 'tarea_corregida', t.titulo||' necesita cambios', 'Tu profe te dejó una devolución');
  end if;
  insert into priv.auditoria(actor,accion,objeto) values (auth.uid(),'tarea_'||p_resultado,e.id);
end $$;

create function public.comentar_tarea(p_tarea uuid, p_texto text, p_estudiante uuid default null) returns uuid
language plpgsql security definer set search_path='' as $$
declare t public.tareas; est uuid; quien text; v uuid;
begin
  select * into t from public.tareas where id = p_tarea;
  if t.id is null then raise exception 'Sin permiso'; end if;
  if priv.mi_curso() is not null then                        -- estudiante aprobado
    if t.estado <> 'publicada' or not priv.alumno_de_materia(t.materia_id) or (p_estudiante is not null and p_estudiante <> auth.uid())
    then raise exception 'Sin permiso'; end if;
    est := auth.uid(); quien := 'estudiante';
  elsif priv.profe_de_materia(t.materia_id) then
    if p_estudiante is null or not exists (select 1 from public.estudiantes e join public.materias m on m.curso_id = e.curso_id
         where e.id = p_estudiante and m.id = t.materia_id and e.estado = 'aprobado')
    then raise exception 'Ese estudiante no es de esta materia'; end if;
    est := p_estudiante; quien := 'profe';
  else raise exception 'Sin permiso'; end if;
  insert into public.tarea_comentarios(tarea_id,estudiante_id,de,autor_id,texto) values (p_tarea,est,quien,auth.uid(),trim(p_texto))
    returning id into v;
  if quien = 'profe' then perform priv.notificar(est,'comentario','Comentario nuevo en '||t.titulo,'Tu profe te escribió'); end if;
  return v;
end $$;

create function public.borrar_comentario(p_comentario uuid) returns void
language plpgsql security definer set search_path='' as $$
declare c public.tarea_comentarios;
begin
  select * into c from public.tarea_comentarios where id = p_comentario;
  if c.id is null or not priv.profe_de_tarea(c.tarea_id) then raise exception 'Sin permiso'; end if;
  delete from public.tarea_comentarios where id = p_comentario;
  insert into priv.auditoria(actor,accion,objeto) values (auth.uid(),'comentario_borrado',p_comentario);
end $$;

create function public.poner_nota_bimestre(p_estudiante uuid, p_materia uuid, p_bimestre int, p_nota numeric) returns void
language plpgsql security definer set search_path='' as $$
begin
  if not priv.profe_de_materia(p_materia) then raise exception 'Sin permiso'; end if;
  if not exists (select 1 from public.estudiantes e join public.materias m on m.curso_id = e.curso_id
                 where e.id = p_estudiante and m.id = p_materia and e.estado = 'aprobado') then raise exception 'Ese estudiante no es de esta materia'; end if;
  if p_bimestre is null or p_bimestre not between 1 and 4 then raise exception 'Bimestre inválido'; end if;
  if p_nota is null then   -- vuelve al cálculo automático
    update public.notas_bimestre set manual = false where estudiante_id = p_estudiante and materia_id = p_materia and bimestre = p_bimestre;
    perform priv.recalcular_nota(p_estudiante, p_materia, p_bimestre);
  else
    if p_nota not between 1 and 10 then raise exception 'La nota va de 1 a 10'; end if;
    insert into public.notas_bimestre(estudiante_id,materia_id,bimestre,nota,manual) values (p_estudiante,p_materia,p_bimestre,p_nota,true)
      on conflict (estudiante_id,materia_id,bimestre) do update set nota = excluded.nota, manual = true;
    perform priv.notificar(p_estudiante,'nota','Tu profe actualizó tu nota del '||p_bimestre||'.º bimestre','');
  end if;
  insert into priv.auditoria(actor,accion,objeto) values (auth.uid(),'nota_bimestre',p_estudiante);
end $$;

create function public.publicar_anuncio(p_curso uuid, p_materia uuid, p_titulo text, p_texto text, p_fijar boolean default false) returns uuid
language plpgsql security definer set search_path='' as $$
declare v uuid; quien text;
begin
  if p_materia is null then
    if not priv.profe_de_curso(p_curso) then raise exception 'Sin permiso'; end if;
    quien := 'tu curso';
  else
    if not exists (select 1 from public.materias where id = p_materia and curso_id = p_curso and priv.profe_de_materia(id))
    then raise exception 'Sin permiso'; end if;
    select nombre into quien from public.materias where id = p_materia;
  end if;
  insert into public.anuncios(curso_id,materia_id,profe_id,titulo,texto,fijado)
    values (p_curso,p_materia,auth.uid(),trim(p_titulo),trim(p_texto),coalesce(p_fijar,false)) returning id into v;
  insert into public.notificaciones(estudiante_id,tipo,titulo,detalle)
    select e.id,'anuncio','Anuncio de '||quien,left(trim(p_titulo),200) from public.estudiantes e
    where e.curso_id = p_curso and e.estado = 'aprobado';
  return v;
end $$;

create function public.borrar_anuncio(p_anuncio uuid) returns void
language plpgsql security definer set search_path='' as $$
declare a public.anuncios;
begin
  select * into a from public.anuncios where id = p_anuncio;
  if a.id is null or not (priv.profe_de_curso(a.curso_id) or (a.profe_id = auth.uid() and priv.es_profe()))
  then raise exception 'Sin permiso'; end if;
  delete from public.anuncios where id = p_anuncio;
end $$;

create function public.marcar_anuncios_leidos() returns void language sql security definer set search_path='' as $$
  insert into public.anuncios_leidos(estudiante_id, anuncio_id)
    select auth.uid(), a.id from public.anuncios a where a.curso_id = priv.mi_curso()
  on conflict do nothing $$;
create function public.marcar_notificaciones_leidas() returns void language sql security definer set search_path='' as $$
  update public.notificaciones set leida = true where estudiante_id = auth.uid() and priv.mi_curso() is not null $$;
create function public.silenciar_avisos(p_silenciar boolean) returns void language sql security definer set search_path='' as $$
  update public.estudiantes set avisos_silenciados = coalesce(p_silenciar,false) where id = auth.uid() and priv.mi_curso() is not null $$;

-- Al reasignar un profe, también pasan sus materias.
create or replace function public.srv_reasignar_profe(p_de uuid, p_a uuid) returns void
language plpgsql security definer set search_path='' as $$
begin
  if not exists (select 1 from public.profes where id=p_a and activo) then raise exception 'Destino inválido'; end if;
  update public.rutas    set profe_id = p_a where profe_id = p_de;
  update public.cursos   set profe_id = p_a where profe_id = p_de;
  update public.materias set profe_id = p_a where profe_id = p_de;
  update public.profes   set activo = false where id = p_de;
  insert into priv.auditoria(actor,accion,objeto) values (p_a,'reasignacion',p_de);
end $$;

-- ───────── Permisos: se quita todo a lo nuevo y se da lo justo ─────────
do $$ declare t text; begin
  foreach t in array array['materias','tareas','tarea_items','tarea_criterios','tarea_archivos','tarea_entregas',
    'tarea_entrega_archivos','entrega_puntajes','tarea_comentarios','notas_bimestre','anuncios','anuncios_leidos','notificaciones'] loop
    execute format('revoke all on public.%I from public, anon, authenticated', t);
    execute format('alter table public.%I enable row level security', t);
    execute format('grant select on public.%I to authenticated', t);
  end loop;
end $$;
do $$ declare f regprocedure; begin
  for f in select p.oid::regprocedure from pg_proc p join pg_namespace n on n.oid = p.pronamespace
           where n.nspname in ('public','priv') and p.proname = any(array[
    'profe_de_materia','profe_en_curso','alumno_de_materia','profe_de_tarea','ve_tarea','ve_tarea_entrega','tiene_entregas','material_ok',
    'tarea_congelada','sin_entregas','max_tres_archivos','notificar','recalcular_nota',
    'asignar_profe_materia','publicar_tarea','enviar_tarea','corregir_tarea','comentar_tarea','borrar_comentario',
    'poner_nota_bimestre','publicar_anuncio','borrar_anuncio','marcar_anuncios_leidos','marcar_notificaciones_leidas','silenciar_avisos'])
  loop execute format('revoke execute on function %s from public, anon, authenticated', f); end loop;
end $$;

grant execute on function priv.profe_de_materia(uuid), priv.profe_en_curso(uuid), priv.alumno_de_materia(uuid),
  priv.profe_de_tarea(uuid), priv.ve_tarea(uuid), priv.ve_tarea_entrega(uuid), priv.material_ok(uuid,text) to authenticated;
grant execute on function public.asignar_profe_materia(uuid,uuid), public.publicar_tarea(uuid),
  public.enviar_tarea(uuid,text[],text[],uuid[]), public.corregir_tarea(uuid,text,numeric,text,jsonb),
  public.comentar_tarea(uuid,text,uuid), public.borrar_comentario(uuid), public.poner_nota_bimestre(uuid,uuid,int,numeric),
  public.publicar_anuncio(uuid,uuid,text,text,boolean), public.borrar_anuncio(uuid), public.marcar_anuncios_leidos(),
  public.marcar_notificaciones_leidas(), public.silenciar_avisos(boolean) to authenticated;

-- Lo que antes lo veía solo el dueño del curso, ahora también los profes de sus materias.
drop policy ver on public.estudiantes;
create policy ver on public.estudiantes for select to authenticated using (id = auth.uid() or priv.profe_en_curso(curso_id));
drop policy ver on public.cursos;
create policy ver on public.cursos for select to authenticated
  using ((profe_id = auth.uid() and priv.es_profe()) or id = priv.mi_curso() or priv.profe_en_curso(id));

-- Materias
grant insert (curso_id, nombre, color), update (nombre, color), delete on public.materias to authenticated;
create policy ver on public.materias for select to authenticated using (curso_id = priv.mi_curso() or priv.profe_en_curso(curso_id));
create policy crear on public.materias for insert to authenticated with check (profe_id = auth.uid() and priv.profe_de_curso(curso_id));
create policy editar on public.materias for update to authenticated using (priv.profe_de_curso(curso_id));
create policy borrar on public.materias for delete to authenticated using (priv.profe_de_curso(curso_id));

-- Tareas (el estado solo cambia con publicar_tarea)
grant insert (materia_id, titulo, consigna, con_nota, obligatoria, fecha_limite, duracion, bimestre, xp),
      update (titulo, consigna, con_nota, obligatoria, fecha_limite, duracion, bimestre, xp), delete on public.tareas to authenticated;
create policy ver on public.tareas for select to authenticated
  using (priv.profe_de_materia(materia_id) or (estado = 'publicada' and priv.alumno_de_materia(materia_id)));
create policy crear on public.tareas for insert to authenticated with check (priv.profe_de_materia(materia_id));
create policy editar on public.tareas for update to authenticated using (priv.profe_de_materia(materia_id)) with check (priv.profe_de_materia(materia_id));
create policy borrar on public.tareas for delete to authenticated using (priv.profe_de_materia(materia_id) and estado = 'borrador');

grant insert (tarea_id, orden, texto), update (orden, texto), delete on public.tarea_items to authenticated;
create policy ver on public.tarea_items for select to authenticated using (priv.ve_tarea(tarea_id));
create policy docente on public.tarea_items for all to authenticated using (priv.profe_de_tarea(tarea_id)) with check (priv.profe_de_tarea(tarea_id));
grant insert (tarea_id, orden, nombre, peso, descripcion), update (orden, nombre, peso, descripcion), delete on public.tarea_criterios to authenticated;
create policy ver on public.tarea_criterios for select to authenticated using (priv.ve_tarea(tarea_id));
create policy docente on public.tarea_criterios for all to authenticated using (priv.profe_de_tarea(tarea_id)) with check (priv.profe_de_tarea(tarea_id));
grant insert (tarea_id, archivo, nombre), delete on public.tarea_archivos to authenticated;
create policy ver on public.tarea_archivos for select to authenticated using (priv.ve_tarea(tarea_id));
create policy subir on public.tarea_archivos for insert to authenticated with check (priv.profe_de_tarea(tarea_id) and priv.material_ok(tarea_id, archivo));
create policy borrar on public.tarea_archivos for delete to authenticated using (priv.profe_de_tarea(tarea_id));

-- Entregas: se cambian solo con enviar_tarea y corregir_tarea
create policy ver on public.tarea_entregas for select to authenticated using (priv.ve_tarea_entrega(id));
create policy ver on public.tarea_entrega_archivos for select to authenticated using (priv.ve_tarea_entrega(entrega_id));
create policy ver on public.entrega_puntajes for select to authenticated using (priv.ve_tarea_entrega(entrega_id));
create policy ver on public.tarea_comentarios for select to authenticated using (
  (estudiante_id = auth.uid() and priv.mi_curso() is not null) or priv.profe_de_tarea(tarea_id));
create policy ver on public.notas_bimestre for select to authenticated using (
  (estudiante_id = auth.uid() and priv.mi_curso() is not null) or priv.profe_de_materia(materia_id));
create policy ver on public.anuncios for select to authenticated using (curso_id = priv.mi_curso() or priv.profe_en_curso(curso_id));
create policy ver on public.anuncios_leidos for select to authenticated using (estudiante_id = auth.uid() and priv.mi_curso() is not null);
create policy ver on public.notificaciones for select to authenticated using (estudiante_id = auth.uid() and priv.mi_curso() is not null);

-- ───────── Archivos ─────────
-- Material del profe: carpeta <materia>/<tarea>/. Los estudiantes solo ven el de tareas publicadas de su materia.
insert into storage.buckets (id, name, public, file_size_limit) values ('material','material',false,10485760);
create policy material_subir on storage.objects for insert to authenticated with check (
  bucket_id = 'material' and priv.profe_de_materia(((storage.foldername(name))[1])::uuid)
  and exists (select 1 from public.tareas t where t.id::text = (storage.foldername(name))[2] and t.materia_id::text = (storage.foldername(name))[1])
  and lower(name) ~ '\.(pdf|ino|c|cpp|h|java|py|js|zip)$');
create policy material_ver on storage.objects for select to authenticated using (
  bucket_id = 'material' and exists (select 1 from public.tareas t
    where t.id::text = (storage.foldername(name))[2] and t.materia_id::text = (storage.foldername(name))[1]
      and (priv.profe_de_materia(t.materia_id) or (t.estado = 'publicada' and priv.alumno_de_materia(t.materia_id)))));
-- Entregas de tareas: carpeta <estudiante>/<tarea>/. Se suma a las reglas de los desafíos (0001).
create policy entregas_subir_tarea on storage.objects for insert to authenticated with check (
  bucket_id = 'entregas' and priv.mi_curso() is not null
  and (storage.foldername(name))[1] = auth.uid()::text
  and exists (select 1 from public.tareas t where t.id::text = (storage.foldername(name))[2]
              and t.estado = 'publicada' and priv.alumno_de_materia(t.materia_id))
  and lower(name) ~ '\.(pdf|ino|c|cpp|h|java|py|js|zip)$');
create policy entregas_ver_materia on storage.objects for select to authenticated using (
  bucket_id = 'entregas' and exists (select 1 from public.tareas t
    where t.id::text = (storage.foldername(name))[2] and priv.profe_de_materia(t.materia_id)));

commit;
