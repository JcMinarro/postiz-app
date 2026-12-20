# Connect Instagram professional accounts with Unified Login

Use **Add Channel → Instagram (Facebook Business)** when your Meta app offers **API setup with Unified login**. These apps use a Facebook Login for Business configuration instead of a list of OAuth scopes. Instagram Standalone is a different login. Leave `INSTAGRAM_CONFIG_ID` unset to keep the existing Facebook Page flow.

## Configure Meta

1. Use a Meta app owned by your business portfolio. Other/Business is fine if the Instagram use case shows the Unified login tab. Add the professional Instagram accounts to the portfolio. Each account can belong to only one portfolio.
2. In Facebook Login for Business, create a system user token configuration with Instagram accounts as assets. Choose **Never** to avoid scheduled expiry or reconnect when a finite token expires. Grant `instagram_basic` and `instagram_content_publish`, plus `instagram_manage_comments` for comments and `instagram_manage_insights` for analytics.
3. Register `<FRONTEND_URL>/integrations/social/instagram` exactly as a valid OAuth redirect URI in Facebook Login for Business. Use the public Postiz frontend URL without a trailing slash. Do not append a refresh query string.
4. In development or without advanced permission access, invite the accounts as Instagram Testers and accept each invitation.
5. Set the existing `FACEBOOK_APP_ID` and `FACEBOOK_APP_SECRET` on the Postiz service to the general Meta app credentials. These are shared with Facebook; check other channels before changing apps. Set `INSTAGRAM_CONFIG_ID` to the configuration ID, not the app ID.

If the dialogue does not open, check the backend logs for missing `FACEBOOK_APP_ID`, `FACEBOOK_APP_SECRET` or `FRONTEND_URL`. The dashboard can show a generic connection failure at this step. A **Never** token clears the previous expiry on reconnect; it can still be revoked by Meta.

If Meta returns an empty assigned-account list (possible within a single portfolio), set `INSTAGRAM_FALLBACK_ACCOUNT_IDS` to comma-separated numeric Instagram account IDs, not usernames or Page IDs. Only readable accounts are offered. The fallback does not override a failed list request or augment a nonempty list. Keep the list short: lookups run sequentially and a temporary lookup failure may appear as a missing account. Retry the login if Meta is unavailable. Accounts are checked again before saving.

Finish any open OAuth dialogs before switching login modes. A callback from a dialog opened under the previous configuration may require restarting login.

**Automation limitation:** Do not rely on Unified Login for comment or message automations. The existing subscription uses `/me/subscribed_apps` and Page permissions. Unified Login needs `/<ig-id>/subscribed_apps` on `graph.facebook.com`, the app's Instagram object callback and `instagram_manage_messages` for messaging. Signature verification already uses `FACEBOOK_APP_SECRET`; granting messaging permission alone does not enable this flow.

## Build and run on the Compose host

Use a clean checkout, not a directory with deployment secrets. Replace the placeholders with your fork URL and the full commit SHA containing the change. The image stays in the local Docker engine; no registry is needed.

```sh
git clone <fork-url> postiz-unified
cd postiz-unified
git checkout --detach <commit-sha>
export POSTIZ_REF=$(git rev-parse --short=12 HEAD)
docker build -f Dockerfile.dev -t postiz:unified-${POSTIZ_REF} .
```

In your existing Compose directory, supply `POSTIZ_REF` from the build and the two Instagram values through the shell or your local Compose environment. Leave the fallback empty unless needed. Add this `docker-compose.override.yml` (merge it if you already have overrides):

```yaml
services:
  postiz:
    image: postiz:unified-${POSTIZ_REF:?Set POSTIZ_REF to the local image revision}
    environment:
      INSTAGRAM_CONFIG_ID: ${INSTAGRAM_CONFIG_ID:?Set the Meta login configuration ID}
      INSTAGRAM_FALLBACK_ACCOUNT_IDS: ${INSTAGRAM_FALLBACK_ACCOUNT_IDS:-}
```

```sh
docker compose -f docker-compose.yml -f docker-compose.override.yml config --quiet
docker compose -f docker-compose.yml -f docker-compose.override.yml up -d --no-deps --pull never --force-recreate postiz
```

To roll back, remove only the override above and recreate `postiz` with the original Compose configuration (`docker compose up -d --no-deps --force-recreate postiz`). This restores the original image without deleting volumes. Channels connected through Unified Login are not supported on the original image.

## Verify the connection

Run `pnpm exec jest --config tests/instagram.jest.config.cjs --runInBand` for the mocked provider tests. They do not prove that a live app has access. On a test workspace:

1. [ ] Add Instagram (Facebook Business). Confirm Meta offers the configured assets without an invalid scopes error. Select a professional account and compare the name, photo and username with Instagram.
2. [ ] Reconnect the same account. Verify that no duplicate channel appears.
3. [ ] Publish an image, a carousel, a Reel and a Story. Verify each on Instagram, check the Reel audio picker, post a comment and check analytics after Meta processes the data.
4. [ ] With an empty assigned list, configure a readable and an inaccessible fallback ID. Recreate the service and verify only the readable account appears.
5. [ ] Remove the override's login variables and recreate the service with the patched image. Verify that a legacy app still requests scopes and offers linked Facebook Pages.
