# Voxora Real-Time Messaging & Call Protocol

Refer to [docs/protocol.md](../../docs/protocol.md) for the full protocol specification.

## Call Signaling & Cloudflare Realtime TURN

### Overview
- Media is strictly peer-to-peer WebRTC.
- Active calls are ephemeral and tracked purely in memory (`CallService`).
- Signaling is multiplexed over the existing `/v1/ws` connection.
- Short-lived TURN credentials are generated via Cloudflare Realtime TURN at `GET /v1/calls/ice-servers`.
- SDP, ICE candidates, TURN credentials, and tokens are NEVER logged.

For full schema details and examples, see Section 8 of [docs/protocol.md](../../docs/protocol.md).
