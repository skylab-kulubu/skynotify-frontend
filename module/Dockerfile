# The panel module's files behind a static file server. One image for sandbox and production: nothing
# in it names either. Built from the repository's root, because the screens are src/'s, and src/lib reads emails/:
#   docker build -f module/Dockerfile --build-arg MODULE_COMMIT="$(git rev-parse HEAD)" .
# The page a template is rendered in, with the site's own packages, so that a mail looks alike in both places
FROM node:26.15.1-alpine3.25@sha256:5f34ae846dc28d3666d2929d94301a3cf79ca946c36f467525ee869dfb171e33 AS sandbox
WORKDIR /repo
COPY package.json yarn.lock .yarnrc.yml tsconfig.json ./
COPY .yarn/releases .yarn/releases
RUN node .yarn/releases/yarn-4.14.1.cjs install --immutable
COPY scripts/build-editor-assets.ts scripts/
COPY src src
COPY emails emails
RUN node .yarn/releases/yarn-4.14.1.cjs editor:assets

FROM node:26.15.1-alpine3.25@sha256:5f34ae846dc28d3666d2929d94301a3cf79ca946c36f467525ee869dfb171e33 AS build
WORKDIR /repo
COPY .yarnrc.yml ./
COPY .yarn/releases .yarn/releases
COPY module/package.json module/yarn.lock module/.yarnrc.yml module/
COPY module/vendor module/vendor
RUN cd module && node ../.yarn/releases/yarn-4.14.1.cjs install --immutable
COPY src src
# src/lib reads a few of the e-mails' helpers
COPY emails emails
COPY module module
COPY --from=sandbox /repo/public/render-sandbox public/render-sandbox
# The commit names the build: the path it is served at and the image's tag are its first seven characters
ARG MODULE_COMMIT
RUN cd module && MODULE_COMMIT="$MODULE_COMMIT" node scripts/build.ts \
 && sed -i "s/@VERSION@/sha-$(printf %.7s "$MODULE_COMMIT")/" sws.toml

# The server's own binary and nothing else: no shell, no package manager, no libraries
FROM ghcr.io/static-web-server/static-web-server:2.44.4@sha256:9816c7236b4ff2b591f0866870943efd56887803bf6fd4e7d7195790933b58d9
COPY --from=build /repo/module/dist/public /srv
COPY --from=build /repo/module/sws.toml /sws.toml
COPY module/licenses /licenses
# The line for core's module registry. Not served: read it with `docker cp`
COPY --from=build /repo/module/dist/modul.json /modul.json
USER 65532:65532
EXPOSE 8080
# No HEALTHCHECK, which would need a program to run: the edge asks GET /health
CMD ["--config-file", "/sws.toml"]
