-- Editar un borrador: se cambian los datos y se reemplazan checklist y rúbrica en un solo paso
-- (o se guarda todo o no se cambia nada). Solo borradores: una tarea publicada ya la ven los estudiantes.
-- Se aplica DESPUÉS de 0001 a 0005.
begin;

create function public.editar_tarea(
  p_tarea uuid, p_titulo text, p_consigna text, p_con_nota boolean, p_obligatoria boolean,
  p_fecha date, p_duracion text, p_bimestre int, p_xp int, p_items text[], p_criterios jsonb
) returns void
language plpgsql security definer set search_path='' as $$
declare t public.tareas; x jsonb; s text; i int := 0; crit jsonb := coalesce(p_criterios, '[]'::jsonb);
begin
  select * into t from public.tareas where id = p_tarea for update;
  if t.id is null or not priv.profe_de_materia(t.materia_id) then raise exception 'Sin permiso'; end if;
  if t.estado <> 'borrador' then raise exception 'Solo se pueden editar borradores'; end if;
  if cardinality(coalesce(p_items, '{}'::text[])) > 20 then raise exception 'Hasta 20 ítems de checklist'; end if;
  if jsonb_typeof(crit) <> 'array' or jsonb_array_length(crit) > 10 then raise exception 'Hasta 10 criterios de rúbrica'; end if;

  update public.tareas set titulo = trim(p_titulo), consigna = coalesce(p_consigna, ''), con_nota = coalesce(p_con_nota, true),
         obligatoria = coalesce(p_obligatoria, true), fecha_limite = p_fecha, duracion = coalesce(p_duracion, 'semanal'),
         bimestre = p_bimestre, xp = coalesce(p_xp, 0)
   where id = p_tarea;

  delete from public.tarea_items where tarea_id = p_tarea;
  foreach s in array coalesce(p_items, '{}'::text[]) loop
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

  insert into priv.auditoria(actor, accion, objeto) values (auth.uid(), 'tarea_editada', p_tarea);
end $$;

-- En Supabase las funciones nuevas nacen ejecutables por todos: se quita y se da lo justo.
revoke execute on function public.editar_tarea(uuid,text,text,boolean,boolean,date,text,int,int,text[],jsonb) from public, anon, authenticated;
grant execute on function public.editar_tarea(uuid,text,text,boolean,boolean,date,text,int,int,text[],jsonb) to authenticated;

commit;
