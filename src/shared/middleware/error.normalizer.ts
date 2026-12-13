// src/middleware/error.normalizer.ts

import { Prisma } from '@prisma/client';
import type { NextFunction, Request, Response } from 'express';
import { z } from 'zod';
import { AppError } from '@/shared/errors/app.error.js';
import {
	createError,
	internalError,
	validationError,
} from '@/shared/errors/error.factory.js';
import {
	handlePrismaClientInitializationError,
	handlePrismaClientRustPanicError,
	handlePrismaClientUnknownRequestError,
	handlePrismaKnownRequestError,
	handlePrismaValidationError,
} from '@/shared/errors/prisma.error.js';

/**
 * Error Normalizer Middleware
 *
 * Su trabajo es convertir CUALQUIER error en un AppError estándar
 * para que el siguiente middleware {@file @/middleware/error.handler.ts} en la cadena siempre reciba
 * un formato consistente.
 */
export const errorNormalizer = (
	err: unknown,
	req: Request,
	_res: Response,
	next: NextFunction,
) => {
	// Si ya es un AppError, asigna la instancia si no la tiene y pásalo al siguiente middleware.
	if (
		err instanceof Error &&
		'type' in err &&
		err.type === 'entity.parse.failed'
	)
		return next(createError('BAD_REQUEST', { detail: 'Invalid JSON.' }));
	if (err instanceof Error && 'type' in err && err.type === 'entity.too.large')
		return next(
			createError('PAYLOAD_TOO_LARGE', { detail: 'Request exceeds 100 KB.' }),
		);
	if (err instanceof AppError) {
		if (!err.instance) {
			Object.defineProperty(err, 'instance', {
				value: req.originalUrl,
				writable: false,
				enumerable: true,
				configurable: true,
			});
		}
		return next(err);
	}

	// Manejo de errores de validación de Zod
	if (err instanceof z.ZodError) {
		const formattedErrors = err.issues.map((issue) => ({
			field: issue.path.join('.'),
			message: issue.message,
		}));
		const normalizedError = validationError({
			detail: 'Input data validation failed.',
			instance: req.originalUrl,
			extensions: {
				validationErrors: formattedErrors,
			},
		});
		return next(normalizedError);
	}

	if (err instanceof Prisma.PrismaClientValidationError) {
		const prismaValidationError = handlePrismaValidationError(
			err,
			req.originalUrl,
		);
		return next(prismaValidationError);
	}

	if (err instanceof Prisma.PrismaClientInitializationError) {
		const prismaInitError = handlePrismaClientInitializationError(
			err,
			req.originalUrl,
		);
		return next(prismaInitError);
	}

	if (err instanceof Prisma.PrismaClientUnknownRequestError) {
		const prismaUnknownError = handlePrismaClientUnknownRequestError(
			err,
			req.originalUrl,
		);
		return next(prismaUnknownError);
	}

	if (err instanceof Prisma.PrismaClientRustPanicError) {
		const prismaRustPanicError = handlePrismaClientRustPanicError(
			err,
			req.originalUrl,
		);
		return next(prismaRustPanicError);
	}

	if (err instanceof Prisma.PrismaClientKnownRequestError) {
		const prismaKnownError = handlePrismaKnownRequestError(
			err,
			req.originalUrl,
		);
		//console.log(prismaKnownError.extensions);
		return next(prismaKnownError);
	}

	// Si es un error genérico de JavaScript, conviértelo en un AppError de tipo INTERNAL_SERVER_ERROR
	if (err instanceof Error) {
		const genericError = internalError({
			detail: err.message || 'An internal server error occurred.',
			instance: req.originalUrl,
			isOperational: false,
			originalError: err,
			context: {
				operation: `${req.method} ${req.originalUrl}`,
				timestamp: new Date().toISOString(),
			},
			stack: err.stack,
		});
		return next(genericError);
	}
	const fallbackError = internalError({
		detail: `Non-Error value thrown: ${String(err)}`,
		instance: req.originalUrl,
		isOperational: false,
	});
	return next(fallbackError);
};
