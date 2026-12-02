#!/usr/bin/env bash
set -euo pipefail

# Solo prepara la distribución de Maven; las pruebas se ejecutan en otro paso.
raiz=$(cd -- "$(dirname -- "${BASH_SOURCE[0]}")/.." && pwd)
cd "$raiz/backend"

for intento in 1 2 3; do
  echo "Preparando Maven (intento $intento de 3)."
  if MVNW_VERBOSE=true timeout --kill-after=5s 60s bash ./mvnw -B -ntp --version; then
    exit 0
  else
    resultado=$?
  fi

  echo "La preparación de Maven falló con código $resultado." >&2
  if [ "$intento" -eq 3 ]; then
    echo 'No se pudo preparar Maven. Las pruebas no se ejecutaron.' >&2
    exit "$resultado"
  fi

  espera=$((5 + (intento - 1) * 10))
  echo "Se reintentará la preparación en $espera segundos." >&2
  sleep "$espera"
done
