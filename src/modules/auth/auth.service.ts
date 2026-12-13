// src/modules/auth/auth.service.ts

import { createHash, randomUUID } from 'node:crypto';
import jwt, { type SignOptions } from 'jsonwebtoken';
import { parseMsToSeconds } from '@/shared/utils/parse-ms.util.js';
import type redis from 'redis';
import {
	safeUserAuthDto,
	refreshTokenPayloadSchema,
} from '@/modules/auth/auth.dto.js';
import type {
	AuthLoginResponse,
	AuthUser,
	JWTPayload,
	RefreshTokenPayload,
} from '@/modules/auth/auth.type.js';
import type { LoginDto } from '@/modules/auth/index.js';
import type LoginService from '@/modules/auth/login.service.js';
import type UserService from '@/modules/user/user.service.js';
import { unauthorizedError } from '@/shared/errors/error.factory.js';

const digest = (value: string) =>
	createHash('sha256').update(value).digest('hex');
const REFRESH_TOKEN_TTL_SECONDS = parseMsToSeconds(
	process.env.JWT_REFRESH_TOKEN_EXPIRES_IN ?? '7d',
);

export default class AuthService {
	private loginService: LoginService;
	private redis: redis.RedisClientType;
	private userService: UserService;
	constructor(
		loginService: LoginService,
		redis: redis.RedisClientType,
		userService: UserService,
	) {
		this.loginService = loginService;
		this.redis = redis;
		this.userService = userService;
	}

	async authenticate(data: LoginDto): Promise<AuthLoginResponse> {
		// Implementation of authentication logic
		const credentials = await this.loginService.login(data);
		const refreshToken = this.generateRefreshToken(credentials);
		const accessToken = this.generateAccessToken(
			credentials,
			digest(refreshToken),
		);

		await this.redis.set(
			`refreshToken:${credentials.id}`,
			digest(refreshToken),
			{
				EX: REFRESH_TOKEN_TTL_SECONDS,
			},
		);

		return {
			accessToken: accessToken,
			refreshToken: refreshToken,
			user: safeUserAuthDto.parse(credentials),
		};
	}

	generateAccessToken(user: AuthUser, session?: string): string {
		const SECRET = process.env.JWT_ACCESS_SECRET as string;
		const EXPIRESIN = parseMsToSeconds(
			process.env.JWT_ACCESS_TOKEN_EXPIRES_IN ?? '5m',
		);

		const payload: JWTPayload = {
			session,
			sessionVersion: user.sessionVersion ?? 0,
			sub: user.id, // Subject (user ID)
			email: user.email,
			name: user.name,
			role: user.role,
			primaryCurrencyCode: user.primaryCurrencyCode,
		};

		const signOptions: SignOptions = {
			expiresIn: EXPIRESIN,
			algorithm: 'HS256',
		};

		return jwt.sign(payload, SECRET as string, signOptions);
	}

	generateRefreshToken(user: AuthUser): string {
		const SECRET = process.env.JWT_REFRESH_SECRET as string;
		const EXPIRESIN = parseMsToSeconds(
			process.env.JWT_REFRESH_TOKEN_EXPIRES_IN ?? '7d',
		);

		const payload: RefreshTokenPayload = {
			sessionVersion: user.sessionVersion ?? 0,
			sub: user.id, // Subject (user ID)
			jti: randomUUID(), // JWT ID único por emisión para detectar reuso
		};

		const signOptions: SignOptions = {
			expiresIn: EXPIRESIN,
			algorithm: 'HS256',
		};

		return jwt.sign(payload, SECRET as string, signOptions);
	}

	async invalidateRefreshToken(userId: string) {
		await this.redis.del(`refreshToken:${userId}`);
	}
	private verifyRefresh(token: string) {
		try {
			return refreshTokenPayloadSchema.parse(
				jwt.verify(token, process.env.JWT_REFRESH_SECRET!, {
					algorithms: ['HS256'],
				}),
			);
		} catch {
			return null;
		}
	}
	async logout(token: string) {
		const payload = this.verifyRefresh(token);
		if (payload)
			await this.redis.eval(
				"if redis.call('GET',KEYS[1])==ARGV[1] then return redis.call('DEL',KEYS[1]) end return 0",
				{ keys: [`refreshToken:${payload.sub}`], arguments: [digest(token)] },
			);
	}

	async refreshSession(refreshToken: string): Promise<AuthLoginResponse> {
		const decoded = this.verifyRefresh(refreshToken);
		if (!decoded) throw unauthorizedError({ detail: 'Invalid refresh token' });

		const storedToken = await this.redis.get(`refreshToken:${decoded.sub}`);

		if (!storedToken) {
			throw unauthorizedError({
				detail: 'Refresh token is invalid or has been revoked',
			});
		}

		if (storedToken !== digest(refreshToken)) {
			await this.redis.del(`refreshToken:${decoded.sub}`);
			throw unauthorizedError({
				detail:
					'Refresh token does not match stored token, Security alert: Token reuse detected',
			});
		}

		const user = await this.userService.getUserByIdInternal(decoded.sub);

		if (!user || user.sessionVersion !== decoded.sessionVersion) {
			throw unauthorizedError({
				detail: 'User associated with the refresh token not found',
			});
		}

		const newRefreshToken = this.generateRefreshToken(user);
		const accessToken = this.generateAccessToken(user, digest(newRefreshToken));

		const rotated = await this.redis.eval(
			"if redis.call('GET',KEYS[1])~=ARGV[1] then return 0 end redis.call('SET',KEYS[1],ARGV[2],'EX',ARGV[3]) return 1",
			{
				keys: [`refreshToken:${user.id}`],
				arguments: [
					digest(refreshToken),
					digest(newRefreshToken),
					String(REFRESH_TOKEN_TTL_SECONDS),
				],
			},
		);
		if (!rotated) throw unauthorizedError({ detail: 'Session expired' });

		return {
			accessToken: accessToken,
			refreshToken: newRefreshToken,
			user: safeUserAuthDto.parse(user),
		};
	}
}
