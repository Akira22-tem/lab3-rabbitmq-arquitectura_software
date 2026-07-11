#!/bin/bash
# ---------------------------------------------------------------
# Simula 10 compras seguidas contra el Componente A (Productor).
# Úsalo en el paso de comprobación: apaga el Componente B,
# corre este script, y verifica en la interfaz de RabbitMQ
# (puerto 15672) que hay 10 mensajes encolados.
#
# Uso: ./simular_10_compras.sh
# (asegúrate de que el Componente A esté corriendo en el puerto 3000)
# ---------------------------------------------------------------

URL="http://localhost:3000/api/checkout"

for i in $(seq 1 10); do
  ID_ORDEN=$((1000 + i))
  echo "Enviando orden #$ID_ORDEN..."
  curl -s -X POST "$URL" \
    -H "Content-Type: application/json" \
    -d "{\"id_orden\": $ID_ORDEN, \"cliente\": \"Cliente Prueba $i\", \"monto\": 99.50, \"email\": \"cliente$i@espe.edu.ec\"}" \
    | echo
  echo "----------------------------------------"
done

echo "✅ Se enviaron 10 pedidos a cola_facturacion."
echo "Revisa http://localhost:15672 -> Queues -> cola_facturacion"
