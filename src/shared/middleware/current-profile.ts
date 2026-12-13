import type { RequestHandler } from 'express';
import redis from '@/config/redis.js';
import prisma from '@/config/prisma.js';
import { unauthorizedError } from '@/shared/errors/error.factory.js';
import { authMiddleware as verifyAccess } from '@/modules/auth/auth.middleware.js';
const currentProfile: RequestHandler = async (req, _res, next) => {
	const claims = req.user!;
	const [session, user] = await Promise.all([
		redis.get(`refreshToken:${claims.sub}`),
		prisma.user.findUnique({
			where: { id: claims.sub },
			select: {
				sessionVersion: true,
				primaryCurrencyCode: true,
				email: true,
				role: true,
				name: true,
			},
		}),
	]);
	if (
		!session ||
		session !== claims.session ||
		!user ||
		claims.sessionVersion !== user.sessionVersion
	)
		throw unauthorizedError({ detail: 'Session expired' });
	req.user = { ...claims, ...user };
	next();
};
export const authenticated = [verifyAccess, currentProfile];
