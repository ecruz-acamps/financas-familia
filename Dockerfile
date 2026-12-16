FROM node:22-alpine
WORKDIR /app
COPY server.js ./
COPY public ./public
RUN mkdir -p /dados && chown node:node /dados
ENV DATA_DIR=/dados PORT=8080
VOLUME /dados
EXPOSE 8080
USER node
CMD ["node","server.js"]
