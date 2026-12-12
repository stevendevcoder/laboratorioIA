# Nicho Zero Lab

Laboratorio personal para diseñar, versionar, probar, comparar y evaluar agentes conversacionales de IA antes de llevarlos a producción. Funciona solo en tu PC, en `http://127.0.0.1:3000`.

## Requisitos

- Windows con **Node.js 22** o superior.
- **PostgreSQL 18** instalado como servicio, en el puerto **5433**.
- **Ollama** (opcional) para usar modelos locales.

## Instalación

### 1. Crear la base de datos

Abre PowerShell y ejecuta este comando. Te pedirá la contraseña del usuario `postgres`. Antes, cambia `CAMBIA_ESTA_CLAVE` por una clave propia:

```powershell
& "C:\Program Files\PostgreSQL\18\bin\psql.exe" -U postgres -h localhost -p 5433 -c "CREATE ROLE nicho_lab LOGIN CREATEDB PASSWORD 'CAMBIA_ESTA_CLAVE';" -c "CREATE DATABASE nicho_lab OWNER nicho_lab;"
```

El permiso `CREATEDB` hace falta porque Prisma crea una base temporal para verificar las migraciones.

### 2. Configurar el entorno

Copia `.env.example` como `.env` y escribe en `DATABASE_URL` la clave que elegiste. Si la clave tiene caracteres especiales, codifícalos para URL; por ejemplo, `@` se escribe `%40`.

### 3. Instalar y preparar

```powershell
npm install
npm run setup        # genera la clave que cifra las API keys (LAB_ENCRYPTION_KEY)
npm run db:generate
npm run db:migrate
npm run db:seed      # cliente Martha Molina, agente Martha, rúbrica, proveedores y modelos con precios verificados
```

### 4. Arrancar

```powershell
npm run dev
```

Abre http://127.0.0.1:3000. En **Estado del sistema** deberías ver la base de datos conectada, el estado de Ollama y los archivos de la carpeta `prompts/`.

### 5. Acceso directo en el escritorio (uso diario)

```powershell
npm run lab:shortcut
```

Crea **Nicho Zero Lab** en el escritorio. Al abrirlo:

1. Revisa PostgreSQL y enciende Ollama si está apagado.
2. Aplica las migraciones pendientes (nunca borra datos).
3. Si el código cambió, vuelve a compilar (uno o dos minutos).
4. Arranca la versión optimizada en **http://127.0.0.1:3005** y abre el navegador.

Usa el puerto 3005 porque el 3000 suele estar ocupado por otros proyectos en Docker. Para apagar el laboratorio, cierra su ventana. Si ya estaba encendido, el acceso directo solo abre el navegador. No hace falta Docker: la base de datos corre como servicio de Windows.

Si quieres que arranque solo al iniciar sesión: `powershell -ExecutionPolicy Bypass -File .\scripts\install-autostart.ps1` (para quitarlo, agrega `-Remove`).

## Comandos

| Comando | Para qué sirve |
|---|---|
| `npm run lab` | Lo mismo que el acceso directo |
| `npm run dev` | Servidor de desarrollo |
| `npm run build` y `npm run start` | Versión optimizada (más rápida para el uso diario) |
| `npm run check` | Verificación de tipos, linter y pruebas automáticas |
| `npm test` | Solo las pruebas automáticas |
| `npm run db:migrate` | Aplica los cambios del modelo de datos |
| `npm run db:studio` | Explorador visual de la base de datos |

## Estructura

```
prompts/       archivos .md de los agentes
prisma/        modelo de datos y migraciones
src/app/       pantallas
src/server/    lógica de servidor (base de datos, proveedores de IA)
src/lib/       utilidades compartidas
```

## Hoja de ruta

| Módulo | Contenido | Estado |
|---|---|---|
| 0 | Base del proyecto | Listo |
| 1 | Clientes y agentes | Listo |
| 2 | Editor modular de prompts y versiones | Listo |
| 3 | Base de conocimiento y variables | Listo |
| 4 | Proveedores, modelos, precios y API keys | Listo |
| 5 | Playground | Listo |
| 6 | Comparador (reproduce un chat del Playground con 2–4 modelos) | Listo |
| 7 | Simulador de clientes | Pendiente |
| 8 | Evaluaciones y pruebas de regresión | Pendiente |
| 9 | Importación de conversaciones y replay | Pendiente |

## Problemas frecuentes

- **"Usuario o contraseña incorrectos en DATABASE_URL":** el usuario `nicho_lab` no existe o la clave de `.env` no coincide. Repite el paso 1 o corrige `.env`.
- **"Conectada, pero faltan las migraciones":** ejecuta `npm run db:migrate`.
- **"No se pudo conectar con PostgreSQL":** revisa que el servicio `postgresql-x64-18` esté iniciado (`services.msc`) y que la URL use el puerto 5433.
- **Modelos de Ollama:** ocupan varios GB cada uno. Si el disco C: se llena, crea la variable de entorno `OLLAMA_MODELS` apuntando a una carpeta en D: (por ejemplo `D:\ollama\models`) y reinicia Ollama.
