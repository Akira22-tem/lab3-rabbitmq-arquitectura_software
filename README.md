# Laboratorio No. 3 — Sistema de Procesamiento de Órdenes con RabbitMQ
### Arquitectura de Software — ESPE

Este proyecto implementa el patrón **Productor/Consumidor** pedido en la
actividad: la tienda registra la venta al instante (Componente A) y delega
la facturación pesada (generar PDF + enviar correo) a un proceso en
segundo plano (Componente B), usando **RabbitMQ** como intermediario de
mensajes.

```
lab3-rabbitmq/
├── producer/              Componente A - Productor / Checkout
│   ├── server.js
│   ├── package.json
│   └── public/
│       ├── index.html     Formulario de compra (interfaz gráfica)
│       └── style.css
├── consumer/               Componente B - Consumidor / Worker
│   ├── worker.js
│   ├── package.json
│   └── public/
│       ├── dashboard.html Panel en vivo (interfaz gráfica)
│       └── dashboard.css
├── simular_10_compras.sh  Script para la prueba de comprobación
└── README.md
```

---

## 1. Requisitos previos (Ubuntu Server 24.04)

```bash
sudo apt update
sudo apt install -y docker.io curl
sudo usermod -aG docker $USER
newgrp docker
```

Instalar Node.js (versión LTS):

```bash
curl -fsSL https://deb.nodesource.com/setup_20.x | sudo -E bash -
sudo apt install -y nodejs
node -v
npm -v
```

---

## 2. Levantar RabbitMQ con Docker (con interfaz de administración)

```bash
docker run -d --name rabbitmq-lab3 \
  -p 5672:5672 \
  -p 15672:15672 \
  rabbitmq:3-management
```

- **5672** → puerto que usan las aplicaciones (AMQP) para publicar/consumir.
- **15672** → interfaz web de administración.

Por defecto el usuario `guest` de RabbitMQ **solo funciona desde
localhost**. Si vas a entrar a la interfaz desde otra máquina (o desde el
navegador de tu Windows hacia la VM de Ubuntu), crea un usuario admin:

```bash
docker exec -it rabbitmq-lab3 rabbitmqctl add_user admin admin123
docker exec -it rabbitmq-lab3 rabbitmqctl set_user_tags admin administrator
docker exec -it rabbitmq-lab3 rabbitmqctl set_permissions -p / admin ".*" ".*" ".*"
```

Verifica que el contenedor esté corriendo:

```bash
docker ps
```

Abre en el navegador: `http://IP_DEL_SERVIDOR:15672` → usuario `admin` /
contraseña `admin123` (o `guest`/`guest` si entras desde localhost).

---

## 3. Instalar dependencias de cada componente

```bash
cd producer
npm install
cd ../consumer
npm install
cd ..
```

Esto descarga `express` (servidor web) y `amqplib` (cliente de RabbitMQ
para Node.js).

---

## 4. Ejecutar el Componente A (Productor / Checkout)

```bash
cd producer
node server.js
```

Deberías ver:

```
🐇 [Productor] Conectado a RabbitMQ. Cola lista: cola_facturacion
🛒 [Componente A - Productor] escuchando en http://0.0.0.0:3000
```

Abre en el navegador: `http://IP_DEL_SERVIDOR:3000` → verás el formulario
de checkout (interfaz gráfica). Al llenarlo y dar clic en **"Registrar
Compra"**, el pedido se publica en `cola_facturacion` y la página responde
al instante, sin esperar la facturación.

---

## 5. Ejecutar el Componente B (Consumidor / Worker)

En **otra terminal**:

```bash
cd consumer
node worker.js
```

Deberías ver:

```
👷 [Consumidor] Iniciado. Escuchando cola_facturacion...
📊 [Componente B - Dashboard] visible en http://0.0.0.0:4000
```

Abre en el navegador: `http://IP_DEL_SERVIDOR:4000` → verás el dashboard
en vivo (interfaz gráfica) que se actualiza automáticamente cada vez que
el worker procesa un pedido: primero muestra "Generando PDF..." y 4
segundos después "Enviando correo... Finalizado."

---

## 6. Prueba de comprobación (para el video)

Esta es la secuencia exacta que pide la guía:

1. **Apaga el Componente B** (Ctrl+C en la terminal del worker).
2. **Ejecuta el Componente A 10 veces seguidas.** Tienes dos formas:
   - Manual: llena el formulario web 10 veces (cambiando el ID de orden).
   - Automática (recomendada para el video, ahorra tiempo): con el
     Componente A corriendo, en otra terminal ejecuta:
     ```bash
     chmod +x simular_10_compras.sh
     ./simular_10_compras.sh
     ```
3. **Entra a la interfaz web de RabbitMQ** (`http://IP:15672`) → pestaña
   **Queues** → clic en `cola_facturacion` → muestra en el video que el
   contador **Ready** marca **10** mensajes almacenados (los mensajes
   sobrevivieron aunque el consumidor estaba apagado, gracias a
   `durable: true` y `persistent: true`).
4. **Enciende el Componente B** (`node worker.js`) y muestra cómo va
   procesando los 10 mensajes **uno por uno** (con la pausa de 4 segundos
   cada uno), tanto en la consola como en el dashboard web
   (`http://IP:4000`). Verifica que el contador de `cola_facturacion` en
   la interfaz de RabbitMQ va bajando de 10 a 0 sin perder ningún mensaje.

---

## 7. Estructura del mensaje JSON (formato exigido)

```json
{
  "id_orden": 1024,
  "cliente": "Juan Perez",
  "monto": 99.50,
  "email": "juan@espe.edu.ec"
}
```

---

## 8. Conclusión técnica sugerida para el video

**Pregunta:** ¿Por qué es más seguro usar RabbitMQ en lugar de guardar las
tareas pendientes directamente en una base de datos relacional?

Puntos que puedes desarrollar con tus propias palabras al final del video:

- **Diseño nativo para colas (FIFO + entrega garantizada):** RabbitMQ
  fue construido específicamente para mensajería; garantiza el orden de
  llegada y confirma la entrega con `ack`. Una tabla SQL usada como cola
  requiere lógica extra (`SELECT ... FOR UPDATE`, banderas de estado,
  índices) para simular lo mismo, y es fácil introducir errores de
  concurrencia (dos workers tomando la misma fila a la vez).
- **No hay "polling":** con una base de datos, el worker tendría que
  preguntar constantemente ("¿hay tareas nuevas?") cada cierto tiempo,
  generando carga innecesaria. RabbitMQ **empuja** el mensaje al worker en
  cuanto llega, de forma eficiente.
- **Desacoplamiento real:** si el worker se cae, los mensajes quedan
  seguros en la cola (`durable` + `persistent`) esperando a que el worker
  vuelva, sin bloquear ni afectar la tabla principal de ventas.
- **Control de flujo (`prefetch`):** RabbitMQ permite limitar cuántos
  mensajes procesa un worker a la vez, evitando que se sature. Una base de
  datos relacional no ofrece ese control de manera nativa.
- **Escalabilidad horizontal sencilla:** para procesar más rápido, basta
  con levantar más instancias del Componente B escuchando la misma cola;
  RabbitMQ reparte automáticamente los mensajes entre ellas. Escalar
  "consumidores" de una tabla SQL es mucho más complejo y propenso a
  bloqueos (locks).
- **La base de datos no fue diseñada para esto:** usarla como cola le
  agrega una carga de escritura/lectura constante que compite con las
  consultas normales del negocio (por ejemplo, el catálogo o el historial
  de compras), degradando el rendimiento general del sistema.

---

## 9. Entregables

1. Código fuente documentado (esta carpeta completa: `producer/` y
   `consumer/`).
2. Video de 4 a 8 minutos mostrando los pasos de la sección 6.
3. Conclusión técnica al final del video (sección 8).
