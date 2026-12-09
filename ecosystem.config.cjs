// Para deixar o bot ligado 24h num PC ou VPS com pm2 (veja HOSPEDAGEM.md):
//   npm ci && npm run build && npx pm2 start ecosystem.config.cjs && npx pm2 save
module.exports = {
	apps: [
		{
			name: 'bot-anuncios',
			script: 'lib/index.js',
			autorestart: true,
			max_memory_restart: '300M',
			env: { NODE_ENV: 'production' },
		},
	],
};
