# Para hospedar em VPS ou em plataformas que usam Docker.
# docker build -t bot-anuncios .
# docker run -d --restart unless-stopped -e DISCORD_TOKEN=seu_token -e FUSO_HORARIO=America/Sao_Paulo -v bot-dados:/app/data bot-anuncios

FROM node:22-alpine AS build
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci
COPY tsconfig.json ./
COPY scripts ./scripts
COPY src ./src
RUN npm run build && npm prune --omit=dev

FROM node:22-alpine
WORKDIR /app
ENV NODE_ENV=production
COPY --from=build /app/package.json ./
COPY --from=build /app/node_modules ./node_modules
COPY --from=build /app/lib ./lib
# Ícones que o bot envia ao Discord como emojis do aplicativo, e o banner do /painel
COPY emojis ./emojis
COPY assets ./assets
# Tudo o que o bot salva (configurações, sorteios, mensagens automáticas...): use um volume para não perder ao atualizar
RUN mkdir -p /app/data && chown node:node /app/data
VOLUME /app/data
USER node
CMD ["node", "lib/index.js"]
