/**
 * COMPONENTE B - CONSUMIDOR / WORKER DE FACTURACION
 * Laboratorio No. 3 - Arquitectura de Software - ESPE
 * -----------------------------------------------------
 * Corre en un bucle infinito escuchando la cola "cola_facturacion".
 * Por cada pedido que llega:
 *   1. Simula la generacion del PDF de la factura (4 segundos)
 *   2. Simula el envio del correo de confirmacion
 *   3. Confirma el mensaje a RabbitMQ (ack) para que se elimine de la cola
 *
 * Ademas expone un mini dashboard web (http://localhost:4000) que muestra
 * en tiempo real, via Server-Sent Events, cada pedido que se va procesando
 * (cumple el requisito de interfaz grafica del componente).
 */

const amqp = require('amqplib');
const express = require('express');
const path = require('path');

const RABBIT_URL = process.env.RABBIT_URL || 'amqp://admin:admin123@localhost:5672';
const QUEUE_NAME = 'cola_facturacion';
const PORT = process.env.PORT || 4000;

// ---------- Mini servidor para el dashboard visual ----------
const app = express();
app.use(express.static(path.join(__dirname, 'public')));

let sseClients = [];

app.get('/events', (req, res) => {
  res.set({
    'Content-Type': 'text/event-stream',
    'Cache-Control': 'no-cache',
    Connection: 'keep-alive'
  });
  res.flushHeaders();
  sseClients.push(res);

  req.on('close', () => {
    sseClients = sseClients.filter((c) => c !== res);
  });
});

function emitirEvento(data) {
  const payload = `data: ${JSON.stringify(data)}\n\n`;
  sseClients.forEach((c) => c.write(payload));
}

app.listen(PORT, '0.0.0.0', () => {
  console.log(`📊 [Componente B - Dashboard] visible en http://0.0.0.0:${PORT}`);
});

// ---------- Logica del consumidor ----------
function esperar(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

async function iniciarWorker() {
  try {
    const conexion = await amqp.connect(RABBIT_URL);
    const channel = await conexion.createChannel();
    await channel.assertQueue(QUEUE_NAME, { durable: true });

    // Procesa UN mensaje a la vez, tal como pide la practica
    // (mientras uno se "factura" los demas esperan en la cola).
    channel.prefetch(1);

    console.log('👷 [Consumidor] Iniciado. Escuchando cola_facturacion...');
    emitirEvento({ tipo: 'estado', texto: 'Worker conectado. Esperando pedidos...' });

    channel.consume(
      QUEUE_NAME,
      async (msg) => {
        if (!msg) return;

        const pedido = JSON.parse(msg.content.toString());

        const txtGenerando = `Generando PDF para la orden ${pedido.id_orden}...`;
        console.log(`📄 ${txtGenerando}`);
        emitirEvento({ tipo: 'procesando', pedido, texto: txtGenerando });

        await esperar(4000); // simula la creacion del PDF (4 segundos)

        const txtEnviando = `Enviando correo a ${pedido.email}... Finalizado.`;
        console.log(`📧 ${txtEnviando}`);
        emitirEvento({ tipo: 'finalizado', pedido, texto: txtEnviando });

        channel.ack(msg); // confirmamos a RabbitMQ que el trabajo se completo
      },
      { noAck: false }
    );

    conexion.on('close', () => {
      console.log('⚠️  [Consumidor] Conexion cerrada. Reintentando en 3s...');
      emitirEvento({ tipo: 'estado', texto: 'Conexion perdida, reintentando...' });
      setTimeout(iniciarWorker, 3000);
    });
  } catch (error) {
    console.error('❌ [Consumidor] No se pudo conectar a RabbitMQ, reintentando en 3s...', error.message);
    setTimeout(iniciarWorker, 3000);
  }
}

iniciarWorker();
