# Builds every command in cmd/ into one small image; compose picks the binary per service.
FROM golang:1.26-alpine AS build
WORKDIR /src
COPY go.mod go.sum ./
RUN go mod download
COPY . .
RUN CGO_ENABLED=0 go build -trimpath -ldflags="-s -w" -o /out/ ./cmd/... && mkdir /out/data

FROM gcr.io/distroless/static-debian12:nonroot
COPY --from=build /out/ /usr/local/bin/
# Importer's dataset cache; owned by nonroot so a named volume mounted here is writable.
COPY --from=build --chown=nonroot:nonroot /out/data /app/data
WORKDIR /app
