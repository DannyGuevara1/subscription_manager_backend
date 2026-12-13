# Preparación del backend para producción

Este documento actualiza las decisiones de la primera versión sobre sesiones, informes, pausas y coordinación entre instancias. El alcance funcional son las finanzas personales de suscripciones recurrentes.

## Actualización

1. Revisar el [checklist](deploy-checklist.md) y aplicar las migraciones con `npm run db:deploy`. La migración `20261213000000_history_and_identity` añade el historial y los campos de sesión y verificación.
2. Evitar mezclar versiones durante la transición. El formato de la sesión cambia y los usuarios tendrán que volver a iniciar sesión. Las instancias antiguas tampoco registran los cambios de estado.
3. Inyectar dos claves JWT aleatorias distintas de al menos 32 bytes y configurar PostgreSQL y Redis privados. Usar una base Redis separada por entorno. El valor predeterminado de `TRUST_PROXY_HOPS` es 0. Solo aumentarlo si todas las rutas de entrada tienen el mismo número de proxies de confianza y estos sanean las cabeceras reenviadas.
4. Inicializar las tasas antes de recibir tráfico. El cron adquiere una clave Redis por día UTC. Los refrescos en segundo plano comparten una ventana de 30 segundos por par. Si falla el cron, la lectura de tasas antiguas vuelve a solicitar una actualización.

## Sesiones y perfil

Cada usuario tiene una sesión activa. El login reemplaza la anterior y cada renovación rota las dos cookies. El cliente debe serializar las renovaciones. El reuso de un token anterior puede revocar la sesión. El cierre de sesión comprueba la firma y elimina solo la sesión coincidente. Un cambio de contraseña invalida ambas cookies. Redis guarda el resumen SHA-256 del token de renovación.

El rol y la moneda se consultan en cada petición protegida. Para cambiar la moneda, enviar `{"primaryCurrencyCode":"EUR"}` a `PUT /api/v1/users/{id}`. Los informes convierten los importes a la moneda elegida. El calendario conserva la moneda de cada contrato.

## Historial financiero

El calendario proyecta fechas hasta un año en el futuro. Cada pausa o cancelación cierra el período activo antes del instante de transición. Las correcciones de importe o ciclo se aplican al período abierto. Los períodos cerrados conservan las condiciones vigentes al cierre. La categoría se resuelve con el nombre actual y aparece como Unknown si se eliminó. Reanudar inicia un período nuevo y repetir ACTIVE conserva su ancla. CANCELLED es terminal. El filtro de estado se aplica al estado actual de la suscripción.

No se infieren pausas previas a la migración. Para contratos activos antiguos se usa la última reanudación conocida o la fecha inicial. Las fechas son proyecciones y no justificantes de cobro. Eliminar una suscripción elimina su historial.

## Correo y privacidad

La verificación es voluntaria. Configurar `EMAIL_VERIFICATION_WEBHOOK` con una URL HTTPS y `EMAIL_WEBHOOK_SECRET` con un secreto exclusivo. El usuario autenticado solicita el mensaje con `POST /api/v1/auth/request-verification`. Sin integración configurada recibe 503. El servicio de correo recibe un POST JSON con `email`, `token` y `expiresAt`, con autenticación Bearer y un máximo de cinco segundos para responder 2xx. Debe entregar el código al destinatario y evitar registrar el cuerpo.

El cliente envía `{"token":"…"}` a `POST /api/v1/auth/verify-email`. El código dura 30 minutos y se consume una sola vez. Una nueva solicitud sustituye el anterior. El perfil muestra `emailVerifiedAt`. Enviar el campo email al editar el perfil reinicia la verificación. Revisar los datos del operador, contacto y retención antes de publicar la política de `GET /api/v1/privacy`.

## Observabilidad y pruebas

`GET /api/v1/metrics` requiere una sesión ADMIN. Expone contadores y duración acumulada por estado HTTP en formato Prometheus por proceso. Los logs JSON incluyen identificadores de petición, traza y span. La API propaga el contexto W3C traceparent al proveedor de tasas y al servicio de correo. La elección del colector y del almacenamiento corresponde al entorno.

Con Node 24 y Docker, ejecutar `npm ci`, `npm run db:generate`, `npm run check`, `npm run build`, `npm run test:coverage`, `npm run test:integration`, `npm run test:migrations`, `npm run image:build` y `npm run test:smoke`. La cobertura exigida se refiere a los cuatro archivos de cálculo enumerados en .c8rc.json. Las versiones transitivas fijadas en package.json deben revisarse cuando se actualicen Prisma, c8 o Testcontainers.
