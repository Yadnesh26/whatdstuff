# Social upload pipeline — Instagram + Facebook

Goal: one command takes a finished render in `renders/<id>/` and publishes it
as an Instagram Reel and a Facebook Page Reel, with the caption written during
scripting. Nobody writes copy or drags files by hand at posting time.

```
node scripts/publish.mjs <explainer-id> --to ig,fb [--format short] [--confirm]
```

## Why Supabase is in the loop

Meta's publishing APIs don't take a file from us. We give them a **URL** and
their servers download the video from it. So the MP4 has to be reachable on
the public internet for a few minutes. Supabase Storage is that temporary
host:

```
renders/<id>/short-final.mp4
   │  1. preflight (codec / size / aspect check, re-encode if needed)
   ▼
Supabase Storage  ──► signed URL (2 h expiry)
   │  2. hand URL to Meta
   ▼
Instagram Graph API  ─┐
Facebook Page API    ─┤ 3. Meta downloads + processes, we poll status
                      ▼
   4. publish → permalink → write ledger → delete object from bucket
```

(Meta also supports direct binary "resumable" upload to `rupload.facebook.com`,
which skips hosting entirely. Keep it as the fallback if Supabase ever gets in
the way. We go with the URL flow first because it's simpler to debug: you can
open the URL in a browser and see exactly what Meta sees.)

## Phase 0 — accounts and credentials (one-time, manual)

**Meta**
1. Set the Instagram account to **Business or Creator** and link it to the
   Facebook **Page**.
2. Create an app at developers.facebook.com (type: Business) and add the
   *Instagram Graph API* and *Facebook Login for Business* products.
3. Permissions: `instagram_basic`, `instagram_content_publish`,
   `pages_show_list`, `pages_read_engagement`, `pages_manage_posts`,
   `business_management`. Our own accounts hold roles on the app, so
   **development mode is enough and App Review isn't needed**.
4. Get tokens in Graph API Explorer: short-lived user token → exchange for
   a **long-lived user token** (60 days) → `GET /me/accounts` → **Page access
   token**. A page token derived from a long-lived user token doesn't expire.
5. Look up IDs: `GET /{page-id}?fields=instagram_business_account` gives the
   IG user id.

**Supabase**
1. Create a **private** bucket called `social-uploads`.
2. **File size limit:** the free plan caps a single object at **50 MB**, and
   our shorts reach 117 MB (long-forms 226 MB). Either upgrade to Pro and
   raise the bucket limit to 300 MB, or rely on the Phase 1 re-encode to keep
   uploads under 50 MB. Decide this before building.
3. Use the service-role key server-side only.

**`.env`** (already gitignored, rule 10). Add matching blank keys to
`.env.example`:
```
META_PAGE_ID=
META_IG_USER_ID=
META_PAGE_ACCESS_TOKEN=
META_GRAPH_VERSION=v23.0
SUPABASE_URL=https://<ref>.supabase.co
SUPABASE_SERVICE_ROLE_KEY=
SUPABASE_BUCKET=social-uploads
```

## Phase 1 — building blocks (`scripts/lib/`)

No new npm dependencies: Node's built-in `fetch` covers both APIs, and ffmpeg
comes from the existing `ffmpeg-static`.

| File | Job |
| --- | --- |
| `scripts/lib/env.mjs` | load `.env`, fail fast naming the missing key, never echo values |
| `scripts/lib/media-preflight.mjs` | parse `ffmpeg -i` output (we have no ffprobe). Check H.264 + AAC, 9:16 for Reels, 3 s–15 min, 23–60 fps, size. If the file is over the size budget or the codec is wrong, re-encode with `-c:v libx264 -crf 23 -maxrate 8M -c:a aac -ar 48000 -movflags +faststart` into `renders/<id>/short-upload.mp4`. `+faststart` matters because Meta's fetcher reads the header first. |
| `scripts/lib/supabase-storage.mjs` | `upload(localPath, key)` (TUS resumable above 6 MB, plain POST below), `signedUrl(key, 7200)`, `remove(key)`. Key: `<id>/<format>-<hash8>.mp4`. Verify with a `HEAD` request that the URL returns `200` and `content-type: video/mp4` before handing it to Meta. |
| `scripts/lib/meta-graph.mjs` | thin `graph(method, path, params)` wrapper with retries on 5xx and error code 2/4/17/32 (transient or rate limit), plus the two publish flows below |

**Instagram Reel flow**
1. `POST /{ig-user-id}/media` with `media_type=REELS`, `video_url`, `caption`,
   `share_to_feed=true`, and `cover_url` (thumbnail from `make-thumbnails.mjs`,
   also uploaded to Supabase) or `thumb_offset`. Returns a container id.
2. Poll `GET /{container-id}?fields=status_code,status` every 10 s until it
   reaches `FINISHED`. Stop on `ERROR` or `EXPIRED`, or after a 10 min timeout.
3. `POST /{ig-user-id}/media_publish` with `creation_id`. Returns the media id.
4. `GET /{media-id}?fields=permalink`.
5. Before step 1, check `GET /{ig-user-id}/content_publishing_limit`. The
   account can publish a limited number of posts through the API per rolling
   24 h, so don't spend a slot that fails halfway.

**Facebook Page Reel flow**
1. `POST /{page-id}/video_reels` with `upload_phase=start`. Returns `video_id`.
2. `POST https://rupload.facebook.com/video-upload/{ver}/{video_id}` with the
   header `file_url: <signed url>`. This is the hosted-file variant, so the
   same Supabase URL is reused.
3. `POST /{page-id}/video_reels` with `upload_phase=finish`,
   `video_state=PUBLISHED`, and `description`.
4. Poll `GET /{video_id}?fields=status` until publishing completes, then read
   the permalink.

## Phase 2 — `scripts/publish.mjs` (the orchestrator)

1. Resolve the file: `renders/<id>/<format>-final.mp4` by default. Use
   `--file` to override. It **never** picks `-followed.mp4` on its own (per
   the follow-overlay policy, that's always an explicit choice).
2. Build the caption from `video.js` → `platforms`. Add two optional keys
   next to the existing `shorts` / `youtube`:
   ```js
   platforms: {
     instagram: { caption: '…', hashtags: '#… #…' },   // ≤2200 chars, ≤30 tags
     facebook:  { description: '…' },
   }
   ```
   If those keys are missing, fall back to `shorts.title + shorts.hashtags`,
   and add the UTM-tagged site link from `audience-capture-plan.md` (P3).
   Same convention as `make-postkit.mjs`: if copy is missing, stop with a
   TODO. Never post a blank caption.
3. Preflight → upload → publish to each target **independently**, so an IG
   failure doesn't block FB and the reverse.
4. **Ledger** at `renders/<id>/publish.json`:
   `{ ig: { mediaId, permalink, publishedAt, fileHash }, fb: {...} }`.
   A re-run skips any target whose ledger entry already matches the file
   hash, so we can't double-post by accident. `--force` overrides.
5. Delete the Supabase object once every target reports finished. On
   failure, keep it so a retry doesn't re-upload.
6. Print the permalinks and append them to `POST.md`.

**Safety brakes** (in the same spirit as CLAUDE.md rule 1):
- **Dry-run by default.** Without `--confirm`, the script runs preflight and
  uploads to Supabase, then prints the exact caption, URL and API calls it
  would make, and stops. Publishing is public and can't be cleanly undone.
- `explainer-to-video` / `explainer-pipeline` **never** call `publish.mjs`.
  Posting stays a separate, explicit request.
- Never log tokens. Redact `access_token` from any error output that echoes
  the request.

## Phase 3 — batch and scheduling (after Phase 2 has posted cleanly a few times)

- `scripts/publish-queue.mjs` reads `publish-queue.json`
  (`[{ id, to, at }]`) and publishes whatever is due. Run it from Windows
  Task Scheduler or a `/schedule` routine. The IG API can't schedule posts
  itself, so a queue is how we schedule.
- Space posts out and respect `content_publishing_limit`.
- Optional: pull basic insights (`/{media-id}/insights`: plays, reach, saves)
  into the ledger, so the audience-capture plan has real numbers.

## Token upkeep

- The Page token doesn't expire, but changing the password, removing the app,
  or losing a role invalidates it. `publish.mjs --check` calls
  `GET /debug_token` and `content_publishing_limit` so a dead token shows up
  before posting day.
- Rotate the Supabase service key if it ever leaks. It only needs Storage
  access.

## Build order and first test

1. Phase 0 setup → `publish.mjs --check` passes.
2. `media-preflight` + `supabase-storage` → upload one short, open the signed
   URL in a browser, and confirm it plays.
3. IG flow **dry run** → **real post** of one short (e.g. `air-fryer`) →
   verify on the phone (cover, caption, audio, no letterboxing).
4. FB Reel flow, same short.
5. Ledger and idempotency: re-run and confirm it skips.
6. Phase 3 only once steps 1–5 have worked on 3–5 real posts.

## Open decisions

- Supabase plan: Pro (raise the limit to 300 MB) or free tier (always
  re-encode to under 50 MB)?
- Long-form 16:9: post to the FB Page as a normal video
  (`/{page-id}/videos`) and skip IG, since IG Reels expect 9:16. Or skip
  long-form here entirely and keep it for YouTube.
- Cover image: authored thumbnail from `make-thumbnails.mjs`, or a frame
  chosen by `thumb_offset`?
