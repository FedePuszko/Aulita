-- Crear una tarea con su checklist y su rúbrica en un solo paso: o se guarda todo o no se guarda nada.
-- Se aplica DESPUÉS de 0001 a 0004. La tarea queda en borrador; se publica con publicar_tarea.
begin;

create function public.crear_tarea(
  p_materia uuid, p_titulo text, p_consigna text, p_con_nota boolean, p_obligatoria boolean,
  p_fecha date, p_duracion text, p_bimestre int, p_xp int, p_items text[], p_criterios jsonb
) returns uuid
language plpgsql security definer set search_path='' as $$
declare t uuid; x jsonb; s text; i int := 0; crit jsonb := coalesce(p_criterios, '[]'::jsonb);
begin
  if not priv.profe_de_materia(p_materia) then raise exception 'Sin permiso'; end if;
  if cardinality(coalesce(p_items, '{}'::text[])) > 20 then raise exception 'Hasta 20 ítems de checklist'; end if;
  if jsonb_typeof(crit) <> 'array' or jsonb_array_length(crit) > 10 then raise exception 'Hasta 10 criterios de rúbrica'; end if;

  insert into public.tareas(materia_id, titulo, consigna, con_nota, obligatoria, fecha_limite, duracion, bimestre, xp)
    values (p_materia, trim(p_titulo), coalesce(p_consigna, ''), coalesce(p_con_nota, true), coalesce(p_obligatoria, true),
            p_fecha, coalesce(p_duracion, 'semanal'), p_bimestre, coalesce(p_xp, 0))
    returning id into t;

  foreach s in array coalesce(p_items, '{}'::text[]) loop
    i := i + 1;
    insert into public.tarea_items(tarea_id, orden, texto) values (t, i, trim(s));
  end loop;

  i := 0;
  for x in select * from jsonb_array_elements(crit) loop
    i := i + 1;
    insert into public.tarea_criterios(tarea_id, orden, nombre, peso, descripcion)
      values (t, i, trim(x->>'nombre'), (x->>'peso')::int, coalesce(x->>'descripcion', ''));
  end loop;

  insert into priv.auditoria(actor, accion, objeto) values (auth.uid(), 'tarea_creada', t);
  return t;
end $$;

-- En Supabase las funciones nuevas nacen ejecutables por todos: se quita y se da lo justo.
revoke execute on function public.crear_tarea(uuid,text,text,boolean,boolean,date,text,int,int,text[],jsonb) from public, anon, authenticated;
grant execute on function public.crear_tarea(uuid,text,text,boolean,boolean,date,text,int,int,text[],jsonb) to authenticated;

commit;
