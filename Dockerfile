FROM node:20-alpine
WORKDIR /app

# Instala dependencias primeiro (cache de camada)
COPY package.json ./
RUN npm install --omit=dev

# Copia o restante do codigo
COPY . .

EXPOSE 3000
CMD ["node", "src/server.js"]
