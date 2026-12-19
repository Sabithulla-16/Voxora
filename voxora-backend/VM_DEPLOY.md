# Running Voxora Backend on Any Linux VM

This guide lets you run `voxora-backend` on any Ubuntu/Debian VM (Oracle Cloud, AWS EC2, DigitalOcean, Hetzner, GCP, etc.) using **Docker Compose** (recommended) or **Node.js + PM2 / systemd**.

---

## Option 1: Docker Compose (Recommended)

### 1. Install Docker on the VM
```bash
curl -fsSL https://get.docker.com | sh
sudo usermod -aG docker $USER
# Log out and back in so the group change takes effect
```

### 2. Clone the repo & configure environment
```bash
git clone https://github.com/Sabithulla-16/Voxora.git
cd Voxora
cp voxora-backend/.env.example voxora-backend/.env
nano voxora-backend/.env
```
Fill in `DATABASE_URL`, `JWT_SECRET` (`openssl rand -hex 32`), `MEDIA_ADMIN_SECRET` (`openssl rand -hex 32`), `SUPABASE_URL`, `SUPABASE_SERVICE_ROLE_KEY`, and optionally `FIREBASE_SERVICE_ACCOUNT` / `CF_TURN_*`.

If you use a Firebase service account JSON file instead of a base64 env var:
- Copy `firebase-service-account.json` to `voxora-backend/firebase-service-account.json`
- Uncomment the `volumes:` section in `docker-compose.yml`

### 3. Build & start
```bash
docker compose up -d --build
```

> Want self-hosted Postgres on the same VM instead of Supabase?
> Set `DATABASE_URL=postgresql://voxora:YOUR_PASS@postgres:5432/voxora` in `voxora-backend/.env` and start with:
> ```bash
> POSTGRES_PASSWORD=YOUR_PASS docker compose --profile with-db up -d --build
> ```

### 4. Run database migrations (one-time / on schema updates)
```bash
docker compose exec voxora-backend node dist/db/migrate.js
```

### 5. Verify
```bash
curl http://127.0.0.1:3000/health
curl http://127.0.0.1:3000/health/deep
docker compose logs -f voxora-backend
```

---

## Option 2: Direct Node.js 20 + PM2 (No Docker)

### 1. Install Node.js 20 and PM2
```bash
curl -fsSL https://deb.nodesource.com/setup_20.x | sudo -E bash -
sudo apt-get install -y nodejs
sudo npm install -g pm2
```

### 2. Clone, build & configure
```bash
git clone https://github.com/Sabithulla-16/Voxora.git
cd Voxora

npm --prefix packages/protocol ci --include=dev && npm --prefix packages/protocol run build
npm --prefix packages/shared ci --include=dev && npm --prefix packages/shared run build
npm --prefix voxora-backend ci --include=dev && npm --prefix voxora-backend run build

cp voxora-backend/.env.example voxora-backend/.env
nano voxora-backend/.env
```

### 3. Run migrations & start with PM2
```bash
cd voxora-backend
npm run migrate:prod
pm2 start ecosystem.config.cjs
pm2 save
pm2 startup   # run the command it prints to survive VM reboots
```

*(Alternatively, copy `voxora-backend/deploy/voxora-backend.service.example` to `/etc/systemd/system/voxora-backend.service` and run `sudo systemctl enable --now voxora-backend`.)*

---

## HTTPS + WebSocket Reverse Proxy (Caddy)

Caddy automatically obtains and renews Let's Encrypt TLS certificates and proxies WebSockets (`/v1/ws`):

```bash
sudo apt-get install -y caddy
sudo cp voxora-backend/deploy/Caddyfile.example /etc/caddy/Caddyfile
sudo nano /etc/caddy/Caddyfile   # replace api.example.com with your domain
sudo systemctl reload caddy
```

Make sure ports `80` and `443` are open in your VM firewall / cloud security group.
Then point the mobile app's API URL (`EXPO_PUBLIC_API_URL`) to `https://api.example.com`.

---

## Updating on the VM

```bash
git pull origin main

# Docker:
docker compose up -d --build
docker compose exec voxora-backend node dist/db/migrate.js

# Or PM2:
npm --prefix packages/protocol run build && npm --prefix packages/shared run build && npm --prefix voxora-backend run build
pm2 restart voxora-backend
```
