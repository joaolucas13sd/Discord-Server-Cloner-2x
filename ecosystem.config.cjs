// Para deixar o bot ligado 24h num PC ou VPS com pm2 (veja HOSPEDAGEM.md):
//   npm ci && npm run build && npx pm2 start ecosystem.config.cjs && npx pm2 save
module.exports = {
	apps: [
		{
			name: 'bot-anuncios',
			script: 'lib/index.js',
			autorestart: true,
			max_memory_restart: '300M',
			// Menos memória (o mesmo que src/memoria-inicial.ts faz fora do pm2)
			node_args: ['--max-semi-space-size=1', '--expose-gc'],
			env: {
				NODE_ENV: 'production',
				MALLOC_MMAP_THRESHOLD_: '131072',
				MALLOC_TRIM_THRESHOLD_: '131072',
				MALLOC_ARENA_MAX: '2',
			},
		},
	],
};
