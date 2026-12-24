FROM golang:1.23-alpine AS build
WORKDIR /src
COPY . .
RUN CGO_ENABLED=0 go build -mod=mod -o /pharmatrace .

FROM alpine:3.20
COPY --from=build /pharmatrace /usr/local/bin/pharmatrace
USER nobody
EXPOSE 9999
CMD ["pharmatrace"]
