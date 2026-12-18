# SPDX-License-Identifier: Apache-2.0
# cadcraft serve in a container. Build it from the packed package's folder (README-CONTAINER.md beside this file).
FROM docker.io/library/node:22-slim
ENV NODE_ENV=production
WORKDIR /opt/cadcraft
COPY . .
# pdfjs-dist (optional, reads PDF markups) is the only thing npm fetches
RUN npm install --omit=dev --no-audit --no-fund --ignore-scripts && mkdir /data && chown node:node /data
USER node
EXPOSE 8787
ENTRYPOINT ["node", "cli/cadcraft.mjs", "serve", "--host", "0.0.0.0", "--port", "8787", "--root", "/data"]
# a new token at every start, shown in the log; give your own with -e CADCRAFT_SERVE_TOKEN=…
CMD ["--print-token"]
