@AGENTS.md

# Nicho Zero Lab

Laboratorio web **personal y local** para diseñar, versionar, probar, comparar y evaluar agentes conversacionales de IA (system prompts largos en Markdown) antes de llevarlos a producción.

## Alcance y decisiones fijas

- Uso de una sola persona, en su PC con Windows. **Sin Docker, login, roles, SMTP, 2FA, HTTPS ni respaldos.** La app solo escucha en `127.0.0.1:3000`.
- El laboratorio **nunca** envía mensajes a clientes reales ni modifica Chatwoot o n8n. Las integraciones externas son de solo lectura.
- Proveedores de IA: Anthropic, OpenAI, OpenRouter y Ollama (local), mediante adaptadores. Las API keys se configuran dentro de la app y se guardan cifradas; nunca llegan al navegador.
- **No inventar** modelos, parámetros, precios ni datos comerciales. Verifica la documentación oficial vigente antes de implementar una API o registrar un precio, y guarda la fuente y la fecha de verificación.
- Desarrollo por módulos: se completa y verifica uno antes de empezar el siguiente. Al cerrar cada módulo se informa qué se implementó y qué debe probar el usuario.

## Stack (versiones fijadas)

| Pieza | Versión | Notas |
|---|---|---|
| Next.js (App Router, Turbopack) | 16.4.6 | `cacheComponents` y `partialPrefetching` activos |
| React | 19.3 | |
| TypeScript | 5.9 | La 7.x (nativa) no se usa todavía |
| Tailwind CSS | 4.3 | Cargado con `@tailwindcss/turbopack` |
| shadcn/ui | estilo `base-nova` | Usa **Base UI**: la composición va con la prop `render`, no con `asChild`. `cn` viene del paquete `cn` |
| Prisma | 7.10.x | Mantenerse en 7.x estable; la etiqueta `latest` de npm apunta a una RC de la 8 |
| PostgreSQL | 18 (servicio local) | **Puerto 5433** |
| Vitest | 5.x | |
| Node | 22 | `@types/node` alineado a 22 |

## Comandos

```bash
npm run dev          # servidor de desarrollo en http://127.0.0.1:3000
npm run build        # compilación de producción
npm run start        # servidor de producción en 127.0.0.1:3000
npm run check        # typecheck + lint + tests (ejecutar antes de cerrar un módulo)
npm run typecheck    # next typegen && tsc --noEmit
npm run lint
npm test             # vitest run
npm run db:migrate   # prisma migrate dev (crear/aplicar migraciones)
npm run db:generate  # prisma generate (no se ejecuta solo tras migrar en Prisma 7)
npm run db:studio
```

## Estructura

```
prompts/<país>/          archivos .md de trabajo, una carpeta por variante (slug: colombia/, argentina/…); ignorada por git
prisma/                  schema.prisma y migraciones
prisma.config.ts         configuración de Prisma 7 (URL de la base, rutas)
src/app/                 rutas y pantallas (URLs en español)
src/components/          componentes compartidos; src/components/ui = shadcn
src/features/            interfaz de cada módulo (a partir del módulo 1)
src/server/              lógica solo de servidor (importa "server-only")
src/lib/                 utilidades puras, seguras para cliente y tests
src/generated/prisma/    cliente Prisma generado (ignorado por git y eslint)
```

Lógica pura (cliente, servidor y tests) en `src/lib/`:
- `prompts/`: secciones (`sections.ts`, ida y vuelta byte a byte, CRLF y BOM), variables `{{nombre}}` (las que empiezan con `$`, como las de n8n, nunca se resuelven), avisos (`lint.ts`), diff por sección, ensamblado, tokens aproximados (o200k, siempre mostrados con "≈"), búsqueda exacta del editor (`find.ts`: coincidencias en el documento LF sin BOM y su sección) y origen del prompt (`source.ts`: `working`, `working:<variantId>` o id de versión).
- `knowledge/`: esquemas Zod por tipo y variables integradas (`servicios`, `precios`, `metodos_pago`, `horarios`, `preguntas_frecuentes`, `objeciones`, `info_adicional`, `fecha_hoy`). Sin datos, la variable queda vacía y se avisa; nunca se inventa contenido.
- `pricing/cost.ts`: costo por tramos. El tramo se elige con el total de tokens de entrada (caché incluida) y se aplica a toda la solicitud. Sin precio registrado el costo es `null`, nunca 0.
- `output/parse.ts`: salida del modelo → burbujas y botones (modo texto o JSON configurable por agente). En modo texto, si la respuesta es un objeto JSON con lista `respuestas` (o `mensajes`), se lee como JSON (`detectedJson`). Las respuestas guardadas se vuelven a leer al mostrarlas (`reanalyzeStored`), así un cambio de formato aplica a chats viejos.
- `output/fields.ts`: aplana el JSON de una respuesta para el botón «?».
- `evals/`: evaluadores deterministas y juez IA (prompt y lectura de su JSON).
- `imports/`: lectura de CSV/JSON y anonimización local.

Servicios de servidor en `src/server/`: `db`, `crypto` (AES-256-GCM, clave `LAB_ENCRYPTION_KEY`), `prompt-files` (copia de trabajo en `prompts/` con detección de conflictos por hash), `variants` (variantes de prompt por país: cada una con su archivo, su historial de versiones y su versión en producción; los archivos nuevos o subidos van a `prompts/<slug>/`), `versions`, `knowledge`, `prompt-render`, `llm` (presupuestos, costo y registro `LlmCall` de cada llamada), `providers/` (Anthropic: Messages API; OpenAI: Responses API; OpenRouter: chat completions compatible con OpenAI; Ollama: `/api/chat` con `num_ctx` explícito).

Comparador (`src/server/comparisons.ts`): modo REPLAY reproduce los mensajes del cliente de un chat del Playground con 2–4 escenarios en paralelo (cada uno con su propio historial; un `ComparisonTurn` por respuesta). Corre en segundo plano con `after()` y la página consulta el progreso; si el servidor se reinicia, la comparación queda «interrumpida» y se puede reanudar. Requiere estimar el costo antes de ejecutar.

Proveedores: el laboratorio **no** activa los fallbacks del lado del servidor de Anthropic, porque una evaluación debe medir el modelo elegido. Un rechazo se muestra como aviso.

## Convenciones

- **Idioma:** identificadores, comentarios y nombres de tablas en inglés. Todo texto visible para el usuario (UI, errores, avisos) en español.
- **Código de servidor:** todo módulo con E/S (base de datos, red, sistema de archivos, secretos) vive en `src/server/` e importa `"server-only"`. La lógica pura va en `src/lib/` sin `"server-only"`, para poder probarla con Vitest.
- **Datos en tiempo real con Cache Components:** los componentes que leen la base, la red o el disco se envuelven en `<Suspense>` y llaman a `await connection()` (de `next/server`) para que no se prerendericen. No usar `"use cache"` en datos del laboratorio salvo que haya una razón clara.
- **Mutaciones:** Server Functions (`"use server"`) validadas con Zod; después, `revalidatePath` o `refresh()`.
- **Prisma:** un único cliente (`src/server/db.ts`) con `@prisma/adapter-pg`. Se importa desde `@/generated/prisma/client`. Tras cambiar `schema.prisma`: `npm run db:migrate` y luego `npm run db:generate`. Los comandos destructivos (`migrate reset`, `db push --force-reset`) requieren consentimiento explícito del usuario.
- **Errores de PostgreSQL:** el servidor local devuelve mensajes localizados y con codificación dañada. Se clasifican por código (`code` de Prisma, `meta.driverAdapterError.cause.kind` / `originalCode`), nunca por texto. Ver `src/lib/db-errors.ts`.
- **Íconos:** lucide-react 1.x. Algunos alias antiguos ya no existen (p. ej. usar `House`, no `Home`).
- **Tests:** junto al código, como `*.test.ts` dentro de `src/`.
- Mantener el código modular y tipado, sin sobreingeniería. Un archivo por responsabilidad.

## Entorno de esta máquina

- PostgreSQL 18 corre como servicio Windows (`postgresql-x64-18`) en el puerto 5433. `psql` está en `C:\Program Files\PostgreSQL\18\bin\psql.exe` (no está en el PATH).
- Ollama está en `127.0.0.1:11434`; su comando no está en el PATH de la terminal.
- El disco C: tiene poco espacio libre; los modelos de Ollama deben ir en D: (`OLLAMA_MODELS`).
