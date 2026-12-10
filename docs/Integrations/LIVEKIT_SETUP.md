# LiveKit (video calls) on Coolify

Redial video meetings run on LiveKit, an open-source video server. It runs as its own resource in the Redial project in Coolify. There is no license fee; the only cost is the server it runs on.

It has three parts:
- **LiveKit server:** carries the audio and video.
- **Redis:** lets the parts talk to each other.
- **Egress:** records meetings. It's used from video step 4 and sits idle until then.

## 1. DNS
Add an `A` record pointing `video.redial.si` to the Coolify server's IP.

## 2. Add the resource in Coolify
1. Open **Projects → Redial → production** (the environment Redial runs in), then click **+ New** (Add resource).
2. Under **Applications**, choose **Docker Compose** (the one marked "Docker source", without a Git repository) and click **Configure**.
3. Pick the same server Redial runs on.
4. Paste **only** the contents of [livekit-compose.yml](livekit-compose.yml) (the same file as below, without these instructions).

You don't type any keys. Coolify makes them itself: `SERVICE_USER_LIVEKIT` becomes the API key and `SERVICE_PASSWORD_64_LIVEKIT` becomes the API secret.

```yaml
services:
  livekit:
    image: livekit/livekit-server:latest
    restart: unless-stopped
    ports:
      - "7881:7881"
      - "7882:7882/udp"
      - "3478:3478/udp"
    environment:
      LIVEKIT_CONFIG: |
        port: 7880
        rtc:
          tcp_port: 7881
          udp_port: 7882
          use_external_ip: true
        redis:
          address: redis:6379
        keys:
          ${SERVICE_USER_LIVEKIT}: ${SERVICE_PASSWORD_64_LIVEKIT}
        turn:
          enabled: true
          udp_port: 3478
          domain: video.redial.si
        webhook:
          api_key: ${SERVICE_USER_LIVEKIT}
          urls:
            - https://redial.si/api/webhooks/livekit
    depends_on:
      - redis
  redis:
    image: redis:7-alpine
    restart: unless-stopped
  egress:
    image: livekit/egress:latest
    restart: unless-stopped
    cap_add:
      - SYS_ADMIN
    environment:
      EGRESS_CONFIG_BODY: |
        api_key: ${SERVICE_USER_LIVEKIT}
        api_secret: ${SERVICE_PASSWORD_64_LIVEKIT}
        ws_url: ws://livekit:7880
        redis:
          address: redis:6379
    depends_on:
      - livekit
      - redis
```

5. Click **Save**. Coolify lists three services: `livekit`, `redis` and `egress`.
6. Open the **livekit** service's settings. In **Domains**, enter `https://video.redial.si:7880`, then save.
   - The `:7880` part tells Coolify's proxy which port inside the container to send traffic to. People still connect on normal HTTPS.
   - Leave the domain blank for `redis` and `egress`.
7. Click **Deploy**.
8. When it's running, open `https://video.redial.si`. It should say **OK**.

The webhook address doesn't exist in Redial until video step 4. Until then LiveKit logs that it can't reach it, which is harmless.

## 3. Open the video ports
Coolify doesn't control the firewall. Video needs these ports open on the server:

| Port | Protocol | What it's for |
|---|---|---|
| 7881 | TCP | Video over TCP, when UDP is blocked |
| 7882 | UDP | Video |
| 3478 | UDP | TURN, for people behind strict office firewalls |

Ports 80 and 443 are already open for Coolify.

**In the VPS provider's panel** (Hostinger, Hetzner or similar), find **Firewall** for this server and add three inbound rules:
1. TCP 7881, source Anywhere
2. UDP 7882, source Anywhere
3. UDP 3478, source Anywhere

Hostinger: **VPS → Security → Firewall → ⋮ → Edit**, add the three rules (Action Accept, Source Anywhere), then click **Apply changes** on the Firewall Rules card. Until it's clicked, the card says "Changes not applied" and nothing changes on the server.

If the server has no provider firewall, skip this part.

**On the server itself:**
1. In Coolify, open **Servers → your server → Terminal**.
2. Run `sudo ufw status`. If it says `inactive`, you're done.
3. If it says `active`, run:
   ```
   sudo ufw allow 7881/tcp
   sudo ufw allow 7882/udp
   sudo ufw allow 3478/udp
   ```

## 4. Tell Redial
1. In Coolify, open the LiveKit resource's **Environment Variables**. Copy:
   - `SERVICE_USER_LIVEKIT` (the API key)
   - `SERVICE_PASSWORD_64_LIVEKIT` (the API secret)
2. In Redial, go to **Admin → Settings → Integrations → LiveKit (video calls)** and fill in:
   - **Server URL:** `wss://video.redial.si`
   - **API key:** the `SERVICE_USER_LIVEKIT` value
   - **API secret:** the `SERVICE_PASSWORD_64_LIVEKIT` value
3. Save.

The yellow "video server isn't connected yet" note on **Video** disappears. Don't paste the key or secret anywhere else, including chat.
