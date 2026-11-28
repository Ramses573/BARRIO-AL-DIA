# Mejoras Pendientes — Barrio al Día

**Rama de trabajo activa:** `ramses`  
**Último commit base:** `bbbad30` (`feat(web): add route code splitting, client image compression, and custom wipe modal`)

---

## Arranque rápido en laptop

```bash
git clone https://github.com/Ramses573/BARRIO-AL-DIA.git
cd BARRIO-AL-DIA
git checkout ramses
npm install
npm install --prefix frontend
npm install --prefix mobile
```

Para iniciar todos los servicios locales:
```bat
iniciar_todo.bat
```

---

## Ya completado (hasta `bbbad30`)

- **Seguridad y acceso:** validación JWT (`AddJwtBearer`), CORS restringido, contraseñas fuertes con hash PBKDF2, `[Authorize]` en endpoints administrativos, `Jwt:Key` fuera de `appsettings.json` (User Secrets / clave efímera en dev) y Swagger restringido a local.
- **Acceso comunitario Web:** rutas públicas `/map`, `/report`, `/incidents`, `/track`, `/noticias`; rutas protegidas `/`, `/notifications`, `/admin` en el mismo `Navbar.jsx`.
- **Optimización Web (bloque 1):**
  - *Code Splitting* con `React.lazy` + `Suspense` en `frontend/src/App.jsx` (bundle inicial reducido de 654.9 kB a 302.9 kB).
  - Compresión automática de imágenes en navegador (`frontend/src/utils/imageUtils.js`) en `ReportIncident.jsx` y `ProfileModal.jsx`.
  - Modal de confirmación propio en `AdminDashboard.jsx` (sin `window.confirm()`).

---

## Próximas mejoras a implementar

### 1. App Web (`frontend/` + `backend/`)
1. **Tiempo real (SignalR) en Mapa, Incidentes y Panel Admin**
   - Emitir evento SignalR desde `IncidentsController.cs` al crear un reporte (`POST /api/incidents`), cambiar estado (`PATCH /api/incidents/{id}/status`) o votar/comentar.
   - Suscribirse en `frontend/src/pages/Map.jsx`, `Incidents.jsx` y `AdminDashboard.jsx` para actualizar sin recargar.
2. **Skeletons de carga**
   - Mostrar esqueletos de carga en `Map.jsx`, `Incidents.jsx`, `NewsFeed.jsx` y `AdminDashboard.jsx` mientras responde la API, evitando mostrar estados vacíos prematuros en conexiones lentas.

### 2. App Móvil (`mobile/`)
1. **Mapa integrado dentro de `mobile/src/screens/MapScreen.js`**
   - Mostrar pines y filtros directamente en la app (`react-native-maps` o `WebView` embebido) sin depender únicamente de abrir el navegador externo.
2. **Banner de estado de conexión / modo offline**
   - Equivalente a `OfflineSyncBanner.jsx` para indicar claramente cuando el backend no responde y se muestran datos en caché local.
3. **Gesto *Pull-to-Refresh* (`RefreshControl`)**
   - Agregar `RefreshControl` en `NewsFeedScreen.js`, `TrackScreen.js` y listados para recargar deslizando hacia abajo.
4. **Compresión de fotos en `mobile/src/screens/ReportScreen.js`**
   - Redimensionar capturas de cámara (ej. con `expo-image-manipulator` o ajuste de calidad/tamaño) antes de enviarlas al backend.
5. **Soporte de modo oscuro (`useColorScheme`)**
   - Adaptar `mobile/src/theme/colors.js` y pantallas principales al tema del sistema del teléfono.

---

## Flujo de ramas acordado

1. Trabajar y hacer commits siempre en `ramses`.
2. Cuando se indique, integrar `ramses` → `dev` → `main`.
