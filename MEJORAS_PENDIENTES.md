# Mejoras Pendientes — Barrio al Día

**Rama de trabajo activa:** `ramses`  
**Último commit base:** `d8e1221` (`feat(web,mobile): add SignalR incident updates, web skeletons, mobile map, offline banner, photo compression, pull-to-refresh, and dark mode`)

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

## Ya completado (hasta `d8e1221`)

- **Seguridad y acceso:** validación JWT (`AddJwtBearer`), CORS restringido, contraseñas fuertes con hash PBKDF2, `[Authorize]` en endpoints administrativos, `Jwt:Key` fuera de `appsettings.json` (User Secrets / clave efímera en dev) y Swagger restringido a local.
- **Acceso comunitario Web:** rutas públicas `/map`, `/report`, `/incidents`, `/track`, `/noticias`; rutas protegidas `/`, `/notifications`, `/admin` en el mismo `Navbar.jsx`.
- **Optimización Web (bloque 1):**
  - *Code Splitting* con `React.lazy` + `Suspense` en `frontend/src/App.jsx` (bundle inicial reducido de 654.9 kB a 302.9 kB).
  - Compresión automática de imágenes en navegador (`frontend/src/utils/imageUtils.js`) en `ReportIncident.jsx` y `ProfileModal.jsx`.
  - Modal de confirmación propio en `AdminDashboard.jsx` (sin `window.confirm()`).
- **App Web (`frontend/` + `backend/`, bloque 2):**
  - **Tiempo real (SignalR):** emisión de `IncidentsUpdated` en `IncidentsController.cs` y suscripción vía `signalRHelper.js` en `Map.jsx`, `Incidents.jsx` y `AdminDashboard.jsx`.
  - **Skeletons de carga:** en `Map.jsx`, `Incidents.jsx`, `NewsFeed.jsx` y `AdminDashboard.jsx` con estilos en `index.css`.
- **App Móvil (`mobile/`, bloque 2):**
  - **Mapa integrado:** `MapScreen.js` con Leaflet embebido vía `react-native-webview`, filtros de cantón/categoría y SignalR.
  - **Banner de estado / modo offline:** `OfflineSyncBanner.js` + seguimiento de conectividad en `api.js`.
  - **Gesto *Pull-to-Refresh* (`RefreshControl`):** en `NewsFeedScreen.js`, `TrackScreen.js` y `MapScreen.js`.
  - **Compresión de fotos:** en `ReportScreen.js` con `expo-image-manipulator`.
  - **Soporte de modo oscuro (`useColorScheme`):** `useAppTheme()` en `colors.js` aplicado en `App.js`, `AppNavigator.js` y todas las pantallas principales.

---

## Próximas mejoras a implementar

- *(Sin pendientes de este bloque; queda únicamente probar visualmente la app móvil en Expo Go cuando esté activo el backend/túnel.)*

---

## Flujo de ramas acordado

1. Trabajar y hacer commits siempre en `ramses`.
2. Cuando se indique, integrar `ramses` → `dev` → `main`.
