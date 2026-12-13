import redis from '@/config/redis.js';
import type { ExchangeRateProvider } from '../ports/exchange-rate.provider.js';

// Stale reads already have a stored quote. Only one replica needs to renew it.
export function coordinatedRates(
	provider: ExchangeRateProvider,
): ExchangeRateProvider {
	return {
		getAllRates: () => provider.getAllRates(),
		async getRate(from, to) {
			const key = `rates:refresh:${from}:${to}`;
			if (!(await redis.set(key, '1', { NX: true, EX: 30 })))
				throw new Error('Refresh already scheduled');
			return provider.getRate(from, to);
		},
	};
}
