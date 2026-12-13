import { coordinatedRates } from '@/modules/currency/adapters/coordinated-rates.js';
// src/container/container.ts
import {
	type AwilixContainer,
	asClass,
	asFunction,
	asValue,
	createContainer,
	InjectionMode,
	Lifetime,
} from 'awilix';
import prismaClient from '@/config/prisma.js';
import redisClient from '@/config/redis.js';
import NoopExchangeRateProvider from '@/modules/currency/adapters/noop-exchange-rate.provider.js';
import OpenExchangeRateProvider from '@/modules/currency/adapters/open-exchange-rate.provider.js';
import type { Cradle } from '@/shared/container/container.types.js';

const isProduction = process.env.NODE_ENV === 'production';
const baseGlob = isProduction ? 'dist/src' : 'src';
const extensionGlob = isProduction ? '.js' : '.ts';

export async function setupContainer(): Promise<AwilixContainer<Cradle>> {
	const container = createContainer<Cradle>({
		strict: true,
		injectionMode: InjectionMode.CLASSIC,
	});

	const env = process.env.NODE_ENV || 'development';
	const apiKey = process.env.APP_ID_OPENEXCHANGERATES ?? '';

	const exchangeProvider =
		env === 'test'
			? asClass(NoopExchangeRateProvider).singleton()
			: asFunction(() =>
					coordinatedRates(new OpenExchangeRateProvider(apiKey)),
				).singleton();

	container.register({
		prisma: asValue(prismaClient),
		redis: asValue(redisClient),
		exchangeRateProvider: exchangeProvider,
	});

	// Carga automática con loadModules
	// Globs relativos desde src/container/

	await container.loadModules(
		[
			[
				`${baseGlob}/modules/**/*.repository${extensionGlob}`,
				{ lifetime: Lifetime.SINGLETON },
			],
			[
				`${baseGlob}/modules/**/*.routes${extensionGlob}`,
				{ lifetime: Lifetime.SINGLETON, register: asFunction },
			],
			[
				`${baseGlob}/modules/**/*.service${extensionGlob}`,
				{ lifetime: Lifetime.SINGLETON },
			],
			[
				`${baseGlob}/modules/**/*.controller${extensionGlob}`,
				{ lifetime: Lifetime.SINGLETON },
			],
			[
				`${baseGlob}/modules/**/*.provider${extensionGlob}`,
				{ lifetime: Lifetime.SINGLETON },
			],
		],
		{
			esModules: true, // Para ES modules
			formatName: 'camelCase', // user.controller.js → userController
			resolverOptions: {
				lifetime: Lifetime.SINGLETON,
				register: asClass, // Tus controladores son clases
				injectionMode: InjectionMode.CLASSIC,
			},
		},
	);

	return container;
}
export const containerPromise = setupContainer();
