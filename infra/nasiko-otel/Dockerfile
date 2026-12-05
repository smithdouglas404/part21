# OpenTelemetry collector for the self-hosted Nasiko stack (traces → Tempo, logs → Loki).
# Config from Nasiko-Labs/nasiko observability/config, with Railway private hostnames.
FROM otel/opentelemetry-collector-contrib:0.119.0
COPY config.yaml /etc/otelcol/config.yaml
CMD ["--config=/etc/otelcol/config.yaml"]
