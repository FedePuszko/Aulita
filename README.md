# App de seguimiento de trayectoria académica

App para estudiantes de especialidades técnicas: seguimiento de la ruta de aprendizaje, tareas, notas y logros. Pensada para un círculo cerrado (cursos con menores de edad), con privacidad e integridad de datos como prioridad.

**Estado:** diseño y piloto. Nombre a definir.

## Idea
- Una sola app web instalable (PWA) para celular (Android e iPhone) y computadora.
- Roles: estudiante y docente. El estudiante ingresa con código del curso + apodo + PIN, y el docente aprueba cada ingreso. Sin fotos ni nombres reales.
- Estilo "durazno y lila".

## Stack previsto
React + Vite + TypeScript · Supabase (PostgreSQL con RLS, almacenamiento privado) · GitHub. Herramientas abiertas o gratuitas.

## Estructura
- `supabase/migrations/`: esquema de la base de datos (tablas, permisos por fila, funciones).
- `supabase/tests/`: pruebas de acceso indebido sobre una base PostgreSQL local. Ejecutar: `python3 supabase/tests/pruebas.py` (requiere PostgreSQL 16 instalado).
- `demo/`: demos navegables en un solo HTML (abrir en el navegador; los datos quedan en el navegador y son inventados).
- `mockups/`: capturas de las pantallas de la etapa 1.

## Etapas
1. Tareas y notas · 2. Calendario y asistencias · 3. Recorrido y recursos · 4. Gamificación · 5. Foro, cuestionarios y avisos al celular.

## Seguridad y datos de menores
- No subir nunca claves ni el archivo `.env`.
- No cargar datos reales de estudiantes en demos ni en este repositorio.
- Antes de usarla con un curso real hace falta la autorización de la escuela y de las familias.
