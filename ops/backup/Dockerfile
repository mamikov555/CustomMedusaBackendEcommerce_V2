FROM alpine:3.20

RUN apk add --no-cache bash postgresql16-client restic openssh-client tzdata tar zstd

COPY backup-loop.sh /usr/local/bin/backup-loop.sh
RUN chmod +x /usr/local/bin/backup-loop.sh

ENTRYPOINT ["/usr/local/bin/backup-loop.sh"]
