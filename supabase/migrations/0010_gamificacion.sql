-- Etapa 4 · Gamificación: XP y niveles, logros (del sistema y del docente), racha, ranking (top 10 con opción de no aparecer) y avatares.
-- Se aplica DESPUÉS de 0001 a 0009.
-- XP total = XP de las tareas completas + XP de los logros. Nivel = XP total / 500 (entero) + 1.
-- Racha: días hábiles seguidos con actividad en la app. Fines de semana y días sin clase del calendario no la cortan.
begin;

-- ───────── Perfil ─────────
alter table public.estudiantes
  add column avatar text not null default 'a1' check (avatar ~ '^a([1-9]|1[0-2])$'),
  add column ranking_visible boolean not null default true,
  add column tutorial_visto boolean not null default false;
alter table public.profes add column avatar text not null default 'd1' check (avatar ~ '^d[1-6]$');

-- Un registro por día en que el estudiante abrió la app.
create table public.actividad (
  estudiante_id uuid not null references public.estudiantes on delete cascade,
  fecha date not null,
  primary key (estudiante_id, fecha)
);

-- ───────── Logros ─────────
-- curso_id nulo = logro del sistema (se gana solo); con curso = logro del docente (lo otorga a mano).
create table public.logros_def (
  id uuid primary key default gen_random_uuid(),
  curso_id uuid references public.cursos on delete cascade,
  regla text not null check (regla in ('tareas','racha','asistencia','unidades','ranking','manual')),
  umbral int check (umbral between 1 and 1000),
  orden int not null default 0,
  nombre text not null check (length(trim(nombre)) between 1 and 40),
  descripcion text not null check (length(trim(descripcion)) between 1 and 120),
  icono text not null default 'estrella' check (icono in ('estrella','cohete','fuego','reloj','libro','trofeo','rayo','corona','medalla','llave')),
  xp int not null check (xp in (0,50,100,150,200,300)),
  check ((curso_id is null) = (regla <> 'manual')),
  check ((regla = 'manual') or umbral is not null)
);
create index on public.logros_def (curso_id);
create table public.logros_ganados (
  estudiante_id uuid not null references public.estudiantes on delete cascade,
  logro_id uuid not null references public.logros_def on delete restrict,   -- lo ganado no se quita
  xp_otorgado int not null,                                                 -- queda fijo aunque cambie el logro
  obtenido_en timestamptz not null default now(),
  visto boolean not null default false,
  primary key (estudiante_id, logro_id)
);
create index on public.logros_ganados (estudiante_id);

insert into public.logros_def(regla, umbral, orden, nombre, descripcion, icono, xp) values
  ('tareas',     1,  1, 'Primer paso',        'Completaste tu primera tarea.',                      'estrella', 50),
  ('tareas',     5,  2, 'En marcha',          'Completaste 5 tareas.',                              'cohete',   100),
  ('tareas',    10,  3, 'Constancia',         'Completaste 10 tareas.',                             'libro',    150),
  ('tareas',    25,  4, 'Imparable',          'Completaste 25 tareas.',                             'trofeo',   200),
  ('racha',      7,  5, 'Semana en llamas',   'Entraste 7 días de clase seguidos.',                 'fuego',    50),
  ('racha',     15,  6, 'Quincena en llamas', 'Entraste 15 días de clase seguidos.',                'fuego',    100),
  ('racha',     30,  7, 'Mes en llamas',      'Entraste 30 días de clase seguidos.',                'rayo',     150),
  ('racha',     60,  8, 'Dos meses firmes',   'Entraste 60 días de clase seguidos.',                'corona',   200),
  ('racha',     90,  9, 'Leyenda de la racha','Entraste 90 días de clase seguidos.',                'corona',   300),
  ('asistencia', 7, 10, 'Puntual',            '7 clases seguidas sin llegar tarde ni faltar.',      'reloj',    100),
  ('asistencia',20, 11, 'Siempre a tiempo',   '20 clases seguidas sin llegar tarde ni faltar.',     'reloj',    150),
  ('unidades',   1, 12, 'Autoevaluación',     'Te autoevaluaste en una unidad.',                    'llave',    50),
  ('unidades',   5, 13, 'Mirada crítica',     'Te autoevaluaste en 5 unidades.',                    'medalla',  100),
  ('ranking',   10, 14, 'Top 10',             'Llegaste al top 10 de un ranking del curso.',        'medalla',  100),
  ('ranking',    5, 15, 'Top 5',              'Llegaste al top 5 de un ranking del curso.',         'trofeo',   150),
  ('ranking',    3, 16, 'Podio',              'Llegaste al top 3 de un ranking del curso.',         'corona',   200);

-- ───────── Cuentas ─────────
-- Racha actual y la más larga. Cuentan los días hábiles (lunes a viernes) que no son días sin clase del curso.
-- Hoy sin actividad todavía no corta la racha.
create function priv.rachas(p_est uuid, out actual int, out maxima int) language plpgsql stable security definer set search_path='' as $$
declare c uuid; ini date; r record; cur int := 0; mx int := 0; hoy date := priv.hoy();
begin
  select curso_id into c from public.estudiantes where id = p_est;
  select min(fecha) into ini from public.actividad where estudiante_id = p_est;
  if ini is null then actual := 0; maxima := 0; return; end if;
  for r in
    select d::date as f, exists (select 1 from public.actividad a where a.estudiante_id = p_est and a.fecha = d::date) as act
    from generate_series(ini, hoy, interval '1 day') d
    where extract(isodow from d) < 6
      and not exists (select 1 from public.dias_sin_clase s where s.curso_id = c and s.fecha = d::date)
    order by d
  loop
    if r.act then cur := cur + 1; mx := greatest(mx, cur);
    elsif r.f < hoy then cur := 0; end if;
  end loop;
  actual := cur; maxima := mx;
end $$;

-- Clases seguidas sin llegar tarde ni faltar (presente o justificada); la racha más larga.
create function priv.asistencia_limpia(p_est uuid) returns int language plpgsql stable security definer set search_path='' as $$
declare r record; cur int := 0; mx int := 0;
begin
  for r in select fecha, bool_and(estado in ('P','J')) as ok from public.asistencias where estudiante_id = p_est group by fecha order by fecha loop
    if r.ok then cur := cur + 1; mx := greatest(mx, cur); else cur := 0; end if;
  end loop;
  return mx;
end $$;

create function priv.xp_total(p_est uuid) returns int language sql stable security definer set search_path='' as $$
  select coalesce((select sum(xp_otorgado) from public.tarea_entregas where estudiante_id = p_est), 0)
       + coalesce((select sum(xp_otorgado) from public.logros_ganados where estudiante_id = p_est), 0) $$;

-- Posiciones del curso en una categoría. Empates comparten posición. Solo entran quienes tienen un valor.
create function priv.ranking_completo(p_curso uuid, p_cat text) returns table(est uuid, valor numeric, pos int)
language plpgsql stable security definer set search_path='' as $$
begin
  if p_cat = 'asistencia' then
    return query select v.est, v.valor, (rank() over (order by v.valor desc))::int from (
      select a.estudiante_id as est, round(100.0 * count(*) filter (where a.estado in ('P','T')) / count(*), 1) as valor
      from public.asistencias a join public.estudiantes e on e.id = a.estudiante_id
      where e.curso_id = p_curso and e.estado = 'aprobado' and a.estado in ('P','T','A')
      group by a.estudiante_id having count(*) >= 5) v;
  elsif p_cat = 'logros' then
    return query select v.est, v.valor, (rank() over (order by v.valor desc))::int from (
      select g.estudiante_id as est, count(*)::numeric as valor
      from public.logros_ganados g join public.estudiantes e on e.id = g.estudiante_id
      where e.curso_id = p_curso and e.estado = 'aprobado' group by g.estudiante_id) v;
  elsif p_cat = 'racha' then
    return query select v.est, v.valor, (rank() over (order by v.valor desc))::int from (
      select e.id as est, (priv.rachas(e.id)).maxima::numeric as valor
      from public.estudiantes e where e.curso_id = p_curso and e.estado = 'aprobado') v where v.valor > 0;
  else
    raise exception 'Categoría inválida';
  end if;
end $$;

-- Evalúa los logros del sistema de un estudiante. Devuelve los que acaba de ganar.
create function priv.evaluar_logros(p_est uuid) returns setof public.logros_def
language plpgsql security definer set search_path='' as $$
declare c uuid; l public.logros_def; ok boolean;
        n_tareas int; r_max int; a_lim int; n_uni int; mejor int; n_est int; nuevos uuid[] := '{}';
begin
  select curso_id into c from public.estudiantes where id = p_est and estado = 'aprobado';
  if c is null then return; end if;
  select count(*) into n_tareas from public.tarea_entregas where estudiante_id = p_est and estado = 'completa';
  select maxima into r_max from priv.rachas(p_est);
  a_lim := priv.asistencia_limpia(p_est);
  select count(*) into n_est from public.estudiantes where curso_id = c and estado = 'aprobado';   -- el ranking premia solo con 10 o más en el curso
  select count(*) into n_uni from public.autoevaluaciones where estudiante_id = p_est;
  -- Para premiar el ranking el valor tiene que ser significativo: 80 % de asistencia, 3 logros o una racha de 5 días.
  select min(x.pos) into mejor from (
    select pos from priv.ranking_completo(c,'asistencia') where est = p_est and valor >= 80
    union all select pos from priv.ranking_completo(c,'logros') where est = p_est and valor >= 3
    union all select pos from priv.ranking_completo(c,'racha') where est = p_est and valor >= 5) x;
  for l in select * from public.logros_def where curso_id is null
           and not exists (select 1 from public.logros_ganados g where g.logro_id = logros_def.id and g.estudiante_id = p_est)
           order by orden loop
    ok := case l.regla when 'tareas' then n_tareas >= l.umbral when 'racha' then r_max >= l.umbral
            when 'asistencia' then a_lim >= l.umbral when 'unidades' then n_uni >= l.umbral
            when 'ranking' then coalesce(mejor, 1000000) <= l.umbral and n_est >= 10 else false end;
    if ok then
      insert into public.logros_ganados(estudiante_id, logro_id, xp_otorgado) values (p_est, l.id, l.xp) on conflict do nothing;
      perform priv.notificar(p_est, 'logro', 'Logro: ' || l.nombre, l.descripcion);
      return next l;
    end if;
  end loop;
end $$;

-- ───────── Acciones del estudiante ─────────
-- Se llama al abrir la app: anota el día de hoy (racha) y devuelve los logros ganados desde la última vez.
create function public.revisar_logros() returns table(id uuid, nombre text, descripcion text, icono text, xp int)
language plpgsql security definer set search_path='' as $$
begin
  if priv.mi_curso() is null then raise exception 'Sin permiso'; end if;
  insert into public.actividad(estudiante_id, fecha) values (auth.uid(), priv.hoy()) on conflict do nothing;
  return query select l.id, l.nombre, l.descripcion, l.icono, l.xp from priv.evaluar_logros(auth.uid()) l;
end $$;

create function public.mi_progreso() returns table(xp_total int, nivel int, racha_actual int, racha_maxima int, logros int,
                                                   avatar text, ranking_visible boolean, tutorial_visto boolean)
language plpgsql stable security definer set search_path='' as $$
declare x int;
begin
  if priv.mi_curso() is null then raise exception 'Sin permiso'; end if;
  x := priv.xp_total(auth.uid());
  return query select x, x / 500 + 1, (priv.rachas(auth.uid())).actual, (priv.rachas(auth.uid())).maxima,
    (select count(*)::int from public.logros_ganados where estudiante_id = auth.uid()),
    e.avatar, e.ranking_visible, e.tutorial_visto from public.estudiantes e where e.id = auth.uid();
end $$;

-- Catálogo para el estudiante: de los logros que no ganó no se muestra nombre, descripción ni ícono.
create function public.mis_logros() returns table(id uuid, ganado boolean, nombre text, descripcion text, icono text, xp int, obtenido_en timestamptz, visto boolean)
language plpgsql stable security definer set search_path='' as $$
declare c uuid := priv.mi_curso();
begin
  if c is null then raise exception 'Sin permiso'; end if;
  return query select d.id, g.estudiante_id is not null,
      case when g.estudiante_id is not null then d.nombre end, case when g.estudiante_id is not null then d.descripcion end,
      case when g.estudiante_id is not null then d.icono end, case when g.estudiante_id is not null then g.xp_otorgado end,
      g.obtenido_en, g.visto
    from public.logros_def d left join public.logros_ganados g on g.logro_id = d.id and g.estudiante_id = auth.uid()
    where d.curso_id is null or d.curso_id = c
    order by (d.curso_id is not null), d.orden, d.nombre;
end $$;

create function public.marcar_logros_vistos() returns void language plpgsql security definer set search_path='' as $$
begin
  if priv.mi_curso() is null then raise exception 'Sin permiso'; end if;
  update public.logros_ganados set visto = true where estudiante_id = auth.uid() and not visto;
end $$;

create function public.elegir_avatar(p_avatar text) returns void language plpgsql security definer set search_path='' as $$
begin
  if priv.mi_curso() is null then raise exception 'Sin permiso'; end if;
  if p_avatar is null or p_avatar !~ '^a([1-9]|1[0-2])$' then raise exception 'Avatar inválido'; end if;
  update public.estudiantes set avatar = p_avatar where id = auth.uid();
end $$;
create function public.ranking_visibilidad(p_visible boolean) returns void language plpgsql security definer set search_path='' as $$
begin
  if priv.mi_curso() is null then raise exception 'Sin permiso'; end if;
  update public.estudiantes set ranking_visible = coalesce(p_visible, true) where id = auth.uid();
end $$;
create function public.tutorial_terminado() returns void language plpgsql security definer set search_path='' as $$
begin
  if priv.mi_curso() is null then raise exception 'Sin permiso'; end if;
  update public.estudiantes set tutorial_visto = true where id = auth.uid();
end $$;

-- Top 10 del curso (solo quienes aceptan aparecer) y la fila propia aunque esté afuera o no quiera aparecer.
create function public.ranking_curso(p_cat text) returns table(posicion int, apodo text, avatar text, valor numeric, soy_yo boolean)
language plpgsql stable security definer set search_path='' as $$
declare c uuid := priv.mi_curso();
begin
  if c is null then raise exception 'Sin permiso'; end if;
  if p_cat is null or p_cat not in ('asistencia','logros','racha') then raise exception 'Categoría inválida'; end if;
  return query select r.pos, e.apodo, e.avatar, r.valor, e.id = auth.uid()
    from priv.ranking_completo(c, p_cat) r join public.estudiantes e on e.id = r.est
    where (e.ranking_visible and r.pos <= 10) or e.id = auth.uid()
    order by r.pos, e.apodo;
end $$;

-- ───────── Docente ─────────
create function public.elegir_avatar_docente(p_avatar text) returns void language plpgsql security definer set search_path='' as $$
begin
  if not priv.es_profe() then raise exception 'Sin permiso'; end if;
  if p_avatar is null or p_avatar !~ '^d[1-6]$' then raise exception 'Avatar inválido'; end if;
  update public.profes set avatar = p_avatar where id = auth.uid();
end $$;

create function public.crear_logro_docente(p_curso uuid, p_nombre text, p_descripcion text, p_icono text, p_xp int) returns uuid
language plpgsql security definer set search_path='' as $$
declare i uuid;
begin
  if not priv.profe_en_curso(p_curso) then raise exception 'Sin permiso'; end if;
  if (select count(*) from public.logros_def where curso_id = p_curso) >= 30 then raise exception 'Hasta 30 logros propios por curso'; end if;
  if p_xp is null or p_xp not in (0,50,100,150,200) then raise exception 'XP inválida'; end if;
  insert into public.logros_def(curso_id, regla, nombre, descripcion, icono, xp)
    values (p_curso, 'manual', trim(p_nombre), trim(p_descripcion), coalesce(p_icono,'estrella'), p_xp) returning id into i;
  insert into priv.auditoria(actor,accion,objeto) values (auth.uid(),'logro_creado',i);
  return i;
end $$;
create function public.borrar_logro_docente(p_logro uuid) returns void language plpgsql security definer set search_path='' as $$
begin
  if not exists (select 1 from public.logros_def where id = p_logro and curso_id is not null and priv.profe_en_curso(curso_id)) then raise exception 'Sin permiso'; end if;
  if exists (select 1 from public.logros_ganados where logro_id = p_logro) then raise exception 'Ese logro ya lo ganó alguien: no se puede borrar'; end if;
  delete from public.logros_def where id = p_logro;
  insert into priv.auditoria(actor,accion,objeto) values (auth.uid(),'logro_borrado',p_logro);
end $$;
create function public.otorgar_logro(p_logro uuid, p_estudiante uuid) returns void language plpgsql security definer set search_path='' as $$
declare l public.logros_def;
begin
  select * into l from public.logros_def where id = p_logro and curso_id is not null;
  if l.id is null or not priv.profe_en_curso(l.curso_id) then raise exception 'Sin permiso'; end if;
  if not exists (select 1 from public.estudiantes where id = p_estudiante and curso_id = l.curso_id and estado = 'aprobado')
  then raise exception 'Ese estudiante no es de este curso'; end if;
  insert into public.logros_ganados(estudiante_id, logro_id, xp_otorgado) values (p_estudiante, l.id, l.xp);
  perform priv.notificar(p_estudiante, 'logro', 'Logro: ' || l.nombre, l.descripcion);
  insert into priv.auditoria(actor,accion,objeto) values (auth.uid(),'logro_otorgado',p_estudiante);
exception when unique_violation then raise exception 'Ya tiene ese logro';
end $$;

-- ───────── Permisos ─────────
revoke all on public.actividad, public.logros_def, public.logros_ganados from public, anon, authenticated;
alter table public.actividad enable row level security;
alter table public.logros_def enable row level security;
alter table public.logros_ganados enable row level security;
grant select on public.logros_def, public.logros_ganados to authenticated;
create policy ver on public.logros_def for select to authenticated using (curso_id is not null and priv.profe_en_curso(curso_id));
create policy ver on public.logros_ganados for select to authenticated using (
  (estudiante_id = auth.uid() and priv.mi_curso() is not null)
  or exists (select 1 from public.estudiantes e where e.id = estudiante_id and priv.profe_en_curso(e.curso_id)));

-- En Supabase las funciones nuevas nacen ejecutables por todos: se quita y se da lo justo.
revoke execute on function priv.rachas(uuid), priv.asistencia_limpia(uuid), priv.xp_total(uuid), priv.ranking_completo(uuid,text),
  priv.evaluar_logros(uuid) from public, anon, authenticated;
revoke execute on function public.revisar_logros(), public.mi_progreso(), public.mis_logros(), public.marcar_logros_vistos(),
  public.elegir_avatar(text), public.ranking_visibilidad(boolean), public.tutorial_terminado(), public.ranking_curso(text),
  public.elegir_avatar_docente(text), public.crear_logro_docente(uuid,text,text,text,int), public.borrar_logro_docente(uuid),
  public.otorgar_logro(uuid,uuid) from public, anon, authenticated;
grant execute on function public.revisar_logros(), public.mi_progreso(), public.mis_logros(), public.marcar_logros_vistos(),
  public.elegir_avatar(text), public.ranking_visibilidad(boolean), public.tutorial_terminado(), public.ranking_curso(text),
  public.elegir_avatar_docente(text), public.crear_logro_docente(uuid,text,text,text,int), public.borrar_logro_docente(uuid),
  public.otorgar_logro(uuid,uuid) to authenticated;

commit;
