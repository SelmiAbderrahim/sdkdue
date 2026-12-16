# nginx in front of SDKDue

An example for one domain on one host: TLS ends at the host's nginx, which passes requests to the web container, which
passes `/api` on to the server container. Those are two proxies, so `TRUST_PROXY_HOPS=2` in `.env`.

| File | Install as |
|---|---|
| `sdkdue-upstreams.conf` | `/etc/nginx/snippets/sdkdue-upstreams.conf` |
| `example.com.conf` | `/etc/nginx/sites-available/<your domain>` |

## Install

Point the domain and its `www` name at the host first. Then, with your domain in place of `example.com`:

```bash
sudo install -m 644 ops/nginx/sdkdue-upstreams.conf /etc/nginx/snippets/sdkdue-upstreams.conf
sudo certbot certonly --nginx -d example.com -d www.example.com
sed 's/example\.com/your-domain.org/g' ops/nginx/example.com.conf | sudo tee /etc/nginx/sites-available/your-domain.org > /dev/null
sudo ln -s /etc/nginx/sites-available/your-domain.org /etc/nginx/sites-enabled/
sudo nginx -t && sudo nginx -s reload
```

## Updates without downtime

`make deploy` builds the new images, starts a second copy on ports 3621 and 4621, points the upstream file at it, replaces
the first copy and points back. It needs passwordless `sudo` for `nginx`, `cat`, `tee` and `test`, and the upstream file
installed as above.

| Command | Effect |
|---|---|
| `make deploy` | Update. `WEB_DIST_STAGE=build make deploy` also runs the web checks during the build |
| `make deploy-resume` | Finish an update that stopped while nginx pointed at the second copy. The site stays up meanwhile |

`NGINX_UPSTREAM_SNIPPET`, `STANDBY_WEB_PORT` and `STANDBY_SERVER_PORT` change the defaults. There is no automatic
rollback, because the new version may have changed the database schema: make a backup first. The images that ran before are
tagged `sdkdue-server:pre-deploy` and `sdkdue-web:pre-deploy`.
