import assert from 'node:assert';
import { describe, it } from 'node:test';
import request from 'supertest';
import { setupIntegrationEnvironment } from '../setup/test-environment.js';

describe('Health Check - Smoke Test', () => {
	const env = setupIntegrationEnvironment();
	it('shares rate counters and refresh coordination through Redis', async () => {
		const { redisWindow } = await import('@/shared/middleware/redis-window.js');
		const one = redisWindow('test');
		const two = redisWindow('test');
		const counts = await Promise.all([
			one.increment('client'),
			two.increment('client'),
		]);
		assert.deepEqual(counts.map((x) => x.totalHits).sort(), [1, 2]);
		assert.ok(counts.every((x) => x.resetTime.getTime() > Date.now()));
		await one.resetKey('client');
		assert.equal((await two.increment('client')).totalHits, 1);
		const { coordinatedRates } = await import(
			'@/modules/currency/adapters/coordinated-rates.js'
		);
		let calls = 0;
		const provider = {
			getAllRates: async () => ({ USD: 1 }),
			getRate: async () => {
				calls++;
				return 1.2;
			},
		};
		const results = await Promise.allSettled([
			coordinatedRates(provider).getRate('EUR', 'USD'),
			coordinatedRates(provider).getRate('EUR', 'USD'),
		]);
		assert.equal(results.filter((r) => r.status === 'fulfilled').length, 1);
		assert.equal(calls, 1);
	});
	it('exposes process metrics to administrators', async () => {
		const { loginAsAdmin } = await import('../setup/auth-helper.js');
		const { cookie } = await loginAsAdmin(env.getApp());
		const result = await request(env.getApp())
			.get('/api/v1/metrics')
			.set('Cookie', cookie)
			.expect(200);
		assert.match(result.text, /http_requests_total\{status="200"\} [1-9]/);
	});
	it('Debe responder 200 en /api/v1/health con payload de salud', async () => {
		const response = await request(env.getApp())
			.get('/api/v1/health')
			.set('Origin', 'http://localhost:3000'); // Simula una petición desde el frontend

		assert.strictEqual(response.status, 200);
		assert.strictEqual(response.body.status, 'ok');
		assert.strictEqual(typeof response.body.timestamp, 'string');
		assert.strictEqual(typeof response.body.uptime, 'number');
	});

	it('Debe rechazar acceso a rutas protegidas sin token', async () => {
		const response = await request(env.getApp()).get('/api/v1/users');

		assert.strictEqual(response.status, 401);
	});
});
