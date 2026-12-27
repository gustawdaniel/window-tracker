/**
 * Kontrakt usług Brain OS: najpierw zmienne środowiskowe, potem start.
 *  - Bugsink (protokół Sentry) wymagany wszędzie; brak SENTRY_DSN = usługa działa, ale ostrzega w logach
 *    przy starcie i co godzinę;
 *  - w trybie ClickHouse brak wymaganej zmiennej = crash z czytelnym logiem (i zgłoszeniem do Bugsinka),
 *    zamiast cichych wartości domyślnych typu localhost;
 *  - każde żądanie logowane z czasem odpowiedzi, wolne (≥ 1 s) jako WARN.
 */
import * as Sentry from '@sentry/sveltekit';
import { env } from '$env/dynamic/private';

const SERVICE = 'window-tracker';
const SLOW_MS = 1000;
const dsn = (env.SENTRY_DSN ?? '').trim();

if (dsn) {
	Sentry.init({
		dsn,
		environment: env.SENTRY_ENVIRONMENT ?? 'production',
		tracesSampleRate: 0,
		sendDefaultPii: false,
		initialScope: { tags: { service: SERVICE } }
	});
	console.log(`Raportowanie błędów aktywne (Bugsink), usługa: ${SERVICE}`);
} else {
	const warn = () => console.warn(`WARN bugsink: brak SENTRY_DSN — błędy usługi ${SERVICE} nie trafiają do Bugsinka`);
	warn();
	setInterval(warn, 3600_000).unref();
}

if ((env.WINDOW_TRACKER_BACKEND ?? 'sqlite') === 'clickhouse') {
	const missing = ['CLICKHOUSE_URL', 'CLICKHOUSE_USER', 'CLICKHOUSE_PASSWORD', 'CLICKHOUSE_DB'].filter((k) => !(env[k] ?? '').trim());
	if (missing.length) {
		const err = new Error(`brak wymaganych zmiennych środowiskowych: ${missing.join(', ')}`);
		console.error(`FATAL ${SERVICE}: ${err.message}`);
		if (dsn) Sentry.captureException(err);
		await Sentry.flush(5000);
		process.exit(1);
	}
}

export const handleError = dsn
	? Sentry.handleErrorWithSentry()
	: ({ error, event, status }) => {
			if (status !== 404) console.error(`ERROR ${event.request.method} ${event.url.pathname}:`, error);
		};

/** @type {import('@sveltejs/kit').Handle} */
export async function handle({ event, resolve }) {
	const start = performance.now();
	const res = await resolve(event);
	const ms = Math.round(performance.now() - start);
	if (!event.url.pathname.endsWith('/health')) {
		const level = ms >= SLOW_MS ? 'WARN slow' : 'INFO';
		console.log(`${level} ${event.request.method} ${event.url.pathname}${event.url.search} ${res.status} ${ms}ms`);
	}
	return res;
}
