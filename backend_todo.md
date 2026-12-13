# Backend — estado y backlog

Estado revisado durante el cierre de release. Diagnóstico original: [plan](docs/plan-v1-release.md). Cambios y evidencia: [implementación](docs/release-implementation.md). No confundir código implementado con promoción a producción.

## Implementado en este cierre

- [x] Dashboard consume tasas persistidas por lote; frecuencia divide el costo por intervalo.
- [x] Analytics elimina N+1 de tasas y mantiene la semántica por cobro documentada.
- [x] Refresco masivo FX persiste USD por unidad, validación y timeout, SWR deduplicado y cron UTC.
- [x] SM-143: pasos aditivos preservan inactivos como PAUSED y preparan el renombrado del enum; históricos intactos.
- [x] Fixtures compartidos, oráculos y E2E de registro → creación → pausa → reanudación → cancelación.
- [x] Scripts unit/integration/migrations, cobertura financiera por archivo y CI.
- [x] Readiness, request logging, ejemplo de configuración, imagen y checklist de despliegue.
- [x] Contrato OpenAPI validado contra routers, CHANGELOG y decisiones documentadas.

## Puertas operativas pendientes del primer deploy

- [ ] Verificar `_prisma_migrations` de cada entorno. Si ya se perdió isActive con datos, resolver la recuperación/auditoría antes de aplicar el guard aditivo. No se reconstruyen estados desde defaults.
- [ ] Ensayar migración y restauración sobre una copia anonimizada representativa de datos reales. Los tests incluidos usan fixtures sintéticos.
- [ ] Inicializar/refrescar tasas con el job explícito antes de tráfico; no usar seed de demo.
- [ ] Confirmar CI remoto y smoke del SHA a publicar, secretos, HTTPS, CORS y configuración de proxy de la plataforma.
- [ ] Medir carga representativa y confirmar objetivo de dashboard menor de 2 segundos bajo recursos/concurrencia definidos. Contar queries no sustituye una prueba de capacidad.

## Cambios del 13 de diciembre de 2026

- [x] SM-144. Cada transición se guarda junto al estado en una transacción. El calendario conserva los intervalos cerrados y omite las pausas.
- [x] Redis comparte límites por IP, elección diaria del cron UTC y coordinación de refrescos por par de monedas.
- [x] Los informes leen la moneda actual del perfil en cada petición. Cambiarla conserva los importes y monedas originales.
- [x] Verificación opcional de correo con código de un solo uso y adaptador HTTPS configurable.
- [x] Métricas por proceso y correlación de peticiones entrantes y salientes mediante traceparent.
- [x] RF-017. Política de privacidad pública en /api/v1/privacy.

Consultar las [decisiones y límites](docs/production-code.md) antes de actualizar un entorno existente.
