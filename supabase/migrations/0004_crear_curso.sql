-- Crear un curso desde la app. Un curso necesita una ruta; hasta la etapa 3 (recorrido) se crea una
-- ruta con el mismo nombre, publicada, y las dos cosas se hacen juntas o no se hace ninguna.
-- Se aplica DESPUÉS de 0001, 0002 y 0003.
begin;

create function public.crear_curso(p_nombre text) returns uuid
language plpgsql security definer set search_path='' as $$
declare r uuid; c uuid; n text := trim(coalesce(p_nombre, ''));
begin
  if not priv.es_profe() then raise exception 'Sin permiso'; end if;
  if length(n) not between 1 and 80 then raise exception 'El nombre del curso tiene de 1 a 80 caracteres'; end if;
  insert into public.rutas(profe_id, nombre, publicada) values (auth.uid(), n, true) returning id into r;
  insert into public.cursos(profe_id, ruta_id, nombre) values (auth.uid(), r, n) returning id into c;
  insert into priv.auditoria(actor, accion, objeto) values (auth.uid(), 'curso_creado', c);
  return c;
end $$;

-- En Supabase las funciones nuevas nacen ejecutables por todos: se quita y se da lo justo.
revoke execute on function public.crear_curso(text) from public, anon, authenticated;
grant execute on function public.crear_curso(text) to authenticated;

commit;
