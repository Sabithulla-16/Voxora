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
  "type": "connection.authenticated"
}
```

If the token is expired, invalid, or forged:
The connection is closed immediately with code `4001` and reason `"Invalid or expired token"`.

### 2.2 Heartbeat (Ping/Pong)
- The server sends a WebSocket ping frame (`PING`) every **30 seconds**.
- The client must respond with a standard WebSocket pong frame (`PONG`).
- If no pong response or traffic is received within 2 consecutive intervals, the connection is dropped.

### 2.3 Rate Limiting
- Rate limit: **30 messages per 10-second sliding window** per WebSocket connection.
- If exceeded, the server terminates the connection with WebSocket close code `1008` (`Policy Violation`).

### 2.4 WebSocket Close Codes
| Code | Reason | Meaning | Client Behavior |
|---|---|---|---|
| `1000` | Normal Closure | Normal client or server disconnect | Do not auto-reconnect if initiated by user |
| `1012` | Service Restarting | Backend rolling deploy / restart | Reconnect after short exponential backoff (~2.5s) |
| `1008` | Policy Violation | Message or typing rate limit exceeded | Backoff and reconnect |
| `4001` | Unauthorized | Auth timeout or token expired | Refresh access token using refresh token, then reconnect |
| `4002` | Session Revoked | Token family revoked due to reuse | Sign out locally, return to Welcome |
| `4003` | Signed in on another device | Account logged in from a second device | Sign out locally, retain data, show "Signed in on another device" dialog |

---

## 3. Client -> Server Events

### 3.1 `message.send`
Used to send a new encrypted message to a recipient.

```json
{
  "type": "message.send",
  "messageId": "123e4567-e89b-12d3-a456-426614174000",
  "to": "+91 8400 126789",
  "ciphertext": "BASE64_OR_HEX_OPAQUE_ENCRYPTED_STRING"
}
```

- `messageId`: Client-generated UUIDv4.
- `to`: Valid Voxora phone number.
- `ciphertext`: Max size 65,536 bytes (64 KB).

#### Server Response:
- Success: `message.accepted`
- Failure (e.g. invalid format, payload too large): `message.failed`

---

### 3.2 `message.delivered`
Sent by the recipient device after it has received and persisted an incoming message.

```json
{
  "type": "message.delivered",
  "messageId": "123e4567-e89b-12d3-a456-426614174000",
  "from": "+91 8400 123456"
}
```
*Note: `from` is the original sender of the message to whom the receipt should be routed.*

---

### 3.3 `message.read`
Sent by the recipient device when the user opens and views the conversation containing the message.

```json
{
  "type": "message.read",
  "messageId": "123e4567-e89b-12d3-a456-426614174000",
  "from": "+91 8400 123456"
}
```

---

### 3.4 `queue.sync`
Requests offline messages and receipts queued for the authenticated user. Typically sent immediately upon reconnecting (though server also sends pending items upon connection if any exist).

```json
{
  "type": "queue.sync"
}
```

---

### 3.5 `queue.acknowledge`
Acknowledges delivery of queued items and signals the server to permanently delete them from the database queue.

```json
{
  "type": "queue.acknowledge",
  "ids": [
    "123e4567-e89b-12d3-a456-426614174000",
    "223e4567-e89b-12d3-a456-426614174001"
  ]
}
```

---

### 3.6 `typing.start` & `typing.stop`
Ephemeral indicators sent when the user begins or stops typing a reply in a conversation.

- **Ephemeral**: Never queued in `message_queue` and never persisted to the database.
- **Relay Conditions**:
  - Recipient must currently have an active authenticated WebSocket connection.
  - Neither party has blocked the other.
  - Sender has `typing_enabled = true`.
  - Recipient has `typing_enabled = true`.
  - Otherwise, the server silently drops the event.
- **Rate Limit**: Rate limited independently from messages (max 15 typing events per 5 seconds per connection). Typing events never count against message sending rate limits.

```json
{
  "type": "typing.start",
  "to": "+91 8400 126789"
}
```

```json
{
  "type": "typing.stop",
  "to": "+91 8400 126789"
}
```

---

### 3.7 `presence.subscribe` & `presence.unsubscribe`
Pull-based subscription for real-time online status and last seen timestamps of specific contacts.
Presence is **never broadcasted globally** to all users. Clients subscribe when a chat screen opens and unsubscribe when it closes.

- **Subscription Cap**: Maximum **20 active subscriptions** per WebSocket connection. Attempting to subscribe to more returns `presence.error`.
- **Indistinguishable State Shape**: When the target user hides presence or either user has blocked the other, the server omits `online` and `lastSeen` fields, returning identical shape to an unknown/never-seen user so hiding cannot be detected.

```json
{
  "type": "presence.subscribe",
  "number": "+91 8400 126789"
}
```

```json
{
  "type": "presence.unsubscribe",
  "number": "+91 8400 126789"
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
Sent if the message failed validation or exceeded the size quota.

```json
{
  "type": "message.failed",
  "messageId": "123e4567-e89b-12d3-a456-426614174000",
  "reason": "CIPHERTEXT_TOO_LARGE"
}
```

---

### 4.3 `message.received`
Pushed directly to the recipient client when a new message arrives while they are online.

```json
{
  "type": "message.received",
  "messageId": "123e4567-e89b-12d3-a456-426614174000",
  "from": "+91 8400 123456",
  "ciphertext": "BASE64_OR_HEX_OPAQUE_ENCRYPTED_STRING",
  "createdAt": 1710700000000
}
```

---

### 4.4 `message.delivered`
Pushed to the original sender when the recipient acknowledges delivery.

```json
{
  "type": "message.delivered",
  "messageId": "123e4567-e89b-12d3-a456-426614174000",
  "from": "+91 8400 126789",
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
  "from": "+91 8400 126789",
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
      "from": "+91 8400 123456",
      "ciphertext": "BASE64_OR_HEX_OPAQUE_ENCRYPTED_STRING",
      "createdAt": 1710700000000
    },
    {
      "messageId": "888e4567-e89b-12d3-a456-426614174888",
      "kind": "receipt",
      "from": "+91 8400 126789",
      "receiptType": "delivered",
      "createdAt": 1710700002000
    }
  ]
}
```

---

### 4.7 `typing.start` & `typing.stop`
Relayed by the server to the recipient client when the sender types or stops typing.

```json
{
  "type": "typing.start",
  "from": "+91 8400 123456"
}
```

```json
{
  "type": "typing.stop",
  "from": "+91 8400 123456"
}
```

---

### 4.8 `presence.state`
Sent in response to a `presence.subscribe` request.
When the contact hides their presence, or either user is blocked, `online` and `lastSeen` fields are omitted from the object. The response shape remains identical so clients cannot infer privacy settings vs never-seen status.

```json
{
  "type": "presence.state",
  "number": "+91 8400 126789",
  "online": true,
  "lastSeen": "2026-11-19T10:30:00.000Z"
}
```

When presence is hidden or blocked:
```json
{
  "type": "presence.state",
  "number": "+91 8400 126789"
}
```

---

### 4.9 `presence.online` & `presence.offline`
Pushed live to active subscribers when the target user connects their first socket or disconnects their last remaining socket.

```json
{
  "type": "presence.online",
  "number": "+91 8400 126789"
}
```

```json
{
  "type": "presence.offline",
  "number": "+91 8400 126789",
  "lastSeen": "2026-11-19T10:35:00.000Z"
}
```

---

### 4.10 `presence.error`
Sent when a presence operation fails, such as exceeding the 20-subscription limit per connection.

```json
{
  "type": "presence.error",
  "code": "SUBSCRIPTION_LIMIT_EXCEEDED",
  "message": "Maximum active presence subscriptions (20) exceeded"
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
  "blockedNumber": "+91 8400 126789"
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
  "unblockedNumber": "+91 8400 126789"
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
    "+91 8400 126789",
    "+91 8400 134567"
  ]
}
```

---

## 6. Security, Privacy & Design Assumptions
1. **Silent Drops on Block**: If User A blocks User B (or User B blocks User A), any messages sent between them return `message.accepted` to the sender, but the server silently drops the payload without queueing or delivering it. This avoids disclosing block status.
2. **Receipt Spoof Prevention**: Receipts (`message.delivered`, `message.read`) can only be issued by the authenticated user who was the designated recipient of that `messageId`.
3. **Queue Deduplication**: The database enforces `UNIQUE(sender_number, message_id, kind)`. Repeated identical sends return `message.accepted` without creating duplicate queue entries.
4. **Data-Only FCM Push**: When a message is sent to an offline recipient, the server can trigger a data-only push notification (`{ "type": "new_message" }`) with zero plaintext content or sender numbers revealed.
5. **No Token or Payload Logging**: Ciphertext, JWT tokens, and user credentials are never logged to console or files.
6. **Presence Privacy & Reciprocity**:
   - The server is the single authority enforcing privacy rules (`privacy_settings`).
   - `last_seen_visibility`: `everyone` | `nobody`.
   - `online_visibility`: `everyone` | `same_as_last_seen`.
   - **Strict Reciprocity**: If a user hides their last seen (`nobody`), the server strips others' last seen timestamps when returning presence to them. If a user hides their online status, they cannot view others' live online state.
   - **Block Enforcement**: Blocked pairs never receive presence, typing indicators, or last seen in either direction, and are never informed of the block.
   - **Shape Invariance**: Responses never differ in shape between "user hides status", "blocked pair", or "user has never connected".
   - **No Global Broadcast**: Presence is strictly pull-based with a limit of 20 active subscriptions per socket.
   - **Last Seen Updating**: `last_seen` timestamp is updated in the database ONLY when the user's last remaining active socket disconnects (not on every message or heartbeat). All returned `lastSeen` values are rounded to the minute.
   - **Backgrounded Apps are Offline by Design**: When an app transitions to the background and tears down its WebSocket connection, it is immediately recognized as offline. Presence is only maintained while at least one authenticated foreground socket is responsive.
7. **Link Previews & Receiver IP Protection**:
   - Link preview generation is governed by a local client toggle (`linkPreviews`, default **OFF**).
   - When enabled, the **SENDER's device** fetches OpenGraph metadata and image data URI for the first HTTPS link in the message just before sending, embedding the preview into the encrypted message payload.
   - **Receivers never make any network requests to the target website** to fetch preview cards or images, protecting receivers against IP disclosure and third-party tracking.
   - Outgoing preview fetches have a 3.5s timeout, 64 KB HTML slice cap, <= 25 KB embedded image data URI cap, `credentials: 'omit'` (no cookies), and are never executed when in a conversation with a blocked contact. Results are cached in SQLite.

---

## 7. Authentication, Password Policy & Server-Side Public Profiles

### 7.1 Password Policy
- **Minimum Length**: 8 characters
- **Maximum Length**: 128 characters
- **Common Passwords**: Reject top easily guessed passwords (bundled blacklist)
- **Number Equality**: Password cannot be equal to the user's phone number or 10-digit subscriber number
- **Storage**: Argon2id (`memoryCost: 65536`, `timeCost: 3`, `parallelism: 4`) with cryptographically secure random salt

### 7.2 Escalating Lockout & Anti-Enumeration
- **Lockout Schedule**:
  - 1-4 failures: standard 401 response
  - 5 failures: 1 minute (60s) lockout (429 Too Many Requests)
  - 6 failures: 5 minutes (300s) lockout
  - 7+ failures: 15 minutes (900s) lockout
- **Anti-Enumeration**: Lockout counters are tracked per-number and per-IP before checking database existence. Unregistered and registered numbers experience identical timing and lockout behavior. Unknown numbers trigger a constant-time dummy Argon2id hash.
- **Generic Error**: Unauthorized responses always return `{ "error": "Unauthorized", "message": "Invalid number or password" }`.

### 7.3 Multi-Device & Session Revocation
- **Single Active Device Policy**: On successful login:
  - All existing sessions and refresh tokens for that account are revoked.
  - The previous device's FCM push token is removed (`fcm_token = null`).
  - The previous device's active WebSocket connection is closed with code `4003` (`Signed in on another device`).
- **Logout Endpoint (`POST /v1/auth/logout`)**:
  - Revokes the session refresh token AND deletes the device's FCM token in the same call.

### 7.4 Public Profile & Lookup Endpoint (`GET /v1/numbers/:number`)
- **Server-Side Profile**:
  - `displayName`: 1-40 characters, sanitized Unicode NFC, control and bidi-override characters stripped.
  - `about`: max 140 characters.
  - `avatar`: descriptor `{ kind: 'initial' | 'preset', value: string }` validated against allowed palette/presets. Zero raw avatar images are stored on the server.
- **Lookup Response Rules**:
  - If target is discoverable (`discoverable !== false`), target's `profile_visibility === 'everyone'`, and neither party has blocked the other:
    Returns `{ "exists": true, "profile": { "displayName": "...", "about": "...", "avatar": { ... } } }`.
  - If target exists but profile is hidden (by visibility or blocks):
    Returns `{ "exists": true }`.
  - If target is unregistered, retired, or undiscoverable:
    Returns `{ "exists": false }`.
  - Identical JSON shape prevents timing and enumeration leaks.
