# Running ThreadLink on a server

Needs Docker with Compose, nginx, and a domain with HTTPS. Sign-in, installing and notifications only work over HTTPS.

GitHub builds the images, the server only downloads them. Everything a server needs is in `deploy/`:

| File | What |
|---|---|
| `compose.yml` | The database, the API and the web app. Only nginx can reach them, on the server's own address |
| `deploy.sh` | Backs up, starts one version and checks that it answers. Also goes back a version |
| `backup.sh`, `restore-check.sh` | Save the database, and prove that the copy works |
| `create-user.sh` | Gives the API a database user that is not a superuser. Runs by itself, once |
| `nginx.conf.example` | The way in |

## First time

1. **Images.** On GitHub: Actions, Images, Run workflow. The summary shows the command for step 4. The first time, make both packages public (package settings, Change visibility), or the server has to sign in to download them.
2. **Code.** `git clone` this repo to `/opt/threadlink/app`.
3. **Settings.** Make `/opt/threadlink/stack.env`, readable by root only. [settings.md](settings.md) explains them.

   | Name | Value |
   |---|---|
   | `DB_PASSWORD`, `DB_ADMIN_PASSWORD` | two different ones, each from `openssl rand -hex 24`. Postgres keeps the first ones: changing the file later is not enough |
   | `JWT_SIGNING_KEY` | from `openssl rand -hex 32` |
   | `GOOGLE_CLIENT_ID` | from Google Cloud: a web client with the public address as its only JavaScript origin |
   | `ALLOWED_EMAILS` | who may sign in, separated by commas. Has to be in the file; empty lets everyone in |
   | `APP_URL` | the public address, `https://…` |
   | `VAPID_PRIVATE_KEY` | from `docker run --rm ghcr.io/tanialapalelo/threadlink-api:<commit> -push-key` |
   | `ALERT_WEBHOOK_URL`, `SITE_URL`, `SHORTCUT_URL` | optional |
   | `WEB_PORT`, `API_PORT` | optional, 3070 and 3071 when left out |

4. **Start.** `deploy/deploy.sh <commit>`
5. **Firewall.** Link previews can fetch any public address, so keep the API away from the server's own. With ufw: `ufw insert 1 deny from 172.30.71.0/24`. Set `API_SUBNET` if that network is taken.
6. **nginx.** Adapt `nginx.conf.example`, run `nginx -t`, reload.
7. **Backup**, before anybody stores anything. See below.

## Backups

`deploy.sh` saves a copy before each update, in `/var/backups/threadlink`. That is on the same server, so it does not replace a nightly backup elsewhere. Add this to the one the server has, or run `backup.sh` every night and copy the file away:

```bash
docker exec threadlink-live-db-1 pg_dump -U postgres -d threadlink -Fc > threadlink.dump
```

Save `stack.env` too: with a new `VAPID_PRIVATE_KEY` everybody has to turn notifications on again.

Check a copy after the first night, and now and then later. It is restored into a database of its own, which is removed again:

```bash
deploy/restore-check.sh /var/backups/threadlink/<file>
```

To really go back to a backup, save the current state first, in case the backup is older than you thought:

```bash
deploy/backup.sh
docker stop threadlink-live-api-1
docker exec threadlink-live-db-1 dropdb -U postgres threadlink
docker exec threadlink-live-db-1 createdb -U postgres -O threadlink threadlink
docker exec -i threadlink-live-db-1 pg_restore -U postgres -d threadlink --exit-on-error < <file>
docker start threadlink-live-api-1
```

## A new version

Run the Images workflow, then on the server `git pull --ff-only` and `deploy/deploy.sh <commit>`.

## Back to the version before

`deploy.sh` prints the command. The database stays as it is: the older version leaves tables it does not know alone. That is why migrations only add things, and a column is removed one release after nothing uses it.
