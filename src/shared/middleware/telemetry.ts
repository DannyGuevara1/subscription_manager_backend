import { AsyncLocalStorage } from 'node:async_hooks';
import { randomBytes } from 'node:crypto';
import type { RequestHandler } from 'express';

const context = new AsyncLocalStorage<string>();
const counters = new Map<number, { count: number; seconds: number }>();
export function traceHeaders() {
	const parent = context.getStore();
	return parent ? { traceparent: parent } : undefined;
}

export const telemetry: RequestHandler = (req, res, next) => {
	const incoming = /^00-([\da-f]{32})-([\da-f]{16})-([\da-f]{2})$/.exec(
		req.get('traceparent') ?? '',
	);
	const valid =
		incoming &&
		!/^0+$/.test(incoming[1] ?? '') &&
		!/^0+$/.test(incoming[2] ?? '');
	const traceId = valid ? incoming[1] : randomBytes(16).toString('hex');
	const spanId = randomBytes(8).toString('hex');
	const parent = `00-${traceId}-${spanId}-${valid ? incoming[3] : '00'}`;
	Object.assign(res.locals, {
		traceId,
		spanId,
		parentSpanId: valid ? incoming[2] : undefined,
	});
	const start = performance.now();
	res.once('finish', () => {
		const current = counters.get(res.statusCode) ?? { count: 0, seconds: 0 };
		current.count++;
		current.seconds += (performance.now() - start) / 1000;
		counters.set(res.statusCode, current);
	});
	context.run(parent, next);
};

export const metrics: RequestHandler = (_req, res) => {
	const lines = ['# TYPE http_requests_total counter'];
	for (const [status, { count }] of counters)
		lines.push(`http_requests_total{status="${status}"} ${count}`);
	lines.push('# TYPE http_request_duration_seconds summary');
	for (const [status, { count, seconds }] of counters)
		lines.push(
			`http_request_duration_seconds_count{status="${status}"} ${count}`,
			`http_request_duration_seconds_sum{status="${status}"} ${seconds}`,
		);
	res.type('text/plain').send(lines.join('\n') + '\n');
};
