# Hetzner Ubuntu VPS Bootstrap

Use this checklist for every fresh Hetzner Cloud Ubuntu VPS before deploying a Medusa backend stack.

## 1. Create Server

Recommended first client server:

- Image: Ubuntu LTS
- Type: CPX22 or larger
- Location: near target customers, usually FSN1 or NBG1
- SSH key: select your local public SSH key during creation
- Public network: enabled
- Backups: optional Hetzner snapshots; still use Storage Box/restic for app backups

After creation, connect from your local machine:

```bash
ssh root@<server-ip>
```

If you recreated a server with the same IP and SSH warns that the host identification changed:

```bash
ssh-keygen -R <server-ip>
ssh root@<server-ip>
```

Accept the new fingerprint only when you know the server was recreated by you.

## 2. Base System Update

Run on the VPS as `root`:

```bash
apt update && apt upgrade -y
hostnamectl set-hostname <client>-medusa
apt install -y ca-certificates curl git ufw fail2ban
```

Example:

```bash
hostnamectl set-hostname jotis-medusa
```

## 3. Install Docker

Run on the VPS:

```bash
install -m 0755 -d /etc/apt/keyrings
curl -fsSL https://download.docker.com/linux/ubuntu/gpg -o /etc/apt/keyrings/docker.asc
chmod a+r /etc/apt/keyrings/docker.asc
. /etc/os-release
echo "deb [arch=$(dpkg --print-architecture) signed-by=/etc/apt/keyrings/docker.asc] https://download.docker.com/linux/ubuntu $VERSION_CODENAME stable" > /etc/apt/sources.list.d/docker.list
apt update
apt install -y docker-ce docker-ce-cli containerd.io docker-buildx-plugin docker-compose-plugin
```

Verify:

```bash
docker version
docker compose version
```

## 4. Firewall

Use Hetzner Cloud Firewall first:

- Allow TCP `80` from all.
- Allow TCP `443` from all.
- Allow TCP `22` only from trusted admin IPs.
- Do not expose `5432`, `6379`, `7700`, `9000`, or other app internals.

Then optionally enable UFW on the VPS:

```bash
ufw default deny incoming
ufw default allow outgoing
ufw allow from <your-ip>/32 to any port 22 proto tcp
ufw allow 80/tcp
ufw allow 443/tcp
ufw --force enable
ufw status verbose
```

If your admin IP changes often, update the SSH rule before closing your current SSH session.

## 5. Recommended Directory Layout

Configure GitHub SSH once per VPS so clones and pulls do not ask for GitHub usernames or passwords:

```bash
ssh-keygen -t ed25519 -C "hetzner-<client>-medusa"
cat ~/.ssh/id_ed25519.pub
```

Add the printed public key in GitHub:

```text
GitHub -> Settings -> SSH and GPG keys -> New SSH key
```

Then test:

```bash
ssh -T git@github.com
```

Expected result:

```text
Hi <username>! You've successfully authenticated, but GitHub does not provide shell access.
```

Use SSH repository URLs on the VPS:

```bash
git clone git@github.com:<owner>/<repo>.git backend
```

Do not use GitHub account passwords for HTTPS clones. GitHub does not support password authentication for Git operations.

```bash
mkdir -p /opt/<client>
cd /opt/<client>
git clone <backend-repo-url> backend
cd backend
```

For this project:

```bash
mkdir -p /opt/jotis
cd /opt/jotis
git clone git@github.com:Dcayyy/jotis-medusa-backend..git backend
cd backend
```

## 6. Next Step

After the VPS is bootstrapped, continue with:

- [Hetzner Production Deployment](hetzner-production-deployment.md)

That runbook covers `.env.prod`, Caddy/nip.io HTTPS, Medusa/Postgres/Redis/Meilisearch, backups, smoke tests, and Netlify environment variables.
