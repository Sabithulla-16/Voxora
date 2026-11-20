import { WebSocket } from 'ws';
import jwt from 'jsonwebtoken';
import dotenv from 'dotenv';
dotenv.config();

const token = jwt.sign(
  { sub: '+91 8400 156789', type: 'access' },
  process.env.JWT_SECRET,
  { expiresIn: '15m' }
);

const ws = new WebSocket('ws://127.0.0.1:3000/v1/ws');

ws.on('open', () => {
  console.log('Sender connected, authenticating...');
  ws.send(JSON.stringify({ type: 'connection.authenticate', accessToken: token }));
});

let deliveredCount = 0;

ws.on('message', (data) => {
  const msg = JSON.parse(data.toString());

  if (msg.type === 'connection.authenticated') {
    console.log('Authenticated! Sending rapid messages 3 seconds apart...');
    
    // Msg 1 immediately
    const id1 = 'rapid-1-' + Date.now();
    ws.send(JSON.stringify({
      type: 'message.send',
      messageId: id1,
      to: '+91 8400 190123',
      ciphertext: JSON.stringify({ type: 'text', text: 'First message (0s)' }),
    }));
    console.log('Sent msg 1:', id1);

    // Msg 2 after 3 seconds (was previously blocked by 30s throttle)
    setTimeout(() => {
      const id2 = 'rapid-2-' + Date.now();
      ws.send(JSON.stringify({
        type: 'message.send',
        messageId: id2,
        to: '+91 8400 190123',
        ciphertext: JSON.stringify({ type: 'text', text: 'Second message (after 3s)' }),
      }));
      console.log('Sent msg 2:', id2);
    }, 3000);

    // Msg 3 after 6 seconds (was previously blocked by 30s throttle)
    setTimeout(() => {
      const id3 = 'rapid-3-' + Date.now();
      ws.send(JSON.stringify({
        type: 'message.send',
        messageId: id3,
        to: '+91 8400 190123',
        ciphertext: JSON.stringify({ type: 'text', text: 'Third message (after 6s)' }),
      }));
      console.log('Sent msg 3:', id3);
    }, 6000);
  }

  if (msg.type === 'message.delivered') {
    deliveredCount++;
    console.log(`[DELIVERY] Message ${msg.messageId} delivered! Total delivered: ${deliveredCount}`);
    if (deliveredCount >= 3) {
      console.log('SUCCESS: All 3 rapid messages were delivered successfully!');
      ws.close();
      process.exit(0);
    }
  }
});

setTimeout(() => {
  console.log(`Finished test with ${deliveredCount}/3 deliveries confirmed`);
  ws.close();
  process.exit(0);
}, 15000);
