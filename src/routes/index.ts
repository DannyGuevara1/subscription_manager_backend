import { metrics } from '@/shared/middleware/telemetry.js';
import { authorize } from '@/shared/middleware/authorize.js';
// src/routes/index.ts
import prisma from '@/config/prisma.js';
import redis from '@/config/redis.js';
import { readinessHandler } from '@/shared/health/readiness.js';
import express, { type Router } from 'express';
import { authenticated as authMiddleware } from '@/shared/middleware/current-profile.js';
import apiDocsRouter from '@/shared/api-docs/swagger.routes.js';
import { containerPromise } from '@/shared/container/container.js';

const container = await containerPromise;

const userRouter = container.cradle.userRoutes;
const currencyRouter = container.cradle.currencyRoutes;
const subscriptionRouter = container.cradle.subscriptionRoutes;
const categoryRouter = container.cradle.categoryRoutes;
const authRouter = container.cradle.authRoutes;
const dashboardRouter = container.cradle.dashboardRoutes;
const analyticsRouter = container.cradle.analyticsRoutes;

const v1: Router = express.Router();

v1.get('/health', (_req, res) => {
	res.status(200).json({
		status: 'ok',
		timestamp: new Date().toISOString(),
		uptime: process.uptime(),
	});
});

v1.get(
	'/ready',
	readinessHandler([
		async () => {
			await prisma.$queryRaw`SELECT 1`;
		},
		async () => {
			if (!redis.isReady) throw new Error('Redis unavailable');
			await redis.ping();
		},
	]),
);

v1.use('/users', authMiddleware, userRouter);
v1.use('/currencies', authMiddleware, currencyRouter);
v1.use('/subscriptions', authMiddleware, subscriptionRouter);
v1.use('/categories', authMiddleware, categoryRouter);
v1.use('/dashboard', authMiddleware, dashboardRouter);
v1.use('/analytics', authMiddleware, analyticsRouter);
v1.use('/auth', authRouter);

const enableApiDocs =
	process.env.ENABLE_API_DOCS === 'true' ||
	process.env.NODE_ENV !== 'production';
if (enableApiDocs) {
	v1.use('/api-docs', authMiddleware, apiDocsRouter());
}

v1.get('/privacy', (_req, res) =>
	res.type('html').send(`<!doctype html>
<html lang="es"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>Política de privacidad</title><main>
<h1>Política de privacidad</h1>
<p>Subscription Manager guarda tu nombre, correo, moneda principal, categorías, suscripciones, importes, fechas y cambios de estado para calcular presupuestos, alertas y proyecciones. La contraseña se almacena como un hash bcrypt.</p>
<h2>Acceso y servicios externos</h2>
<p>La API usa cookies de sesión HttpOnly y almacena la sesión de renovación en Redis hasta su vencimiento o revocación. El acceso depende de tu identidad y del rol asignado. Los administradores pueden gestionar perfiles y el personal de soporte dispone de acceso limitado.</p>
<p>Las consultas de tipos de cambio usan códigos de moneda. Al solicitar la verificación, el servicio de correo recibe tu dirección, un código temporal y su vencimiento. Los registros técnicos incluyen identificadores de solicitud, rutas, tiempos y estados HTTP.</p>
<h2>Control de tus datos</h2>
<p>Puedes consultar y modificar tu perfil y eliminar suscripciones. Al eliminar tu cuenta se eliminan de la base activa tus categorías, suscripciones e historial. Las copias de seguridad y los registros técnicos dependen de la política de conservación del operador.</p>
</main></html>`),
);
v1.get('/metrics', authMiddleware, authorize('ADMIN'), metrics);
export default v1;
