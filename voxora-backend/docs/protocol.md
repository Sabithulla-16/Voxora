# Voxora Real-Time Messaging Protocol

## 1. Overview
The Voxora Messaging Protocol is a WebSocket-based real-time communication protocol for one-on-one instant messaging, status receipts, and queue synchronization.

- **Transport**: Secure WebSocket (`wss://` / `ws://`) over HTTP/1.1 at `/v1/ws`.
- **Encoding**: JSON UTF-8.
- **Privacy & Security**:
  - The server **never** reads, parses, or stores message content in plain text.
  - Payloads are transferred as opaque strings (`ciphertext`, e.g. encrypted prekey bundles or double-ratchet ciphertext) with a configurable maximum size limit (default `64 KB`).
  - No plaintext payloads, cryptographic private keys, auth tokens, or client credentials are ever logged by the server.
- **Offline Delivery**:
  - Messages destined for offline recipients are stored in the server's offline queue (`message_queue`).
  - Stored messages expire after 7 days (hourly cleanup job).
  - Messages are purged from the queue as soon as the recipient acknowledges them.

---

## 2. Connection Lifecycle & Handshake

### 2.1 Handshake & Authentication
Upon establishing a WebSocket connection to `GET /v1/ws`, the client has **5 seconds** to send a `connection.authenticate` message containing a valid Voxora JWT Bearer access token.
If authentication is not received or fails within 5 seconds, the server terminates the connection with WebSocket close code `4001` (`Unauthorized`).

#### Client Authentication Frame
```json
{
  "type": "connection.authenticate",
  "accessToken": "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9..."
}
```

#### Server Authentication Response
Upon successful verification:
```json
{
  "type": "connection.authenticated",
  "number": "+1001"
}
```

If the token is expired or malformed:
The connection is closed immediately with code `4001`.

### 2.2 Heartbeat (Ping/Pong)
- The server sends a WebSocket ping frame (`PING`) every **30 seconds**.
- The client must respond with a standard WebSocket pong frame (`PONG`).
- If no pong response or traffic is received within 2 consecutive intervals, the connection is dropped.

### 2.3 Rate Limiting
- Rate limit: **30 messages per 10-second sliding window** per WebSocket connection.
- If exceeded, the server terminates the connection with WebSocket close code `1008` (`Policy Violation`).

---

## 3. Client -> Server Events

### 3.1 `message.send`
Used to send a new encrypted message to a recipient.

```json
{
  "type": "message.send",
  "messageId": "123e4567-e89b-12d3-a456-426614174000",
  "recipientNumber": "+1002",
  "ciphertext": "BASE64_OR_HEX_OPAQUE_ENCRYPTED_STRING"
}
```

- `messageId`: Client-generated UUIDv4.
- `recipientNumber`: Valid Voxora phone number.
- `ciphertext`: Max size 65,536 bytes (64 KB).

#### Server Response:
- Success: `message.accepted`
- Failure (e.g. invalid format, payload too large): `message.failed`

---

### 3.2 `message.delivered`
Sent by the recipient device after it has received and processed an incoming message.

```json
{
  "type": "message.delivered",
  "messageId": "123e4567-e89b-12d3-a456-426614174000",
  "senderNumber": "+1001"
}
```
*Note: `senderNumber` is the original sender of the message to whom the receipt should be routed.*

---

### 3.3 `message.read`
Sent by the recipient device when the user opens and views the conversation containing the message.

```json
{
  "type": "message.read",
  "messageId": "123e4567-e89b-12d3-a456-426614174000",
  "senderNumber": "+1001"
}
```

---

### 3.4 `queue.sync`
Requests offline messages and receipts queued for the authenticated user. Typically sent immediately upon reconnecting.

```json
{
  "type": "queue.sync",
  "limit": 50
}
```
*Optional `limit`: defaults to 50, maximum 100.*

---

### 3.5 `queue.acknowledge`
Acknowledges delivery of queued items and signals the server to permanently delete them from the queue.

```json
{
  "type": "queue.acknowledge",
  "messageIds": [
    "123e4567-e89b-12d3-a456-426614174000",
    "223e4567-e89b-12d3-a456-426614174001"
  ]
}
```

---

## 4. Server -> Client Events

### 4.1 `message.accepted`
Confirms the server accepted the message. Sent immediately upon acceptance. If the recipient or sender has blocked the other party, `message.accepted` is still returned to prevent leaking block status, but the payload is discarded.

```json
{
  "type": "message.accepted",
  "messageId": "123e4567-e89b-12d3-a456-426614174000"
}
```

---

### 4.2 `message.failed`
Sent if the message failed validation, exceeded the size quota, or could not be processed.

```json
{
  "type": "message.failed",
  "messageId": "123e4567-e89b-12d3-a456-426614174000",
  "reason": "CIPHERTEXT_TOO_LARGE"
}
```

---

### 4.3 `message.received`
Pushed directly to the recipient client when a new message arrives.

```json
{
  "type": "message.received",
  "messageId": "123e4567-e89b-12d3-a456-426614174000",
  "senderNumber": "+1001",
  "ciphertext": "BASE64_OR_HEX_OPAQUE_ENCRYPTED_STRING",
  "timestamp": 1710700000000
}
```

---

### 4.4 `message.delivered`
Pushed to the original sender when the recipient acknowledges delivery.

```json
{
  "type": "message.delivered",
  "messageId": "123e4567-e89b-12d3-a456-426614174000",
  "recipientNumber": "+1002",
  "timestamp": 1710700001000
}
```

---

### 4.5 `message.read`
Pushed to the original sender when the recipient opens the message.

```json
{
  "type": "message.read",
  "messageId": "123e4567-e89b-12d3-a456-426614174000",
  "recipientNumber": "+1002",
  "timestamp": 1710700005000
}
```

---

### 4.6 `queue.items`
Returned in response to `queue.sync` or pushed on login if pending queue entries exist.

```json
{
  "type": "queue.items",
  "items": [
    {
      "messageId": "123e4567-e89b-12d3-a456-426614174000",
      "kind": "message",
      "senderNumber": "+1001",
      "recipientNumber": "+1002",
      "ciphertext": "BASE64_OR_HEX_OPAQUE_ENCRYPTED_STRING",
      "createdAt": 1710700000000
    },
    {
      "messageId": "888e4567-e89b-12d3-a456-426614174888",
      "kind": "receipt",
      "senderNumber": "+1002",
      "recipientNumber": "+1001",
      "ciphertext": "delivered",
      "createdAt": 1710700002000
    }
  ],
  "hasMore": false
}
```

---

## 5. REST Block Endpoints

Blocks are managed via authenticated REST endpoints and synchronized to client devices.

### 5.1 Block a Number
- **Method**: `PUT`
- **Path**: `/v1/blocks/:number`
- **Auth**: Required (`Authorization: Bearer <accessToken>`)
- **Response**: `200 OK`
```json
{
  "success": true,
  "blockedNumber": "+1002"
}
```

### 5.2 Unblock a Number
- **Method**: `DELETE`
- **Path**: `/v1/blocks/:number`
- **Auth**: Required (`Authorization: Bearer <accessToken>`)
- **Response**: `200 OK`
```json
{
  "success": true,
  "unblockedNumber": "+1002"
}
```

### 5.3 List Blocked Numbers
- **Method**: `GET`
- **Path**: `/v1/blocks`
- **Auth**: Required (`Authorization: Bearer <accessToken>`)
- **Response**: `200 OK`
```json
{
  "blockedNumbers": [
    "+1002",
    "+1005"
  ]
}
```

---

## 6. Security & Block Enforcement Behavior
1. **Silent Drops**: If User A blocks User B (or vice versa), any messages sent between them return `message.accepted` to the sender, but the server silently drops the payload without queueing or delivering it.
2. **Receipt Spoof Prevention**: Receipts (`message.delivered`, `message.read`) can only be issued by the authenticated user who was the designated recipient of that `messageId`.
3. **Queue Deduplication**: The database enforces `UNIQUE(sender_number, message_id, kind)`. Repeated identical sends return `message.accepted` without creating duplicate queue entries.
