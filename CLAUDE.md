# CLAUDE.md — RestoCheck Frontend

> Este archivo lo lee Claude Code automáticamente al abrir el repositorio.
> Es el contexto para trabajar en el frontend de RestoCheck. **Idioma de trabajo: español.**

---

## Qué es RestoCheck

Aplicación de **checklists operativos y auditorías** para restaurantes (cliente **Asados Doña Rosa, ADR**). Este repositorio es **solo el frontend**. El backend (Node/Express + PostgreSQL) vive en un repo aparte y se consume por HTTP.

---

## Stack

- **Angular** moderno con **componentes standalone** (sin NgModules).
- Builder `@angular/build:application` (salida en `dist/restocheck-frontend/browser`).
- Estilos: CSS por componente. Paleta: fondo oscuro `#1a1a2e`, rojo primario `#E53935`.
- Estado de sesión: `AuthService` + `localStorage` (no hay librería de estado).

---

## Comandos

```bash
npm install
ng serve            # desarrollo en http://localhost:4200
ng build            # build de producción (defaultConfiguration = production)
npm test            # tests con Vitest + jsdom (no Jasmine/Karma)
```

---

## Estructura

```
src/
  environments/
    environment.ts        # dev:  apiUrl = http://localhost:3000/api
    environment.prod.ts   # prod: apiUrl = URL de Railway + /api
  app/
    app.routes.ts         # /login público; resto protegido por authGuard dentro de LayoutComponent (lazy loadComponent)
    core/
      guards/
        auth.guard.ts     # protege todas las rutas excepto /login
      services/
        auth.service.ts   # login, logout, sesión, permisos, cambiarSede — expone session$ (Observable)
        api.service.ts    # wrapper HTTP, usa environment.apiUrl
        tareas.service.ts # llamadas del módulo Tareas
    shared/
      models/             # interfaces: user.model (UserSession, Sede, SedeActiva, ...), tarea.model, api-response.model
      components/
        layout/           # layout con sidebar + header + router-outlet
        sidebar/          # selector de sede, navegación, logout
        header/
    features/
      auth/               # login.component
      panel/              # dashboard
      tareas/             # CONTROL (checklist) / AUDITORÍA, ejecución de items
      reportes/           # Compliance, Incidencias, Ranking (con rango de fechas)
      configuracion/      # 4 pestañas: Sedes, Roles, Users, Plantillas
public/                   # logo-adr.png, favicon-96x96.png
```

---

## Convenciones (IMPORTANTE)

1. **API URL centralizada.** Todos los componentes usan `environment.apiUrl`. NUNCA hardcodear `http://localhost:3000`. `angular.json` tiene `fileReplacements` que cambia `environment.ts` → `environment.prod.ts` en build de producción.

2. **Sesión reactiva.** La sesión vive en `AuthService` y se emite por `session$` (BehaviorSubject). Los componentes que dependen de la **sede activa** (Panel, Tareas) se **suscriben a `session$`** en `ngOnInit`, comparan si cambió el `sedeId` y recargan sus datos. NO leer la sede una sola vez de `localStorage` (causa el bug de "la sede no cambia hasta tocar otra cosa"). Reportes NO depende de sede activa (muestra todas).

   Patrón:
   ```ts
   this.authService.session$.subscribe(session => {
     if (!session) return;
     const nuevaSedeId = session.sedeActiva?.id || 1;
     if (nuevaSedeId !== this.sedeId) {
       this.sedeId = nuevaSedeId;
       this.recargarDatos();
     }
   });
   ```

3. **Permisos en peticiones sensibles.** Al iniciar una ejecución, el body incluye `rolId` (de `session.rol.id`); el backend valida el permiso. Manejar respuesta `403` mostrando el mensaje de `err.error.error.message`.

4. **Datos de sesión** que el front usa: `session.usuario.id`, `session.rol.id`, `session.sedeActiva.id/.nombre`, `session.empresa.id`, `session.permisos[]`, `session.sedes[]`. Guardados en `localStorage` bajo la clave `restocheck_session`.

5. **Logo / branding.** Logo de ADR en login, sidebar y favicon. El archivo va en `public/` con nombre sin espacios y en minúsculas (p. ej. `logo-adr.png`). El `.logo` del CSS debe ir con `background: transparent` (sin círculo rojo del CSS, el logo ya trae el suyo).

6. **Responsive.** Breakpoint único `@media (max-width: 768px)`. En móvil: sidebar lateral se oculta, selector de sede pasa a barra superior fija (con botón logout ⏻), navegación a barra inferior. Matriz de roles usa acordeón en móvil. Tablet queda con la vista de escritorio (operativo).

---

## Módulos (todos funcionando)

| Módulo | Endpoint base | Notas |
|---|---|---|
| Login | `/auth/login-real` | body `{ nombreUsuario, password }` |
| Panel | `/panel/resumen/:sedeId?fecha=` | reactivo a sede |
| Tareas | `/tareas/...` | CONTROL/AUDITORÍA, ✓/✗ en items, reactivo a sede, envía `rolId` |
| Reportes | `/reportes/compliance|incidencias|ranking/:empresaId?inicio=&fin=` | rango de fechas, NO depende de sede |
| Configuración | `/sedes`, `/roles`, `/usuarios`, `/plantillas-config` | Sedes, Roles (matriz), Users, Plantillas |

---

## Deuda técnica

1. **Seguridad cosmética (falta JWT).** El front guarda permisos en `localStorage` y manda `usuarioId`/`rolId` en el body. Ocultar botones por permiso NO es seguridad; la validación real debe estar en el backend (hoy es un parche). Antes de producción seria, implementar JWT y enviar el token en cada request.
2. **Evidencia fotográfica: NO implementada.** El botón "Subir Evidencia" existe pero es decorativo. Usar AWS S3 en el backend es solo una idea; no hay endpoint todavía.
3. **Panel:** el "vs ayer ↓84%" y el botón "VER TAREAS DEL DÍA" son estáticos (pendientes de implementar).

---

## Despliegue

- **Vercel**, build desde GitHub. Framework Angular. Output `dist/restocheck-frontend/browser`.
- Tras cambiar `environment.prod.ts`: commit + push → Vercel redespliega solo.
- Si algo "no toma" el cambio: es caché del navegador → recarga forzada (Ctrl+Shift+R) o incógnito.

---

## Metodología

- **Incremental:** un componente a la vez, probar antes de seguir.
- **Explicar el porqué, no solo el qué.** SAWDER es desarrollador único.
