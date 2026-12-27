# Barrio al Día

**Plataforma web y móvil para reportar y dar seguimiento a incidencias cantonales en Costa Rica.** Proyecto académico orientado a Cartago, Turrialba y Tarrazú.

## Qué problema resuelve

Cuando un hueco, un poste sin luz o una fuga de agua se reporta por chats o mensajes aislados, cuesta ubicar el incidente y saber qué pasó después. Barrio al Día reúne el reporte, su ubicación y el seguimiento en un mismo flujo.

- **Vecinos:** pueden iniciar un reporte comunitario, adjuntar evidencia, indicar dónde ocurrió y consultar el estado con un código de seguimiento.
- **Personal municipal:** puede revisar incidencias en el mapa o en el listado, identificar su prioridad y actualizar su estado.

## Capturas

| Acceso web y canal ciudadano | Web adaptada a pantallas pequeñas |
| --- | --- |
| <img src="docs/capturas/acceso-web.png" width="600" alt="Pantalla de acceso con opciones para reportar un incidente y consultar un ticket"> | <img src="docs/capturas/acceso-responsive.png" width="240" alt="Pantalla de acceso de Barrio al Día en una ventana estrecha"> |

## Mi aporte · Ramses573

- **Geolocalización de reportes.** Integré nombres de lugares junto a las coordenadas en web y móvil, para que la ubicación fuera más fácil de reconocer. [Ver cambio](https://github.com/Ramses573/BARRIO-AL-DIA/commit/8ce8f30)
- **Evidencia desde iOS.** Ajusté la carga de fotos de incidentes para resolver fallos del envío por formulario desde el cliente móvil. [Ver cambio](https://github.com/Ramses573/BARRIO-AL-DIA/commit/40b1b92)
- **Integración web, móvil y API.** Corregí problemas de comunicación entre clientes y backend, incluyendo errores de datos, autenticación de SignalR y sincronización de archivos multimedia. [Ver cambio](https://github.com/Ramses573/BARRIO-AL-DIA/commit/dc62dbf)
- **Interfaz de incidencias.** Mejoré la legibilidad de los indicadores de estado, prioridad, anonimato e identificador en tarjetas y tablas. [Ver cambio](https://github.com/Ramses573/BARRIO-AL-DIA/commit/0eac8c4)

## Tecnología

| Componente | Tecnología |
| --- | --- |
| [Web](frontend/) | React 18 y Vite |
| [Aplicación móvil](mobile/) | React Native y Expo |
| [API](backend/BarrioAlDia.Api/) | ASP.NET Core sobre .NET 9 y SignalR |
| Base de datos | SQL Server con configuración local para LocalDB |

## Ejecutar en desarrollo

Necesitas Node.js con npm, el SDK de .NET 9 y una instancia de SQL Server. La configuración local incluida usa LocalDB en Windows.

Inicia la API desde la raíz del repositorio:

~~~powershell
dotnet run --project backend/BarrioAlDia.Api --no-launch-profile --urls http://127.0.0.1:5000
~~~

En otra terminal, inicia la web:

~~~powershell
cd frontend
npm install
npm run dev
~~~

Abre [localhost:3000](http://localhost:3000). Para probar el cliente móvil, ejecuta `npm install` y `npm start` desde `mobile/` y configura una dirección de API accesible desde el dispositivo.

[Documentación de la interfaz](UI_DOCUMENTATION.md)
