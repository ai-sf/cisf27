<script lang="ts">
	import { Clock } from '@lucide/svelte';

	interface Props {
		deadlineIso?: string;
		badgeLabel?: string;
		urgentBadgeLabel?: string;
		dateLabel?: string;
		timeLabel?: string;
		closedBadgeLabel?: string;
		closedText?: string;
		daysLabel?: string;
		hoursLabel?: string;
		minutesLabel?: string;
		secondsLabel?: string;
	}

	const DEFAULT_DEADLINE_ISO = '2026-12-22T23:59:59+01:00';
	const FIVE_DAYS_MS = 5 * 86_400 * 1000;

	let {
		deadlineIso = DEFAULT_DEADLINE_ISO,
		badgeLabel = 'Chiusura Iscrizioni',
		urgentBadgeLabel = 'Ultimi giorni per iscriversi!',
		dateLabel = '22/12/2026',
		timeLabel = '23:59:59',
		closedBadgeLabel = 'Candidature Chiuse',
		closedText = 'Il termine per inviare la candidatura si è chiuso il 22/12/2026 alle 23:59:59 (ora italiana).',
		daysLabel = 'Giorni',
		hoursLabel = 'Ore',
		minutesLabel = 'Minuti',
		secondsLabel = 'Secondi',
	}: Props = $props();

	// Keep `now` null during SSR so static builds render neutral `--` placeholders instead of stale build-server timestamps
	let now = $state<number | null>(null);

	const targetMs = $derived(Date.parse(deadlineIso || DEFAULT_DEADLINE_ISO));

	const diffMs = $derived(now !== null && !Number.isNaN(targetMs) ? targetMs - now : null);

	const isClosed = $derived(diffMs !== null && diffMs <= 0);

	const activeBadgeLabel = $derived(
		diffMs !== null && diffMs > 0 && diffMs <= FIVE_DAYS_MS && urgentBadgeLabel
			? urgentBadgeLabel
			: badgeLabel
	);

	const parts = $derived.by(() => {
		if (diffMs === null || diffMs <= 0) {
			return { days: '--', hours: '--', minutes: '--', seconds: '--' };
		}
		const totalSec = Math.floor(diffMs / 1000);
		return {
			days: String(Math.floor(totalSec / 86_400)).padStart(2, '0'),
			hours: String(Math.floor((totalSec % 86_400) / 3_600)).padStart(2, '0'),
			minutes: String(Math.floor((totalSec % 3_600) / 60)).padStart(2, '0'),
			seconds: String(totalSec % 60).padStart(2, '0'),
		};
	});

	const units = $derived([
		{ key: 'days', value: parts.days, label: daysLabel, valueClass: 'text-secondary' },
		{ key: 'hours', value: parts.hours, label: hoursLabel, valueClass: 'text-secondary' },
		{ key: 'minutes', value: parts.minutes, label: minutesLabel, valueClass: 'text-secondary' },
		{ key: 'seconds', value: parts.seconds, label: secondsLabel, valueClass: 'text-primary' },
	]);

	$effect(() => {
		const target = targetMs;
		if (Number.isNaN(target)) {
			now = null;
			return;
		}

		const current = Date.now();
		now = current;
		if (current >= target) return;

		const intervalId = window.setInterval(() => {
			const tickNow = Date.now();
			now = tickNow;
			if (tickNow >= target) {
				window.clearInterval(intervalId);
			}
		}, 1000);

		return () => {
			window.clearInterval(intervalId);
		};
	});
</script>

<div
	class="border-primary/35 bg-base-100/90 shadow-primary/10 mx-auto w-full max-w-xl rounded-2xl border-2 px-4 py-5 text-center shadow-xl backdrop-blur-md sm:px-7 sm:py-6"
>
	{#if !isClosed}
		<div>
			<div
				class="badge badge-primary badge-soft gap-2 px-3.5 py-1.5 text-xs font-extrabold tracking-wider uppercase sm:text-sm"
			>
				<span class="relative flex size-2.5" aria-hidden="true">
					<span class="bg-primary/75 absolute inline-flex h-full w-full animate-ping rounded-full"
					></span>
					<span class="bg-primary relative inline-flex size-2.5 rounded-full"></span>
				</span>
				<Clock class="size-4 shrink-0" />
				<span>{activeBadgeLabel}</span>
			</div>

			<div class="mt-3 leading-tight">
				<p
					class="from-primary to-secondary bg-linear-to-r bg-clip-text font-mono text-2xl font-extrabold tracking-tight text-transparent sm:text-3xl md:text-4xl"
				>
					{dateLabel}
				</p>
				<p
					class="from-primary to-secondary mt-0.5 bg-linear-to-r bg-clip-text font-mono text-xl font-extrabold tracking-tight text-transparent sm:text-2xl md:text-3xl"
				>
					{timeLabel}
				</p>
			</div>

			<div class="mt-4 grid grid-cols-4 gap-2 sm:gap-3.5" aria-hidden="true">
				{#each units as unit (unit.key)}
					<div
						class="border-primary/25 bg-base-200/75 rounded-xl border px-2 py-2.5 shadow-2xs sm:px-3 sm:py-3.5"
					>
						<div
							class="{unit.valueClass} font-mono text-2xl leading-none font-extrabold tabular-nums sm:text-4xl"
						>
							{unit.value}
						</div>
						<div
							class="text-base-content/70 mt-1.5 text-[10px] font-bold tracking-wider uppercase sm:text-xs"
						>
							{unit.label}
						</div>
					</div>
				{/each}
			</div>
		</div>
	{:else}
		<div>
			<div
				class="badge badge-error badge-soft gap-2 px-3.5 py-1.5 text-xs font-extrabold tracking-wider uppercase sm:text-sm"
			>
				<Clock class="size-4 shrink-0" />
				<span>{closedBadgeLabel}</span>
			</div>
			<div class="text-secondary mt-2.5 font-mono leading-tight font-extrabold">
				<p class="text-xl sm:text-2xl">{dateLabel}</p>
				<p class="text-lg sm:text-xl">{timeLabel}</p>
			</div>
			<p class="text-base-content/75 mt-1.5 text-sm font-medium">
				{closedText}
			</p>
		</div>
	{/if}
</div>
