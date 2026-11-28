export const TURNSTILE_SITE_KEY =
	(import.meta.env.PUBLIC_TURNSTILE_SITE_KEY as string | undefined)?.trim() ?? '';

const TURNSTILE_SCRIPT_SRC =
	'https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit';

interface TurnstileRenderOptions {
	sitekey: string;
	action?: string;
	appearance?: 'always' | 'execute' | 'interaction-only';
	execution?: 'render' | 'execute';
	retry?: 'auto' | 'never';
	'refresh-expired'?: 'auto' | 'manual' | 'never';
	callback?: (token: string) => void;
	'error-callback'?: (errorCode?: string) => boolean | void;
	'expired-callback'?: () => void;
	'timeout-callback'?: () => void;
}

interface TurnstileApi {
	render: (container: HTMLElement | string, options: TurnstileRenderOptions) => string;
	reset: (widgetId?: string) => void;
	remove: (widgetId?: string) => void;
}

declare global {
	interface Window {
		turnstile?: TurnstileApi;
	}
}

let scriptLoadPromise: Promise<TurnstileApi> | null = null;
const activeWidgetByContainer = new WeakMap<HTMLElement, string>();

export function hasTurnstileConfigured(): boolean {
	return TURNSTILE_SITE_KEY.length > 0;
}

function loadTurnstileApi(timeoutMs = 12000): Promise<TurnstileApi> {
	if (typeof window === 'undefined') {
		return Promise.reject(new Error('Verifica anti-bot disponibile solo nel browser.'));
	}

	if (window.turnstile) {
		return Promise.resolve(window.turnstile);
	}

	if (scriptLoadPromise) {
		return scriptLoadPromise;
	}

	scriptLoadPromise = new Promise<TurnstileApi>((resolve, reject) => {
		const timerId = window.setTimeout(() => {
			scriptLoadPromise = null;
			reject(
				new Error(
					'Impossibile caricare la verifica anti-bot Cloudflare (timeout). Disattiva eventuali ad-blocker per questa pagina e clicca di nuovo Invia: i tuoi dati sono salvi.'
				)
			);
		}, timeoutMs);

		const finishResolve = () => {
			if (window.turnstile) {
				window.clearTimeout(timerId);
				resolve(window.turnstile);
				return true;
			}
			return false;
		};

		const existing = document.querySelector<HTMLScriptElement>(
			'script[data-cisf-turnstile="true"]'
		);
		if (existing) {
			if (finishResolve()) return;
			existing.addEventListener('load', () => {
				if (!finishResolve()) {
					window.clearTimeout(timerId);
					scriptLoadPromise = null;
					reject(
						new Error(
							'Libreria Cloudflare Turnstile non inizializzata. Clicca di nuovo Invia: i tuoi dati sono salvi.'
						)
					);
				}
			});
			existing.addEventListener('error', () => {
				window.clearTimeout(timerId);
				scriptLoadPromise = null;
				existing.remove();
				reject(
					new Error(
						'Impossibile caricare la verifica anti-bot Cloudflare. Disattiva eventuali ad-blocker e clicca di nuovo Invia: i tuoi dati sono salvi.'
					)
				);
			});
			return;
		}

		const script = document.createElement('script');
		script.src = TURNSTILE_SCRIPT_SRC;
		script.async = true;
		script.defer = true;
		script.dataset.cisfTurnstile = 'true';
		script.onload = () => {
			if (!finishResolve()) {
				window.clearTimeout(timerId);
				scriptLoadPromise = null;
				reject(
					new Error(
						'Libreria Cloudflare Turnstile non disponibile dopo il caricamento. Clicca di nuovo Invia.'
					)
				);
			}
		};
		script.onerror = () => {
			window.clearTimeout(timerId);
			scriptLoadPromise = null;
			script.remove();
			reject(
				new Error(
					'Impossibile contattare Cloudflare Turnstile. Disattiva eventuali ad-blocker per questa pagina e clicca di nuovo Invia: i tuoi dati sono salvi.'
				)
			);
		};
		document.head.appendChild(script);
	});

	return scriptLoadPromise;
}

function requestSingleTurnstileToken(
	api: TurnstileApi,
	container: HTMLElement,
	action: string,
	challengeTimeoutMs: number
): Promise<string> {
	cleanupTurnstileContainer(container);

	return new Promise<string>((resolve, reject) => {
		let settled = false;

		const finish = (fn: () => void) => {
			if (settled) return;
			settled = true;
			window.clearTimeout(timerId);
			queueMicrotask(() => cleanupTurnstileContainer(container));
			fn();
		};

		const timerId = window.setTimeout(() => {
			finish(() =>
				reject(
					new Error(
						'Verifica di sicurezza Cloudflare scaduta (attesa oltre 90 secondi). Se era comparsa la spunta sopra il pulsante, clicca semplicemente di nuovo Invia: i tuoi dati sono salvi.'
					)
				)
			);
		}, challengeTimeoutMs);

		try {
			const widgetId = api.render(container, {
				sitekey: TURNSTILE_SITE_KEY,
				action,
				appearance: 'interaction-only',
				execution: 'render',
				retry: 'auto',
				'refresh-expired': 'never',
				callback: (token: string) => {
					const trimmed = token?.trim() ?? '';
					if (!trimmed) {
						finish(() =>
							reject(
								new Error(
									'Token anti-bot vuoto ricevuto da Cloudflare. Clicca di nuovo Invia: i tuoi dati sono salvi.'
								)
							)
						);
						return;
					}
					finish(() => resolve(trimmed));
				},
				'error-callback': (code?: string) => {
					finish(() =>
						reject(
							new Error(
								`Verifica anti-bot Cloudflare non riuscita${code ? ` (codice ${code})` : ''}. Clicca di nuovo Invia tra un istante: i tuoi dati sono salvi.`
							)
						)
					);
					return true;
				},
				'expired-callback': () => {
					finish(() =>
						reject(
							new Error(
								'Il controllo di sicurezza è scaduto: clicca semplicemente di nuovo Invia. I tuoi dati sono salvi.'
							)
						)
					);
				},
				'timeout-callback': () => {
					finish(() =>
						reject(
							new Error(
								'Tempo scaduto per la spunta di sicurezza Cloudflare: clicca di nuovo Invia. I tuoi dati sono salvi.'
							)
						)
					);
				},
			});
			activeWidgetByContainer.set(container, widgetId);
		} catch (renderErr) {
			finish(() =>
				reject(
					new Error(
						(renderErr as Error).message ||
							'Impossibile avviare la verifica di sicurezza Cloudflare. Clicca di nuovo Invia: i tuoi dati sono salvi.'
					)
				)
			);
		}
	});
}

/**
 * Obtains a fresh, single-use Cloudflare Turnstile token on demand by mounting a brand-new
 * explicit widget (`execution: 'render'`, `appearance: 'interaction-only'`) and tearing it down
 * immediately once resolved. Supports unlimited sequential submissions without reloading the page.
 */
export async function obtainTurnstileToken(
	container: HTMLElement | null,
	action: string,
	challengeTimeoutMs = 90000
): Promise<string> {
	if (!hasTurnstileConfigured()) {
		return '';
	}

	if (!container) {
		throw new Error(
			'Contenitore di verifica anti-bot non pronto nella pagina. Clicca di nuovo Invia: i tuoi dati sono salvi.'
		);
	}

	const api = await loadTurnstileApi();

	try {
		return await requestSingleTurnstileToken(api, container, action, challengeTimeoutMs);
	} catch (firstErr) {
		// One automatic silent retry after 350ms handles transient iframe/widget hiccups on repeated sends
		await new Promise((r) => window.setTimeout(r, 350));
		return requestSingleTurnstileToken(api, container, action, challengeTimeoutMs).catch(() => {
			throw firstErr;
		});
	}
}

export function cleanupTurnstileContainer(container: HTMLElement | null): void {
	if (!container || typeof window === 'undefined') return;
	const widgetId = activeWidgetByContainer.get(container);
	if (widgetId && window.turnstile) {
		try {
			window.turnstile.remove(widgetId);
		} catch {
			// Ignore widget removal errors
		}
	}
	activeWidgetByContainer.delete(container);
	container.replaceChildren();
}
