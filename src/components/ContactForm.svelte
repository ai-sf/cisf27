<script lang="ts">
	import { onMount } from 'svelte';
	import { Mail, ArrowRight, CircleCheck, CircleX, RotateCcw } from '@lucide/svelte';
	import { contactForm } from '../utils/contactForm';
	import {
		cleanupTurnstileContainer,
		hasTurnstileConfigured,
		obtainTurnstileToken,
	} from '../utils/turnstile';
	import type { FormPayload } from '../types/contactFrom';
	import { contacts, errorContent } from '../data/cms';
	import { SvelteURLSearchParams } from 'svelte/reactivity';

	type Status = { variant: 'success' | 'error'; heading: string; message: string } | null;

	interface ContactDraft {
		nome: string;
		email: string;
		oggettoIndex: number;
		messaggio: string;
	}

	const CONTACT_DRAFT_STORAGE_KEY = 'cisf27_contact_draft_v1';

	interface FormTranslations {
		heroHeading?: string;
		heroSubtitle?: string;
		formHeading?: string;
		nameLabel?: string;
		namePlaceholder?: string;
		emailLabel?: string;
		emailPlaceholder?: string;
		subjectLabel?: string;
		subjectDefault?: string;
		subjects?: (string | undefined)[];
		messageLabel?: string;
		messagePlaceholder?: string;
		nameValidationHint?: string;
		emailValidationHint?: string;
		subjectValidationHint?: string;
		messageValidationHint?: string;
		successHeading?: string;
		successMessage?: string;
		errorHeading?: string;
		resetButton?: string;
		submitButton?: string;
		submittingButton?: string;
		mapHeading?: string;
		mapDept?: string;
	}

	let { translations = null, locale = 'it' } = $props<{
		translations?: FormTranslations | null;
		locale?: string;
	}>();

	const tForm = $derived(translations ?? (contacts.form as FormTranslations));

	let nome = $state('');
	let email = $state('');
	let oggetto = $state<string>('');
	let messaggio = $state('');
	let draftLoaded = $state(false);
	let submitting = $state(false);
	let status = $state<Status>(null);
	let formEl = $state<HTMLFormElement | null>(null);
	let turnstileContainerEl = $state<HTMLDivElement | null>(null);

	$effect(() => {
		const el = turnstileContainerEl;
		return () => cleanupTurnstileContainer(el);
	});

	const subjectValues = $derived<string[]>(
		(tForm?.subjects as string[]) ?? (contacts.form?.subjects as string[]) ?? []
	);

	const CANONICAL_SUBJECTS: FormPayload['oggetto'][] = [
		'Iscrizione',
		'Sponsorizzazione',
		'Logistica',
		'Programma Scientifico',
		'Altro',
	];

	const QUERY_PARAM_MAP: Record<string, number> = {
		iscrizione: 0,
		iscriviti: 0,
		sponsor: 1,
		sponsorizzazione: 1,
		logistica: 2,
		programma: 3,
		'programma-scientifico': 3,
		altro: 4,
	};

	function clearSavedDraft() {
		if (typeof window === 'undefined') return;
		try {
			window.sessionStorage.removeItem(CONTACT_DRAFT_STORAGE_KEY);
		} catch {
			// Ignore storage errors in private/restricted browsers
		}
	}

	onMount(() => {
		try {
			const rawDraft = window.sessionStorage.getItem(CONTACT_DRAFT_STORAGE_KEY);
			if (rawDraft) {
				const parsed = JSON.parse(rawDraft) as Partial<ContactDraft>;
				if (typeof parsed.nome === 'string') nome = parsed.nome;
				if (typeof parsed.email === 'string') email = parsed.email;
				if (typeof parsed.messaggio === 'string') messaggio = parsed.messaggio;
				if (
					typeof parsed.oggettoIndex === 'number' &&
					parsed.oggettoIndex >= 0 &&
					subjectValues[parsed.oggettoIndex]
				) {
					oggetto = subjectValues[parsed.oggettoIndex];
				}
			}
		} catch {
			// Ignore malformed draft
		}

		const params = new SvelteURLSearchParams(window.location.search);
		const raw = params.get('oggetto') ?? params.get('tipo') ?? params.get('azione');
		if (raw) {
			const lower = raw.toLowerCase();
			const idxFromParam = QUERY_PARAM_MAP[lower];
			const directIdx = subjectValues.findIndex((s) => s.toLowerCase() === lower);
			const targetIdx = idxFromParam !== undefined ? idxFromParam : directIdx;

			if (targetIdx !== -1 && subjectValues[targetIdx]) {
				oggetto = subjectValues[targetIdx];
				formEl?.scrollIntoView({ behavior: 'smooth', block: 'center' });
			}
		}

		draftLoaded = true;
	});

	// Persist draft in sessionStorage while typing so even a manual page reload never loses the message
	$effect(() => {
		if (!draftLoaded || typeof window === 'undefined') return;
		if (status?.variant === 'success') return;

		const oggettoIndex = oggetto ? subjectValues.indexOf(oggetto) : -1;
		const hasAnyInput = Boolean(nome || email || oggettoIndex !== -1 || messaggio);
		try {
			if (!hasAnyInput) {
				window.sessionStorage.removeItem(CONTACT_DRAFT_STORAGE_KEY);
			} else {
				const draft: ContactDraft = { nome, email, oggettoIndex, messaggio };
				window.sessionStorage.setItem(CONTACT_DRAFT_STORAGE_KEY, JSON.stringify(draft));
			}
		} catch {
			// Ignore storage quota errors
		}
	});

	function reset() {
		nome = '';
		email = '';
		oggetto = '';
		messaggio = '';
		submitting = false;
		status = null;
		clearSavedDraft();
	}

	async function handleSubmit(e: SubmitEvent) {
		e.preventDefault();
		if (!oggetto || submitting) return;

		submitting = true;
		status = null;

		try {
			let turnstileToken = '';
			if (hasTurnstileConfigured()) {
				turnstileToken = await obtainTurnstileToken(turnstileContainerEl, 'cisf27_contact');
			}

			const idx = subjectValues.indexOf(oggetto);
			const canonicalSubject = idx !== -1 ? CANONICAL_SUBJECTS[idx] : 'Altro';
			const data: FormPayload = {
				nome,
				email,
				oggetto: canonicalSubject,
				messaggio,
				...(turnstileToken ? { turnstileToken } : {}),
			};
			const result = await contactForm(data, locale);

			if (result.success) {
				clearSavedDraft();
				status = {
					variant: 'success',
					heading: tForm?.successHeading ?? 'Messaggio inviato!',
					message: tForm?.successMessage ?? 'Ti risponderemo al più presto.',
				};
			} else {
				status = {
					variant: 'error',
					heading: tForm?.errorHeading ?? 'Qualcosa è andato storto',
					message: result.error ?? errorContent.defaultMessage ?? 'Errore sconosciuto',
				};
			}
		} catch (err) {
			status = {
				variant: 'error',
				heading: tForm?.errorHeading ?? 'Qualcosa è andato storto',
				message: (err as Error).message || (errorContent.defaultMessage ?? 'Errore sconosciuto'),
			};
		} finally {
			submitting = false;
		}
	}
</script>

<div class="card card-border border-primary/30 bg-base-100/60 p-8">
	<h2 class="card-title mb-6 text-2xl">{tForm?.formHeading}</h2>

	<form bind:this={formEl} onsubmit={handleSubmit} class="fieldset">
		{#if status?.variant === 'success'}
			<div class="animate-fade-in-up flex flex-col items-center gap-3 py-4 text-center">
				<div class="bg-success/10 flex size-16 items-center justify-center rounded-full">
					<CircleCheck class="text-success size-9" />
				</div>

				<div>
					<p class="text-lg font-bold">{status.heading}</p>
					<p class="text-base-content/60 mt-1 text-sm">{status.message}</p>
				</div>

				<button type="button" class="btn btn-primary btn-outline" onclick={reset}>
					<RotateCcw class="size-4 shrink-0" />
					{tForm?.resetButton ?? 'Invia un altro'}
				</button>
			</div>
		{:else}
			<fieldset class="fieldset">
				<label class="label text-base" for="nome">{tForm?.nameLabel}</label>
				<input
					id="nome"
					name="nome"
					type="text"
					required
					placeholder={tForm?.namePlaceholder}
					bind:value={nome}
					class="input validator focus:input-primary w-full"
					minlength="2"
					maxlength="256"
				/>
				<p class="validator-hint hidden">{tForm?.nameValidationHint}</p>
			</fieldset>

			<fieldset class="fieldset">
				<label class="label text-base" for="email">{tForm?.emailLabel}</label>
				<input
					id="email"
					name="email"
					type="email"
					required
					maxlength="254"
					placeholder={tForm?.emailPlaceholder}
					bind:value={email}
					class="input validator focus:input-primary w-full"
				/>
				<p class="validator-hint hidden">{tForm?.emailValidationHint}</p>
			</fieldset>

			<fieldset class="fieldset">
				<label class="label text-base" for="oggetto">{tForm?.subjectLabel}</label>
				<select
					id="oggetto"
					name="oggetto"
					required
					bind:value={oggetto}
					class="select validator focus:select-primary w-full"
				>
					<option value="" disabled selected>{tForm?.subjectDefault}</option>
					{#each subjectValues as value (value)}
						<option {value}>{value}</option>
					{/each}
				</select>
				<p class="validator-hint hidden">{tForm?.subjectValidationHint}</p>
			</fieldset>

			<fieldset class="fieldset">
				<label class="label text-base" for="messaggio">{tForm?.messageLabel}</label>
				<textarea
					id="messaggio"
					name="messaggio"
					required
					maxlength="5000"
					rows={5}
					placeholder={tForm?.messagePlaceholder}
					bind:value={messaggio}
					class="textarea validator w-full focus:textarea-primary"></textarea>
				<p class="validator-hint hidden">{tForm?.messageValidationHint}</p>
			</fieldset>

			{#if status?.variant === 'error'}
				<div role="alert" class="alert alert-error my-2 text-sm">
					<CircleX class="size-5 shrink-0" />
					<div>
						<p class="font-bold">{status.heading}</p>
						<p>{status.message}</p>
					</div>
				</div>
			{/if}

			<div bind:this={turnstileContainerEl} class="my-1 flex justify-center"></div>

			<button type="submit" disabled={submitting} class="btn btn-primary glow-hover btn-block">
				{#if submitting}
					<span class="loading loading-dots loading-md"></span>
				{:else}
					<Mail class="size-5" />
					{tForm?.submitButton}
					<ArrowRight class="size-5" />
				{/if}
			</button>
		{/if}
	</form>
</div>
