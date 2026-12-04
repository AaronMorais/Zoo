# The counter

Jungle Box counts how it is used: who opens it, on what, and how their games go.
The game and the front page send short notes (`web/src/game/stats.ts`) to a small
Cloudflare Worker (`worker.js`), which writes them to a D1 database (`schema.sql`).

What it keeps and what it does not is spelled out for players in
`web/site/privacy.html`. In short: what happened, the kind of device, roughly
where the request came from, and no address, account, cookie or identifier.

## Where it runs

On the Cloudflare account that serves aaronmorais.com:

- Worker `junglebox-stats`, on the route `junglebox.aaronmorais.com/api/*`
- D1 database `junglebox`, bound to the worker as `DB`

Both were put there by hand through the Cloudflare API, and `wrangler.toml`
describes the same setup. To change the worker, edit `worker.js` and run:

    cd web/stats && npx wrangler deploy

Nothing in the repository's builds touches it, and the game works the same if it
is switched off: a note that cannot be sent is dropped.

## Looking at it

Any SQL will do, in the Cloudflare dashboard (D1, `junglebox`, Console) or with
`npx wrangler d1 execute junglebox --remote --command "..."`.

Who came today, and on what:

    SELECT platform, country, city, network, count(DISTINCT visitor) AS visitors, count(*) AS notes
    FROM events WHERE day = date('now') GROUP BY 1, 2, 3, 4 ORDER BY visitors DESC;

Games played a day, and how they went:

    SELECT day, platform, count(*) AS games,
           round(avg(json_extract(props, '$.score'))) AS average_score,
           max(json_extract(props, '$.score')) AS best_score,
           round(avg(json_extract(props, '$.secs'))) AS average_seconds
    FROM events WHERE event = 'run_end' GROUP BY 1, 2 ORDER BY 1 DESC;

Where visitors to the front page came from, and how many pressed play:

    SELECT coalesce(ref, '(direct)') AS came_from,
           count(DISTINCT CASE WHEN event = 'view' THEN session END) AS visits,
           count(DISTINCT CASE WHEN event = 'cta' THEN session END) AS pressed_a_button
    FROM events WHERE platform = 'site' GROUP BY 1 ORDER BY visits DESC;

Devices where the game runs badly, or the pointer skips frames (see `core/glide.ts`):

    SELECT substr(ua, 1, 80) AS device, count(*) AS games,
           round(avg(json_extract(props, '$.fps'))) AS fps,
           round(avg(json_extract(props, '$.slowPct')), 1) AS slow_frames_pct,
           round(avg(json_extract(props, '$.skipPct'))) AS pointer_skips_pct
    FROM events WHERE event = 'run_end' GROUP BY 1 ORDER BY games DESC;

Things that are not people: `json_extract(props, '$.robot') = 1` on `open` and
`view` notes marks a browser that says it is automated, and `network` names the
company a request came through, which for crawlers is usually a data centre.

The build's own test runs do not send anything: a start with any of `quiet`,
`demo`, `attract`, `lab`, `screen`, `probe` or `still` in its address, or from
localhost, stays silent.
