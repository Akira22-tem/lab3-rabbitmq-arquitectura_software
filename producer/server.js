/**
 * COMPONENTE A - PRODUCTOR / CHECKOUT
 * Laboratorio No. 3 - Arquitectura de Software - ESPE
 * -----------------------------------------------------
 * Simula la pantalla de "Checkout" de una tienda de licencias de software.
 * Cuando el cliente confirma la compra:
 *   1. El navegador (index.html) envia los datos por POST a /api/checkout
 *   2. Este servidor arma el JSON del pedido
 *   3. Publica ("produce") ese JSON en la cola "cola_facturacion" de RabbitMQ
 *   4. Responde INMEDIATAMENTE al navegador, sin esperar a que se generen
 *      las facturas ni se envien correos (eso lo hace el Componente B).
 *
 * Con esto la pagina web nunca se "cuelga" aunque lleguen cientos de
 * compras por minuto (ej. Black Friday).
 */

const express = require('express');
const amqp = require('amqplib');
const path = require('path');

const app = express();
const PORT = process.env.PORT || 3000;
const RABBIT_URL = process.env.RABBIT_URL || 'amqp://admin:admin123@localhost:5672';
const QUEUE_NAME = 'cola_facturacion';

app.use(express.json());
app.use(express.static(path.join(__dirname, 'public')));

let channel = null;

// Nos conectamos UNA sola vez a RabbitMQ y reutilizamos el canal
// (abrir una conexion nueva por cada venta seria muy lento).
async function conectarRabbit() {
  try {
    const conexion = await amqp.connect(RABBIT_URL);
    channel = await conexion.createChannel();

    // durable:true -> si RabbitMQ se reinicia, la cola no desaparece
    await channel.assertQueue(QUEUE_NAME, { durable: true });
    console.log('🐇 [Productor] Conectado a RabbitMQ. Cola lista:', QUEUE_NAME);

    conexion.on('close', () => {
      console.log('⚠️  [Productor] Conexion con RabbitMQ cerrada, reintentando en 3s...');
      channel = null;
      setTimeout(conectarRabbit, 3000);
    });
  } catch (error) {
    console.error('❌ [Productor] No se pudo conectar a RabbitMQ, reintentando en 3s...', error.message);
    setTimeout(conectarRabbit, 3000);
  }
}
conectarRabbit();

// Endpoint que consume el formulario HTML (index.html)
app.post('/api/checkout', async (req, res) => {
  const { id_orden, cliente, monto, email } = req.body;

  if (!id_orden || !cliente || !monto || !email) {
    return res.status(400).json({ ok: false, mensaje: '⚠ Faltan datos del pedido' });
  }

  if (!channel) {
    return res.status(503).json({ ok: false, mensaje: '⚠ RabbitMQ no disponible, intente de nuevo' });
  }

  const pedido = {
    id_orden: Number(id_orden),
    cliente: String(cliente),
    monto: Number(monto),
    email: String(email)
  };

  // PATRÓN PRODUCTOR/CONSUMIDOR:
  // Publicamos el mensaje en la cola. persistent:true -> se guarda en disco
  // por si RabbitMQ se cae antes de que el worker lo procese.
  channel.sendToQueue(QUEUE_NAME, Buffer.from(JSON.stringify(pedido)), {
    persistent: true
  });

  console.log(`🧾 [Productor] Orden #${pedido.id_orden} enviada a cola_facturacion`);

  // Respondemos YA, sin esperar la facturacion/envio de correo.
  res.json({
    ok: true,
    mensaje: `✅ Venta registrada instantaneamente. Orden #${pedido.id_orden} en cola de facturacion.`
  });
});

app.listen(PORT, '0.0.0.0', () => {
  console.log(`🛒 [Componente A - Productor] escuchando en http://0.0.0.0:${PORT}`);
});
