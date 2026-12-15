-- Etapa 5 · Foro por tarea con moderación, cuestionarios (opción múltiple y a desarrollar) y avisos al celular.
-- Se aplica DESPUÉS de 0001 a 0010.
-- Todo se maneja con funciones: las tablas nuevas no se leen ni se escriben directo desde la app.
begin;

-- ═════════ Foro ═════════
-- Abierto a todo el curso (con apodos), solo texto: sin archivos, enlaces, correos ni teléfonos.
create table public.foro_mensajes (
  id uuid primary key default gen_random_uuid(),
  tarea_id uuid not null references public.tareas on delete cascade,
  estudiante_id uuid references public.estudiantes on delete cascade,
  profe_id uuid references public.profes,
  texto text not null check (length(trim(texto)) between 1 and 300),
  creado_en timestamptz not null default now(),
  check (num_nonnulls(estudiante_id, profe_id) = 1)
);
create index on public.foro_mensajes (tarea_id, creado_en);
create index on public.foro_mensajes (estudiante_id, creado_en);
-- "Avisar al profe": un estudiante marca un mensaje para que el docente lo revise.
create table public.foro_avisos (
  mensaje_id uuid not null references public.foro_mensajes on delete cascade,
  estudiante_id uuid not null references public.estudiantes on delete cascade,
  creado_en timestamptz not null default now(),
  primary key (mensaje_id, estudiante_id)
);

create function priv.foro_prohibido(m text) returns text language sql immutable set search_path='' as $$
  select case
    when m ~* '(https?:|ftp:|www\.|://)' or m ~* '[a-z0-9-]+\.(com|net|org|ar|io|gg|me|ly|xyz|app|dev|co|tv|gov|edu|info|link|site)([^a-z0-9]|$)'
      then 'No se pueden compartir enlaces'
    when m ~* '[^[:space:]@]+@[^[:space:]@]+\.[a-z]{2,}' then 'No se pueden compartir correos'
    when m ~ '(\d[ .-]?){8,}' then 'No se pueden compartir teléfonos ni números largos'
  end $$;

create function public.foro_publicar(p_tarea uuid, p_texto text) returns uuid
language plpgsql security definer set search_path='' as $$
declare t public.tareas; es_prof boolean; i uuid; m text := trim(coalesce(p_texto,'')); e text;
begin
  select * into t from public.tareas where id = p_tarea;
  if t.id is null or not priv.ve_tarea(p_tarea) then raise exception 'Sin permiso'; end if;
  es_prof := priv.profe_de_materia(t.materia_id);
  if length(m) not between 1 and 300 then raise exception 'El mensaje va de 1 a 300 caracteres'; end if;
  e := priv.foro_prohibido(m);
  if e is not null then raise exception '%', e; end if;
  if not es_prof and (select count(*) from public.foro_mensajes x where x.estudiante_id = auth.uid() and x.creado_en > now() - interval '10 minutes') >= 8
  then raise exception 'Estás escribiendo muy rápido: esperá unos minutos'; end if;
  insert into public.foro_mensajes(tarea_id, estudiante_id, profe_id, texto)
    values (p_tarea, case when es_prof then null else auth.uid() end, case when es_prof then auth.uid() end, m) returning id into i;
  return i;
end $$;

create function public.foro_listar(p_tarea uuid)
returns table(id uuid, autor text, avatar text, es_profe boolean, texto text, creado_en timestamptz, mio boolean, avisos int)
language plpgsql stable security definer set search_path='' as $$
declare es_prof boolean;
begin
  if not priv.ve_tarea(p_tarea) then raise exception 'Sin permiso'; end if;
  es_prof := priv.profe_de_tarea(p_tarea);
  return query select x.id, x.autor, x.avatar, x.es_profe, x.texto, x.creado_en, x.mio, x.avisos from (
    select m.id, coalesce(e.apodo, 'Profe ' || p.nombre) as autor, coalesce(e.avatar, p.avatar) as avatar, m.profe_id is not null as es_profe,
           m.texto, m.creado_en, coalesce(m.estudiante_id, m.profe_id) = auth.uid() as mio,
           case when es_prof then (select count(*)::int from public.foro_avisos a where a.mensaje_id = m.id) else 0 end as avisos
    from public.foro_mensajes m left join public.estudiantes e on e.id = m.estudiante_id left join public.profes p on p.id = m.profe_id
    where m.tarea_id = p_tarea order by m.creado_en desc limit 200) x
    order by x.creado_en;
end $$;

-- El docente borra cualquier mensaje de su materia; el estudiante, solo los suyos.
create function public.foro_borrar(p_mensaje uuid) returns void
language plpgsql security definer set search_path='' as $$
declare m public.foro_mensajes;
begin
  select * into m from public.foro_mensajes where id = p_mensaje;
  if m.id is null then raise exception 'Sin permiso'; end if;
  if priv.profe_de_tarea(m.tarea_id) then
    insert into priv.auditoria(actor,accion,objeto) values (auth.uid(),'foro_borrado',m.id);
  elsif not (m.estudiante_id = auth.uid() and priv.mi_curso() is not null and priv.ve_tarea(m.tarea_id)) then
    raise exception 'Sin permiso';
  end if;
  delete from public.foro_mensajes where id = p_mensaje;
end $$;

create function public.foro_avisar(p_mensaje uuid) returns void
language plpgsql security definer set search_path='' as $$
declare m public.foro_mensajes;
begin
  select * into m from public.foro_mensajes where id = p_mensaje;
  if m.id is null or priv.mi_curso() is null or not priv.ve_tarea(m.tarea_id) then raise exception 'Sin permiso'; end if;
  if m.estudiante_id = auth.uid() then raise exception 'Es tu propio mensaje: podés borrarlo'; end if;
  if (select count(*) from public.foro_avisos a where a.estudiante_id = auth.uid() and a.creado_en > now() - interval '1 day') >= 20
  then raise exception 'Llegaste al máximo de avisos de hoy'; end if;
  insert into public.foro_avisos(mensaje_id, estudiante_id) values (p_mensaje, auth.uid()) on conflict do nothing;
end $$;

-- El docente da por revisado un mensaje avisado (se limpian los avisos; el mensaje queda).
create function public.foro_resolver(p_mensaje uuid) returns void
language plpgsql security definer set search_path='' as $$
declare t uuid;
begin
  select tarea_id into t from public.foro_mensajes where id = p_mensaje;
  if t is null or not priv.profe_de_tarea(t) then raise exception 'Sin permiso'; end if;
  delete from public.foro_avisos where mensaje_id = p_mensaje;
end $$;

-- Para el docente: mensajes y avisos pendientes por tarea de una materia.
create function public.foro_resumen(p_materia uuid) returns table(tarea_id uuid, mensajes int, avisos int)
language plpgsql stable security definer set search_path='' as $$
begin
  if not priv.profe_de_materia(p_materia) then raise exception 'Sin permiso'; end if;
  return query select t.id, (select count(*)::int from public.foro_mensajes m where m.tarea_id = t.id),
                      (select count(*)::int from public.foro_avisos a join public.foro_mensajes m on m.id = a.mensaje_id where m.tarea_id = t.id)
               from public.tareas t where t.materia_id = p_materia;
end $$;

-- ═════════ Cuestionarios ═════════
alter table public.tareas add column cuestionario boolean not null default false;
create table public.cuestionario_preguntas (
  id uuid primary key default gen_random_uuid(),
  tarea_id uuid not null references public.tareas on delete cascade,
  orden int not null,
  tipo text not null check (tipo in ('multiple','desarrollo')),
  enunciado text not null check (length(trim(enunciado)) between 1 and 300)
);
create index on public.cuestionario_preguntas (tarea_id, orden);
create table public.cuestionario_opciones (
  id uuid primary key default gen_random_uuid(),
  pregunta_id uuid not null references public.cuestionario_preguntas on delete cascade,
  orden int not null,
  texto text not null check (length(trim(texto)) between 1 and 100),
  correcta boolean not null default false
);
create index on public.cuestionario_opciones (pregunta_id);
create table public.cuestionario_respuestas (
  estudiante_id uuid not null references public.estudiantes on delete cascade,
  pregunta_id uuid not null references public.cuestionario_preguntas on delete cascade,
  opcion_id uuid references public.cuestionario_opciones on delete cascade,
  texto text check (length(texto) <= 2000),
  primary key (estudiante_id, pregunta_id)
);

-- Una tarea con cuestionario solo se entrega respondiéndolo en la app (no con archivos).
create function priv.entrega_cuestionario() returns trigger language plpgsql security definer set search_path='' as $$
begin
  if new.estado = 'entregada' and coalesce(current_setting('aulita.cuestionario', true), '') <> '1'
     and exists (select 1 from public.tareas where id = new.tarea_id and cuestionario)
  then raise exception 'Esta tarea es un cuestionario: se responde en la app'; end if;
  return new;
end $$;
create trigger entregas_cuestionario before insert or update on public.tarea_entregas for each row execute function priv.entrega_cuestionario();

-- Reemplaza todas las preguntas de la tarea. Solo mientras no haya entregas.
-- p_preguntas: [{tipo:'multiple', enunciado, opciones:[{texto, correcta}]}, {tipo:'desarrollo', enunciado}]
create function public.cuestionario_guardar(p_tarea uuid, p_preguntas jsonb) returns void
language plpgsql security definer set search_path='' as $$
declare t public.tareas; q jsonb; o jsonb; n int := 0; k int; nc int; pid uuid; ps jsonb := coalesce(p_preguntas, '[]'::jsonb);
begin
  select * into t from public.tareas where id = p_tarea;
  if t.id is null or not priv.profe_de_materia(t.materia_id) then raise exception 'Sin permiso'; end if;
  if priv.tiene_entregas(p_tarea) then raise exception 'La tarea ya tiene entregas: el cuestionario no se puede cambiar'; end if;
  if jsonb_typeof(ps) <> 'array' or jsonb_array_length(ps) > 30 then raise exception 'Hasta 30 preguntas'; end if;
  delete from public.cuestionario_preguntas where tarea_id = p_tarea;
  for q in select * from jsonb_array_elements(ps) loop
    n := n + 1;
    if q->>'tipo' is null or q->>'tipo' not in ('multiple','desarrollo') then raise exception 'Tipo de pregunta inválido'; end if;
    if length(trim(coalesce(q->>'enunciado',''))) not between 1 and 300 then raise exception 'Cada pregunta lleva un enunciado de hasta 300 caracteres'; end if;
    insert into public.cuestionario_preguntas(tarea_id, orden, tipo, enunciado) values (p_tarea, n, q->>'tipo', trim(q->>'enunciado')) returning id into pid;
    if q->>'tipo' = 'multiple' then
      if jsonb_typeof(q->'opciones') <> 'array' or jsonb_array_length(q->'opciones') not between 2 and 6 then raise exception 'Cada pregunta de opción múltiple lleva de 2 a 6 opciones'; end if;
      k := 0; nc := 0;
      for o in select * from jsonb_array_elements(q->'opciones') loop
        k := k + 1;
        if length(trim(coalesce(o->>'texto',''))) not between 1 and 100 then raise exception 'Cada opción va de 1 a 100 caracteres'; end if;
        if coalesce((o->>'correcta')::boolean, false) then nc := nc + 1; end if;
        insert into public.cuestionario_opciones(pregunta_id, orden, texto, correcta) values (pid, k, trim(o->>'texto'), coalesce((o->>'correcta')::boolean, false));
      end loop;
      if nc <> 1 then raise exception 'Cada pregunta de opción múltiple tiene exactamente una opción correcta'; end if;
    end if;
  end loop;
  update public.tareas set cuestionario = (n > 0) where id = p_tarea;
  insert into priv.auditoria(actor,accion,objeto) values (auth.uid(),'cuestionario_guardado',p_tarea);
end $$;

-- Para el estudiante (y el docente): las preguntas sin la respuesta correcta.
create function public.cuestionario_ver(p_tarea uuid) returns table(pregunta uuid, orden int, tipo text, enunciado text, opciones jsonb)
language plpgsql stable security definer set search_path='' as $$
begin
  if not priv.ve_tarea(p_tarea) then raise exception 'Sin permiso'; end if;
  return query select q.id, q.orden, q.tipo, q.enunciado,
    coalesce((select jsonb_agg(jsonb_build_object('id', o.id, 'texto', o.texto) order by o.orden) from public.cuestionario_opciones o where o.pregunta_id = q.id), '[]'::jsonb)
    from public.cuestionario_preguntas q where q.tarea_id = p_tarea order by q.orden;
end $$;
-- Solo docente: con la marca de la opción correcta, para editar.
create function public.cuestionario_editar(p_tarea uuid) returns table(pregunta uuid, orden int, tipo text, enunciado text, opciones jsonb)
language plpgsql stable security definer set search_path='' as $$
begin
  if not priv.profe_de_tarea(p_tarea) then raise exception 'Sin permiso'; end if;
  return query select q.id, q.orden, q.tipo, q.enunciado,
    coalesce((select jsonb_agg(jsonb_build_object('id', o.id, 'texto', o.texto, 'correcta', o.correcta) order by o.orden) from public.cuestionario_opciones o where o.pregunta_id = q.id), '[]'::jsonb)
    from public.cuestionario_preguntas q where q.tarea_id = p_tarea order by q.orden;
end $$;

-- p_respuestas: [{pregunta, opcion}] para opción múltiple y [{pregunta, texto}] para las de desarrollo; una por pregunta.
-- Si todas son de opción múltiple se corrige sola: nota = 10 * aciertos / preguntas (mínimo 1) y se da el XP de la tarea.
-- Si hay alguna a desarrollar queda "entregada" para que el docente la corrija.
create function public.cuestionario_enviar(p_tarea uuid, p_respuestas jsonb) returns jsonb
language plpgsql security definer set search_path='' as $$
declare t public.tareas; e public.tarea_entregas; r jsonb; q public.cuestionario_preguntas; seen uuid[] := '{}'; total int;
        multi int := 0; acier int := 0; desa int := 0; auto boolean; v_nota numeric; m text; texto text;
begin
  select * into t from public.tareas where id = p_tarea;
  if t.id is null or t.estado <> 'publicada' or t.archivada or not t.cuestionario or not priv.alumno_de_materia(t.materia_id) then raise exception 'Sin permiso'; end if;
  if jsonb_typeof(coalesce(p_respuestas, 'null'::jsonb)) <> 'array' then raise exception 'Respuestas inválidas'; end if;
  select count(*) into total from public.cuestionario_preguntas where tarea_id = p_tarea;
  if jsonb_array_length(p_respuestas) <> total then raise exception 'Respondé todas las preguntas'; end if;
  for r in select * from jsonb_array_elements(p_respuestas) loop
    select * into q from public.cuestionario_preguntas x where x.id = (r->>'pregunta')::uuid and x.tarea_id = p_tarea;
    if q.id is null or q.id = any(seen) then raise exception 'Respuestas inválidas'; end if;
    seen := seen || q.id;
    if q.tipo = 'multiple' then
      multi := multi + 1;
      if not exists (select 1 from public.cuestionario_opciones o where o.id = (r->>'opcion')::uuid and o.pregunta_id = q.id) then raise exception 'Elegí una opción en cada pregunta'; end if;
      if exists (select 1 from public.cuestionario_opciones o where o.id = (r->>'opcion')::uuid and o.correcta) then acier := acier + 1; end if;
    else
      desa := desa + 1; texto := trim(coalesce(r->>'texto', ''));
      if length(texto) not between 1 and 2000 then raise exception 'Escribí tu respuesta (hasta 2000 caracteres)'; end if;
    end if;
  end loop;
  perform set_config('aulita.cuestionario', '1', true);
  select * into e from public.tarea_entregas where tarea_id = p_tarea and estudiante_id = auth.uid() for update;
  if e.id is not null and e.estado <> 'a_corregir' then raise exception 'Ya está entregada o completa'; end if;
  auto := desa = 0;
  v_nota := case when auto and t.con_nota then greatest(1, round(10.0 * acier / multi, 1)) end;
  if e.id is null then
    insert into public.tarea_entregas(tarea_id, estudiante_id, estado, nota, xp_otorgado, corregida_en)
      values (p_tarea, auth.uid(), case when auto then 'completa' else 'entregada' end, v_nota, case when auto then t.xp else 0 end, case when auto then now() end)
      returning * into e;
  else
    update public.tarea_entregas set estado = case when auto then 'completa' else 'entregada' end, envio = envio + 1, nota = v_nota,
           entregada_en = now(), corregida_en = case when auto then now() end,
           xp_otorgado = case when auto and xp_otorgado = 0 then t.xp else xp_otorgado end
     where id = e.id returning * into e;
  end if;
  delete from public.cuestionario_respuestas where estudiante_id = auth.uid() and pregunta_id in (select id from public.cuestionario_preguntas where tarea_id = p_tarea);
  for r in select * from jsonb_array_elements(p_respuestas) loop
    select * into q from public.cuestionario_preguntas x where x.id = (r->>'pregunta')::uuid;
    insert into public.cuestionario_respuestas(estudiante_id, pregunta_id, opcion_id, texto)
      values (auth.uid(), q.id, case when q.tipo = 'multiple' then (r->>'opcion')::uuid end, case when q.tipo = 'desarrollo' then trim(r->>'texto') end);
  end loop;
  if auto then
    if t.con_nota then perform priv.recalcular_nota(auth.uid(), t.materia_id, t.bimestre); end if;
    select nombre into m from public.materias where id = t.materia_id;
    perform priv.notificar(auth.uid(), case when t.con_nota then 'nota' else 'tarea_corregida' end,
      case when t.con_nota then 'Nueva nota: ' else 'Tarea completa: ' end || t.titulo,
      case when t.con_nota then 'Sacaste ' || v_nota || ' en ' || m else '+' || t.xp || ' XP en ' || m end);
  end if;
  return jsonb_build_object('estado', e.estado, 'aciertos', acier, 'total', multi, 'nota', e.nota);
end $$;

-- Solo docente: lo que respondió un estudiante, con la marca de si acertó.
create function public.cuestionario_respuestas_de(p_tarea uuid, p_estudiante uuid)
returns table(orden int, tipo text, enunciado text, opcion text, acerto boolean, texto text)
language plpgsql stable security definer set search_path='' as $$
begin
  if not priv.profe_de_tarea(p_tarea) then raise exception 'Sin permiso'; end if;
  return query select q.orden, q.tipo, q.enunciado, o.texto, case when q.tipo = 'multiple' then coalesce(o.correcta, false) end, r.texto
    from public.cuestionario_preguntas q
    left join public.cuestionario_respuestas r on r.pregunta_id = q.id and r.estudiante_id = p_estudiante
    left join public.cuestionario_opciones o on o.id = r.opcion_id
    where q.tarea_id = p_tarea order by q.orden;
end $$;

-- ═════════ Avisos al celular ═════════
-- Cada dispositivo guarda su suscripción. El envío lo hace una función del servidor (ver supabase/functions/enviar-push),
-- que respeta la opción de silenciar avisos del estudiante.
create table public.push_suscripciones (
  id uuid primary key default gen_random_uuid(),
  estudiante_id uuid not null references public.estudiantes on delete cascade,
  endpoint text not null unique check (endpoint ~ '^https://[^[:space:]]+$' and length(endpoint) between 15 and 500),
  p256dh text not null check (length(p256dh) between 20 and 200),
  auth text not null check (length(auth) between 8 and 100),
  creado_en timestamptz not null default now()
);
create index on public.push_suscripciones (estudiante_id);

create function public.guardar_suscripcion(p_endpoint text, p_p256dh text, p_auth text) returns void
language plpgsql security definer set search_path='' as $$
begin
  if priv.mi_curso() is null then raise exception 'Sin permiso'; end if;
  if (select count(*) from public.push_suscripciones where estudiante_id = auth.uid() and endpoint <> coalesce(p_endpoint,'')) >= 5
  then raise exception 'Hasta 5 dispositivos con avisos'; end if;
  insert into public.push_suscripciones(estudiante_id, endpoint, p256dh, auth) values (auth.uid(), p_endpoint, p_p256dh, p_auth)
    on conflict (endpoint) do update set estudiante_id = excluded.estudiante_id, p256dh = excluded.p256dh, auth = excluded.auth;
end $$;
create function public.borrar_suscripcion(p_endpoint text) returns void
language plpgsql security definer set search_path='' as $$
begin
  if priv.mi_curso() is null then raise exception 'Sin permiso'; end if;
  delete from public.push_suscripciones where endpoint = p_endpoint and estudiante_id = auth.uid();
end $$;

-- Solo servidor: las suscripciones de un estudiante, salvo que haya silenciado los avisos o ya no esté aprobado.
create function public.srv_suscripciones(p_estudiante uuid) returns table(endpoint text, p256dh text, auth text)
language sql stable security definer set search_path='' as $$
  select s.endpoint, s.p256dh, s.auth from public.push_suscripciones s join public.estudiantes e on e.id = s.estudiante_id
  where s.estudiante_id = p_estudiante and e.estado = 'aprobado' and not e.avisos_silenciados $$;
-- Solo servidor: quita una suscripción vencida (el servicio de avisos respondió 404 o 410).
create function public.srv_quitar_suscripcion(p_endpoint text) returns void
language sql security definer set search_path='' as $$ delete from public.push_suscripciones where endpoint = p_endpoint $$;

-- ═════════ Permisos ═════════
revoke all on public.foro_mensajes, public.foro_avisos, public.cuestionario_preguntas, public.cuestionario_opciones,
  public.cuestionario_respuestas, public.push_suscripciones from public, anon, authenticated;
alter table public.foro_mensajes enable row level security;
alter table public.foro_avisos enable row level security;
alter table public.cuestionario_preguntas enable row level security;
alter table public.cuestionario_opciones enable row level security;
alter table public.cuestionario_respuestas enable row level security;
alter table public.push_suscripciones enable row level security;

revoke execute on function priv.foro_prohibido(text), priv.entrega_cuestionario() from public, anon, authenticated;
revoke execute on function public.foro_publicar(uuid,text), public.foro_listar(uuid), public.foro_borrar(uuid), public.foro_avisar(uuid),
  public.foro_resolver(uuid), public.foro_resumen(uuid), public.cuestionario_guardar(uuid,jsonb), public.cuestionario_ver(uuid),
  public.cuestionario_editar(uuid), public.cuestionario_enviar(uuid,jsonb), public.cuestionario_respuestas_de(uuid,uuid),
  public.guardar_suscripcion(text,text,text), public.borrar_suscripcion(text),
  public.srv_suscripciones(uuid), public.srv_quitar_suscripcion(text) from public, anon, authenticated;
grant execute on function public.foro_publicar(uuid,text), public.foro_listar(uuid), public.foro_borrar(uuid), public.foro_avisar(uuid),
  public.foro_resolver(uuid), public.foro_resumen(uuid), public.cuestionario_guardar(uuid,jsonb), public.cuestionario_ver(uuid),
  public.cuestionario_editar(uuid), public.cuestionario_enviar(uuid,jsonb), public.cuestionario_respuestas_de(uuid,uuid),
  public.guardar_suscripcion(text,text,text), public.borrar_suscripcion(text) to authenticated;
grant execute on function public.srv_suscripciones(uuid), public.srv_quitar_suscripcion(text) to service_role;

commit;
