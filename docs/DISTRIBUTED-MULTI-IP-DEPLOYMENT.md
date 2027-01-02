# Distributed Multi-IP Load Testing Deployment Guide

## 1. Architecture
- **Master Controller (`backend/index.js`, port `4000`)**: Manages worker registration, HMAC execution tokens, CSV partitioning, synchronized start (`PREPARE` → `START`), true global P90/P95/P99 aggregation, and SLA reporting.
- **Worker Agents (`load-testing/distributed/worker-agent.js`, port `4100+`)**: Run on independent Linux VPS / Docker machines, auto-detect their **real public egress IP**, execute assigned `k6` segments, and stream live metrics back to the Master.

> **Important**: Running multiple worker processes on a single PC / single NAT network shares one public egress IP. To generate traffic from distinct public IPs, deploy `worker-agent.js` on separate VPS/cloud hosts.

## 2. Windows Master Controller (Development)
```powershell
npm install
npm run dev
```
This starts the Frontend (`http://localhost:5173`), Backend Master (`http://localhost:4000`), and 10 local worker processes (`4101–4110`).

## 3. Linux VPS Worker Setup
On each VPS (with its own public IP):
```bash
# Install Node.js 18+ and Grafana k6
curl -fsSL https://deb.nodesource.com/setup_20.x | sudo -E bash -
sudo apt-get install -y nodejs
sudo gpg -k && sudo gpg --no-default-keyring --keyring /usr/share/keyrings/k6-archive-keyring.gpg --keyserver hkp://keyserver.ubuntu.com:80 --recv-keys C5AD17C747E3415A3642D57D77C6C491D6AC1D69
echo "deb [signed-by=/usr/share/keyrings/k6-archive-keyring.gpg] https://dl.k6.io/deb stable main" | sudo tee /etc/apt/sources.list.d/k6.list
sudo apt-get update && sudo apt-get install -y k6

# Start Worker Agent (use the token generated when registering the worker in the UI)
node load-testing/distributed/worker-agent.js \
  --port 4100 \
  --orchestrator http://YOUR_MASTER_PUBLIC_IP:4000 \
  --id wrk-vps-1 \
  --name "VPS Worker 1" \
  --public-ip YOUR_VPS_PUBLIC_IP \
  --agent-url http://YOUR_VPS_PUBLIC_IP:4100 \
  --token YOUR_ISSUED_WORKER_TOKEN \
  --max-vus 500
```

## 4. Docker Worker Deployment
```bash
docker build -f load-testing/distributed/Dockerfile.worker -t k6-worker-agent .
docker run -d --name k6-worker-1 -p 4100:4100 \
  -e ORCHESTRATOR_URL=http://YOUR_MASTER_PUBLIC_IP:4000 \
  -e WORKER_ID=wrk-docker-1 \
  -e WORKER_NAME="Docker Worker 1" \
  -e WORKER_PUBLIC_IP=YOUR_HOST_PUBLIC_IP \
  -e WORKER_AGENT_URL=http://YOUR_HOST_PUBLIC_IP:4100 \
  -e WORKER_TOKEN=YOUR_ISSUED_WORKER_TOKEN \
  -e WORKER_MAX_VUS=500 \
  k6-worker-agent
```

## 5. Firewall Ports
- **Master Host**: Allow inbound TCP `4000` from Worker IPs only.
- **Each Worker Host**: Allow inbound TCP `4100` (or assigned worker port) from the Master IP only.

## 6. Troubleshooting
- **Workers show `OFFLINE`**: Confirm port `4000` is reachable from the worker and `--token` matches the registered worker's token.
- **Shared NAT warning in UI**: Multiple workers reported the same `verifiedEgressIp`; move workers to separate VPS/cloud instances for true multi-IP egress.
