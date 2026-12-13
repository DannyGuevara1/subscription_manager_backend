import { z } from 'zod';
import { conflictError } from '@/shared/errors/error.factory.js';
import { getBillingAnchor } from './subscription-billing-anchor.js';
import type { BillingPeriod } from './subscription.type.js';
import type { Subscription } from '@prisma/client';
import prismaClient from '@/config/prisma.js';
import type {
	CreateSubscriptionData,
	SubscriptionCursorPaginationOptions,
	SubscriptionCursorPaginationResult,
	SubscriptionDomain,
	UpdateSubscriptionData,
	UpdateSubscriptionStatusData,
} from '@/modules/subscription/subscription.type.js';

const closedPeriod = z.object({
	firstPaymentDate: z.coerce.date(),
	trialEndsOn: z.coerce.date().nullable(),
	billingUnit: z.enum(['DAYS', 'WEEKS', 'MONTHS', 'YEARS']),
	billingFrequency: z.number().int().positive(),
	cost: z.number(),
	currencyCode: z.string(),
	categoryId: z.number(),
	name: z.string(),
});
export default class SubscriptionRepository {
	private readonly prisma;
	constructor(prisma = prismaClient) {
		this.prisma = prisma;
	}

	private toDomain(subscription: Subscription): SubscriptionDomain {
		return {
			id: subscription.id,
			userId: subscription.userId,
			categoryId: subscription.categoryId,
			currencyCode: subscription.currencyCode,
			name: subscription.name,
			cost: Number(subscription.cost.toFixed(2)),
			costType: subscription.costType,
			billingFrequency: subscription.billingFrequency,
			billingUnit: subscription.billingUnit,
			status: subscription.status,
			firstPaymentDate: subscription.firstPaymentDate,
			trialEndsOn: subscription.trialEndsOn,
			resumedAt: subscription.resumedAt,
		};
	}

	async findAllWithCursor(
		userId: string,
		options: SubscriptionCursorPaginationOptions,
	): Promise<SubscriptionCursorPaginationResult> {
		const { cursor, limit, categoryId, billingCycle, status } = options;

		const subscriptions = await this.prisma.subscription.findMany({
			where: {
				userId,
				...(categoryId && { categoryId: categoryId }),
				...(billingCycle && { billingUnit: billingCycle }),
				...(status && { status: status }),
			},
			orderBy: { id: 'desc' },
			take: limit,
			...(cursor
				? {
						cursor: { id: cursor },
						skip: 1,
					}
				: {}),
		});

		return {
			subscriptions: subscriptions.map((subscription) =>
				this.toDomain(subscription),
			),
		};
	}

	async findById(id: string): Promise<SubscriptionDomain | null> {
		const subscription = await this.prisma.subscription.findUnique({
			where: { id },
		});

		if (!subscription) {
			return null;
		}

		return this.toDomain(subscription);
	}

	async create(data: CreateSubscriptionData): Promise<SubscriptionDomain> {
		const subscription = await this.prisma.subscription.create({
			data: {
				...data,
				history: { create: { status: 'ACTIVE', changedAt: new Date() } },
			},
		});

		return this.toDomain(subscription);
	}

	async update(
		id: string,
		data: UpdateSubscriptionData,
	): Promise<SubscriptionDomain> {
		const subscription = await this.prisma.subscription.update({
			where: { id },
			data,
		});

		return this.toDomain(subscription);
	}

	async delete(id: string): Promise<SubscriptionDomain> {
		const subscription = await this.prisma.subscription.delete({
			where: { id },
		});

		return this.toDomain(subscription);
	}

	async transition(
		id: string,
		userId: string,
		status: UpdateSubscriptionStatusData['status'],
	) {
		return this.prisma.$transaction(async (tx) => {
			await tx.$queryRaw`SELECT id FROM "Subscription" WHERE id=${id}::uuid AND "userId"=${userId}::uuid FOR UPDATE`;
			const current = this.toDomain(
				await tx.subscription.findUniqueOrThrow({ where: { id, userId } }),
			);
			if (current.status === 'CANCELLED')
				throw conflictError({
					identifier: id,
					detail: 'Subscription is cancelled and cannot be updated.',
				});
			if (current.status === status) return current;
			const changedAt = new Date();
			const snapshot =
				current.status === 'ACTIVE'
					? {
							firstPaymentDate: getBillingAnchor(current).toISOString(),
							trialEndsOn: current.trialEndsOn?.toISOString() ?? null,
							billingUnit: current.billingUnit,
							billingFrequency: current.billingFrequency,
							cost: current.cost,
							currencyCode: current.currencyCode,
							categoryId: current.categoryId,
							name: current.name,
						}
					: undefined;
			return this.toDomain(
				await tx.subscription.update({
					where: { id },
					data: {
						status,
						...(status === 'ACTIVE' && { resumedAt: changedAt }),
						history: { create: { status, changedAt, closedPeriod: snapshot } },
					},
				}),
			);
		});
	}

	async findBillingPeriods(userId: string): Promise<BillingPeriod[]> {
		const rows = await this.prisma.subscription.findMany({
			where: { userId },
			include: { history: { orderBy: { id: 'asc' } } },
		});
		const periods: BillingPeriod[] = [];
		for (const row of rows) {
			const sub = this.toDomain(row);
			for (const event of row.history) {
				if (event.closedPeriod)
					periods.push({
						...sub,
						...closedPeriod.parse(event.closedPeriod),
						until: event.changedAt,
					});
			}
			if (sub.status === 'ACTIVE')
				periods.push({ ...sub, firstPaymentDate: getBillingAnchor(sub) });
		}
		return periods;
	}

	async findActiveByUserId(userId: string): Promise<SubscriptionDomain[]> {
		const subscriptions = await this.prisma.subscription.findMany({
			where: {
				userId,
				status: 'ACTIVE',
			},
			orderBy: { createdAt: 'desc' },
		});

		return subscriptions.map((subscription) => this.toDomain(subscription));
	}
}
