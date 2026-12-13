import { traceHeaders } from '@/shared/middleware/telemetry.js';
import { createHash, randomBytes } from 'node:crypto';
import prisma from '@/config/prisma.js';
import { createError, validationError } from '@/shared/errors/error.factory.js';
import { z } from 'zod';

const digest = (token: string) =>
	createHash('sha256').update(token).digest('hex');
const unavailable = () =>
	createError('SERVICE_UNAVAILABLE', { detail: 'Email delivery unavailable.' });

export async function requestVerification(id: string, email: string) {
	const url = process.env.EMAIL_VERIFICATION_WEBHOOK;
	const secret = process.env.EMAIL_WEBHOOK_SECRET;
	if (!url || !secret || new URL(url).protocol !== 'https:')
		throw unavailable();
	const token = randomBytes(32).toString('hex');
	const expiresAt = new Date(Date.now() + 30 * 60_000);
	const { count } = await prisma.user.updateMany({
		where: { id, email, emailVerifiedAt: null },
		data: { verificationHash: digest(token), verificationExpiresAt: expiresAt },
	});
	if (!count) return;
	try {
		const result = await fetch(url, {
			method: 'POST',
			redirect: 'error',
			headers: {
				...traceHeaders(),
				'Content-Type': 'application/json',
				Authorization: `Bearer ${secret}`,
			},
			body: JSON.stringify({ email, token, expiresAt }),
			signal: AbortSignal.timeout(5000),
		});
		await result.body?.cancel();
		if (!result.ok) throw unavailable();
	} catch {
		throw unavailable();
	}
}

export async function verifyEmail(body: unknown) {
	const { token } = z
		.object({ token: z.string().regex(/^[0-9a-f]{64}$/) })
		.parse(body);
	const now = new Date();
	const { count } = await prisma.user.updateMany({
		where: {
			verificationHash: digest(token),
			verificationExpiresAt: { gt: now },
		},
		data: {
			emailVerifiedAt: now,
			verificationHash: null,
			verificationExpiresAt: null,
		},
	});
	if (!count)
		throw validationError({ detail: 'Invalid or expired verification token.' });
}
