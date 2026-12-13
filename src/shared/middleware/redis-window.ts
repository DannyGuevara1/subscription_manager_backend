import redis from '@/config/redis.js';
import { createError } from '@/shared/errors/error.factory.js';

// Increment and expire together so a lost connection cannot leave a permanent ban.
const incrementWindow = `
local hits = redis.call('INCR', KEYS[1])
if hits == 1 then redis.call('PEXPIRE', KEYS[1], ARGV[1]) end
return { hits, redis.call('PTTL', KEYS[1]) }`;

export function redisWindow(scope: string) {
	const prefix = `limit:${scope}:`;
	return {
		prefix,
		async increment(key: string) {
			try {
				const [hits, ttl] = (await redis.eval(incrementWindow, {
					keys: [prefix + key],
					arguments: ['900000'],
				})) as [number, number];
				return { totalHits: hits, resetTime: new Date(Date.now() + ttl) };
			} catch {
				throw createError('SERVICE_UNAVAILABLE', {
					detail: 'Request limiting unavailable.',
				});
			}
		},
		async decrement(key: string) {
			await redis.eval(
				"if redis.call('GET',KEYS[1]) then return redis.call('DECR',KEYS[1]) end",
				{ keys: [prefix + key] },
			);
		},
		async resetKey(key: string) {
			await redis.del(prefix + key);
		},
	};
}
