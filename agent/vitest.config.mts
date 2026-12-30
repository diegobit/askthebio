import { defineWorkersConfig } from '@cloudflare/vitest-pool-workers/config';

export default defineWorkersConfig({
	test: {
		watch: false,
		poolOptions: {
			workers: {
				wrangler: { configPath: './wrangler.toml' },
				miniflare: { bindings: { OPENAI_API_KEY: 'test-key' } },
			},
		},
	},
});
