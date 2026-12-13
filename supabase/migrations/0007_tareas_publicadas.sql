-- Corregir o eliminar una tarea ya publicada (por un error de carga, por ejemplo).
-- Se aplica DESPUÉS de 0001 a 0006.
--
-- Reglas, pensadas para no perjudicar a quienes ya entregaron:
--  * Sin entregas: se puede cambiar todo (se reemplazan checklist y rúbrica).
--  * Con entregas: solo título, consigna y fecha límite. Checklist, rúbrica, XP, nota, bimestre, duración
--    y obligatoriedad quedan fijos: las entregas guardan qué ítems se tildaron y los puntajes de cada criterio.
--  * Si cambia el título, la consigna o la fecha de una tarea publicada, los estudiantes aprobados del curso reciben un aviso.
--  * Eliminar una tarea publicada: solo si nadie entregó.
begin;

alter table public.notificaciones drop constraint notificaciones_tipo_check;
alter table public.notificaciones add constraint notificaciones_tipo_check
  check (tipo in ('tarea_nueva','tarea_corregida','nota','comentario','anuncio','logro','tarea_modificada'));

create or replace function public.editar_tarea(
  p_tarea uuid, p_titulo text, p_consigna text, p_con_nota boolean, p_obligatoria boolean,
  p_fecha date, p_duracion text, p_bimestre int, p_xp int, p_items text[], p_criterios jsonb
) returns void
language plpgsql security definer set search_path='' as $$
declare
  t public.tareas; x jsonb; s text; i int := 0;
  crit jsonb := coalesce(p_criterios, '[]'::jsonb);
  items text[] := coalesce(p_items, '{}'::text[]);
  hay_entregas boolean := false; c uuid; avisar boolean;
begin
  select * into t from public.tareas where id = p_tarea for update;
  if t.id is null or not priv.profe_de_materia(t.materia_id) then raise exception 'Sin permiso'; end if;
  if cardinality(items) > 20 then raise exception 'Hasta 20 ítems de checklist'; end if;
  if jsonb_typeof(crit) <> 'array' or jsonb_array_length(crit) > 10 then raise exception 'Hasta 10 criterios de rúbrica'; end if;

  if t.estado = 'publicada' then
    if p_fecha is null then raise exception 'Falta la fecha límite'; end if;
    if (select coalesce(sum((v->>'peso')::int), 0) from jsonb_array_elements(crit) v) not in (0, 100) then
      raise exception 'Los pesos de la rúbrica tienen que sumar 100';
    end if;
    hay_entregas := exists (select 1 from public.tarea_entregas where tarea_id = p_tarea);
  end if;

  if hay_entregas then
    if coalesce(p_con_nota, true) is distinct from t.con_nota
       or coalesce(p_obligatoria, true) is distinct from t.obligatoria
       or coalesce(p_duracion, 'semanal') is distinct from t.duracion
       or p_bimestre is distinct from t.bimestre
       or coalesce(p_xp, 0) is distinct from t.xp
       or (select coalesce(array_agg(trim(v) order by n), '{}'::text[]) from unnest(items) with ordinality u(v, n))
          is distinct from (select coalesce(array_agg(texto order by orden), '{}'::text[]) from public.tarea_items where tarea_id = p_tarea)
       or (select coalesce(jsonb_agg(jsonb_build_object('nombre', trim(v->>'nombre'), 'peso', (v->>'peso')::int,
                                                       'descripcion', coalesce(v->>'descripcion', '')) order by n), '[]'::jsonb)
             from jsonb_array_elements(crit) with ordinality u(v, n))
          is distinct from (select coalesce(jsonb_agg(jsonb_build_object('nombre', nombre, 'peso', peso, 'descripcion', descripcion) order by orden), '[]'::jsonb)
             from public.tarea_criterios where tarea_id = p_tarea)
    then
      raise exception 'Con entregas solo se puede cambiar título, consigna y fecha límite';
    end if;
    update public.tareas set titulo = trim(p_titulo), consigna = coalesce(p_consigna, ''), fecha_limite = p_fecha where id = p_tarea;
  else
    update public.tareas set titulo = trim(p_titulo), consigna = coalesce(p_consigna, ''), con_nota = coalesce(p_con_nota, true),
           obligatoria = coalesce(p_obligatoria, true), fecha_limite = p_fecha, duracion = coalesce(p_duracion, 'semanal'),
           bimestre = p_bimestre, xp = coalesce(p_xp, 0)
     where id = p_tarea;

    delete from public.tarea_items where tarea_id = p_tarea;
    foreach s in array items loop
      i := i + 1;
      insert into public.tarea_items(tarea_id, orden, texto) values (p_tarea, i, trim(s));
    end loop;

    delete from public.tarea_criterios where tarea_id = p_tarea;
    i := 0;
    for x in select * from jsonb_array_elements(crit) loop
      i := i + 1;
      insert into public.tarea_criterios(tarea_id, orden, nombre, peso, descripcion)
        values (p_tarea, i, trim(x->>'nombre'), (x->>'peso')::int, coalesce(x->>'descripcion', ''));
    end loop;
  end if;

  avisar := t.estado = 'publicada' and (trim(p_titulo) is distinct from t.titulo
            or coalesce(p_consigna, '') is distinct from t.consigna or p_fecha is distinct from t.fecha_limite);
  if avisar then
    select curso_id into c from public.materias where id = t.materia_id;
    insert into public.notificaciones(estudiante_id, tipo, titulo, detalle)
      select e.id, 'tarea_modificada', 'Tarea modificada: ' || left(trim(p_titulo), 80),
             (select nombre from public.materias where id = t.materia_id) || ' · vence ' || to_char(p_fecha, 'DD/MM')
      from public.estudiantes e where e.curso_id = c and e.estado = 'aprobado';
  end if;

  insert into priv.auditoria(actor, accion, objeto) values (auth.uid(), 'tarea_editada', p_tarea);
end $$;

revoke execute on function public.editar_tarea(uuid,text,text,boolean,boolean,date,text,int,int,text[],jsonb) from public, anon, authenticated;
grant execute on function public.editar_tarea(uuid,text,text,boolean,boolean,date,text,int,int,text[],jsonb) to authenticated;

-- Eliminar una tarea (borrador o publicada). Con entregas no: se perderían las correcciones de los estudiantes.
create function public.eliminar_tarea(p_tarea uuid) returns void
language plpgsql security definer set search_path='' as $$
declare t public.tareas;
begin
  select * into t from public.tareas where id = p_tarea for update;
  if t.id is null or not priv.profe_de_materia(t.materia_id) then raise exception 'Sin permiso'; end if;
  if exists (select 1 from public.tarea_entregas where tarea_id = p_tarea) then
    raise exception 'La tarea ya tiene entregas: no se puede eliminar';
  end if;
  delete from public.tareas where id = p_tarea;
  insert into priv.auditoria(actor, accion, objeto) values (auth.uid(), 'tarea_eliminada', p_tarea);
end $$;

revoke execute on function public.eliminar_tarea(uuid) from public, anon, authenticated;
grant execute on function public.eliminar_tarea(uuid) to authenticated;

commit;
