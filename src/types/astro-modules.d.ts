// Lets tsc/svelte-check resolve `.astro` imports (e.g. from @lucide/astro).
// `.astro` files are still fully type-checked by `astro check`.
declare module '*.astro' {
	import type { AstroComponentFactory } from 'astro/runtime/server/render/astro/factory.js';
	const component: AstroComponentFactory;
	export default component;
}
