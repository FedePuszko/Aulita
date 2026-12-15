# 🎓 Aulita

App para estudiantes de especialidades técnicas: seguimiento de la ruta de aprendizaje, tareas, notas y logros. Pensada para un círculo cerrado (cursos con menores de edad), con la privacidad y la integridad de los datos como prioridad.

> **Estado:** diseño y base de datos listas para la etapa 1. Todavía no hay app instalable. El nombre "Aulita" es provisorio.

## ✨ Idea

- Una sola app web instalable (PWA) para celular (Android e iPhone) y computadora.
- Dos roles: **estudiante** y **docente**.
- El estudiante ingresa con **código del curso + apodo + PIN**, y el docente aprueba cada ingreso. Sin fotos ni nombres reales.
- Los docentes arman los cursos, las materias, las tareas y las rutas desde la app.
- Estilo "durazno y lila", con XP (500 por nivel) y logros.

## 🧰 Stack

React + Vite + TypeScript · Supabase (PostgreSQL con RLS, almacenamiento privado, Edge Functions) · GitHub. Solo herramientas abiertas o gratuitas.

## 🗺️ Roadmap

### Base y diseño
- [x] Diseño de las 20 pantallas de la etapa 1 (estudiante y docente, celular y PC)
- [x] Demo navegable de la etapa 1
- [x] Base de datos inicial: cursos, estudiantes, rutas, logros y entregas (`0001`)
- [x] Permisos por fila y pruebas de acceso indebido
- [x] Base de la etapa 1: materias, tareas, entregas, comentarios privados, notas, anuncios y avisos (`0002`)
- [x] Ingreso en el servidor: alta, PIN, reinicio de PIN y límite por IP (`0003` + Edge Function)
- [x] Probar la base y la función de ingreso en un proyecto Supabase real (alta, aprobación, ingreso, reinicio de PIN y segundo factor docente funcionando)
- [x] Esqueleto de la app (React + Vite + PWA) con ingreso de estudiantes y docentes y panel docente básico

### Etapa 1 · Tareas y notas
- [x] Alta e ingreso del estudiante (probado con Supabase real)
- [x] Aprobación de ingresos, desbloqueo y reinicio de PIN (docente)
- [x] Crear cursos y materias desde la app (docente)
- [x] Materias y tareas con checklist y rúbrica, editar y eliminar tareas, también las ya publicadas (docente)
- [x] Ver las tareas publicadas, con filtros por estado, y entregar hasta 3 archivos (estudiante)
- [x] Entregas de cada tarea y corrección con rúbrica, nota y devolución (docente)
- [x] Comentarios privados por tarea
- [x] Notas por bimestre y final
- [x] Anuncios y campana de avisos

### Etapa 2 · Calendario y asistencias
- [x] Calendario con vistas de día, semana, mes y bimestre, y días sin clase
- [x] Asistencias P/A/T/J por materia, aviso de falta o tarde, promedio del curso

### Etapa 3 · Recorrido y recursos
- [x] Recorrido por unidades con subtemas y fechas, y autoevaluación 1 a 5 (estudiante y docente)
- [x] Recursos por materia en 5 categorías (enlaces https)
- [x] Progreso por estudiante (docente); material por tarea; archivar materias y tareas; elegir docente de una materia

### Etapa 4 · Gamificación
- [x] XP y niveles (30 niveles con título y color, avatares)
- [x] Logros del sistema y logros armados por el docente
- [x] Rachas (no cuentan fines de semana, feriados ni días sin clase)
- [x] Ranking de los 10 primeros, con opción de no aparecer

### Etapa 5 · Foro, cuestionarios y avisos
- [x] Foro abierto a todo el curso
- [x] Cuestionarios (opción múltiple automática y a desarrollar)
- [x] Avisos al celular (requiere configurar el servidor, ver abajo), que se pueden silenciar desde la app

### Antes de usarla con un curso real
- [ ] Autorización de la escuela y de las familias
- [ ] Prueba en un iPhone y un Android reales
- [ ] Prueba piloto con un curso

### Fuera del alcance
Uso público o abierto · fotos de los usuarios · publicación en tiendas de apps (se evalúa más adelante) · servicios pagos.

## 📁 Estructura

```
supabase/
  migrations/   esquema de la base: 0001 base, 0002 etapa 1, 0003 ingreso, 0004 crear curso, 0005 crear tarea, 0006 editar tarea, 0007 tareas publicadas, 0008 calendario y asistencias, 0009 archivar, recorrido y recursos, 0010 gamificación, 0011 foro, cuestionarios y avisos
  functions/    ingreso/  Edge Function: alta, entrar, cambiar PIN, reiniciar PIN
app/            la app (React + Vite + PWA)
  tests/        pruebas de acceso indebido y del ingreso
demo/           demos navegables en un solo HTML (datos inventados)
mockups/        capturas de las pantallas de la etapa 1
```

## 🧪 Pruebas

| Qué prueba | Comando | Requiere |
|---|---|---|
| Base de datos y permisos (1058 casos) | `python3 supabase/tests/pruebas.py` | PostgreSQL 16 instalado |
| Función de ingreso (19 casos) | `node --test supabase/tests/ingreso.test.mjs` | Node 22.18 o más nuevo |
| Función de avisos (8 casos) | `node --test supabase/tests/enviar-push.test.mjs` | Node 22.18 o más nuevo |
| App: cliente, docente y estudiante (280 casos) | `cd app && npm install && npm test` | Node 20 o más nuevo |

Las pruebas automáticas de la base usan una imitación mínima de Supabase. El ingreso completo ya se probó a mano en un proyecto real; falta repetir las pruebas de permisos de la etapa 1 allí.

## ▶️ Correr la app

```
cd app
npm install
cp .env.example .env.local   # completar con la URL y la clave anon de tu proyecto Supabase
npm run dev
```

Sin `.env.local` la app muestra un aviso de que falta configurar. La sesión queda solo en la pestaña (no sobrevive al cierre), pensado para compus compartidas de la escuela.

## 🔐 Ingreso y seguridad

- La contraseña real de cada estudiante se calcula en el servidor combinando el PIN con un secreto (`PIN_SECRET`). El PIN solo no sirve para probar contra la base.
- 5 intentos fallidos bloquean la cuenta, y el intento se cuenta antes de probar el PIN. Todos los errores de ingreso dicen lo mismo, así no se sabe qué apodos existen.
- El PIN no puede ser obvio (0000, 1234…). El reinicio lo autoriza el docente con segundo factor y genera un PIN temporal que dura 24 horas.
- Límite de pedidos por IP. La IP nunca se guarda, solo un hash.
- Variables de la función (`supabase secrets set`): `PIN_SECRET` (32 caracteres o más, al azar), `EMAIL_DOMINIO` y `ORIGEN_PERMITIDO`.
- Las claves `service_role` y el archivo `.env` nunca van al repositorio.
- No cargar datos reales de estudiantes en demos ni en este repositorio.

## 📄 Licencia

© 2026 Federico Puszko y Milena Lingua. Todos los derechos reservados. Ver [LICENSE](LICENSE).
