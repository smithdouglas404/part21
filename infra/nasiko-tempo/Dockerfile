# Grafana Tempo trace store for Nasiko's TokenOps session and request traces.
FROM grafana/tempo:2.6.1
COPY tempo.yaml /etc/tempo.yaml
CMD ["-config.file=/etc/tempo.yaml"]
