import { redisWindow } from './redis-window.js';
import rateLimit from 'express-rate-limit';

export const globalLimiter = rateLimit({
	store: redisWindow('global'),
	skip: (req) =>
		(req.method === 'GET' || req.method === 'HEAD') &&
		['/api/v1/health', '/api/v1/ready'].includes(req.path),
	windowMs: 15 * 60 * 1000,
	limit: 100,
	standardHeaders: 'draft-7',
	legacyHeaders: false,
	message: {
		type: '/problems/rate-limit-exceeded',
		title: 'Rate Limit Exceeded',
		status: 429,
		detail: 'You have exceeded the request limit. Please try again later.',
	},
});

export const authLimiter = rateLimit({
	store: redisWindow('auth'),
	windowMs: 15 * 60 * 1000,
	limit: 10,
	standardHeaders: 'draft-7',
	legacyHeaders: false,
	message: {
		type: '/problems/rate-limit-exceeded',
		title: 'Rate Limit Exceeded',
		status: 429,
		detail: 'Too many authentication attempts. Please try again later.',
	},
});

/**
 * Stricter rate limiter for compute-heavy endpoints (dashboard, analytics).
 *
 * These endpoints trigger multiple DB queries, exchange rate lookups,
 * and cost normalization calculations per request. A lower limit
 * protects the server from excessive load while still allowing
 * normal usage patterns (e.g., a refresh every ~30 seconds).
 *
 * 30 requests per 15-minute window ≈ 1 request every 30 seconds.
 */
export const heavyQueryLimiter = rateLimit({
	store: redisWindow('heavy'),
	windowMs: 15 * 60 * 1000,
	limit: 30,
	standardHeaders: 'draft-7',
	legacyHeaders: false,
	message: {
		type: '/problems/rate-limit-exceeded',
		title: 'Rate Limit Exceeded',
		status: 429,
		detail:
			'Too many requests to analytics/dashboard endpoints. Please try again later.',
	},
});
