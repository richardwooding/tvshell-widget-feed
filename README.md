# tvshell feed widget

The latest headlines from your news feeds, for the
[tvshell](https://github.com/richardwooding/tvshell) TV home screen. Items
from several feeds are merged, newest first, each with its source and age
("2 h"). Reads RSS 2.0, RSS 1.0 (RDF), Atom and JSON Feed 1.0/1.1; the format
is detected from the content.

The tile shows as many headlines as fit its height. Select the tile and press
**OK** to browse: **Up** and **Down** move through the headlines, **OK** opens
the selected one (title, source, time and a plain-text summary), and **OK**
again closes it. **Back** returns to the home screen. Links can't be opened
from the TV.

If one feed is down, the others still show, with a quiet note at the bottom.

## Install

On the TV's admin page (`http://tvshell.local/admin/`), go to **Widgets** and
install:

```
richardwooding/tvshell-widget-feed
```

Add `@v0.1.0` to pin a version. Then add it to the layout. Sizes: 8×6
(default), 6×4, 12×8 and 8×4.

## Settings

| Setting | Default | |
| --- | --- | --- |
| Feed addresses | BBC News World | One `https://` address per line. `webcal://` and `feed://` work too; lines starting with `#` are ignored. |
| Headlines | 8 | How many headlines to keep. The tile shows as many as fit, and you scroll to the rest. |
| Refresh every (minutes) | 30 | At least 10. |
| Show summaries | off | A one-line summary under each headline, when the tile is tall enough. |

## Privacy

The TV fetches the feeds you list through its own proxy; nothing else is
contacted. The widget may only reach the hosts in your feed addresses. Feed
text is shown as plain text: HTML, scripts and images in feeds are never
rendered. Nothing is stored; the widget keeps the feeds in memory and
refetches them (with `If-None-Match`/`If-Modified-Since` when the server
supports it).

## Develop

`npm install`, then:

- `npm test` runs the parser and widget tests (Vitest with jsdom, fixtures in
  `test/fixtures`);
- `npm run pack` builds `widget.zip` and its checksum;
- `npm run build`, serve the repo root (for example `python3 -m http.server`)
  and open `/preview/` to see the widget at every size with the fixtures.

Releases are published by pushing a tag that matches `version` in
`tvshell-widget.json` (for example `v0.1.0`).

This repo started from
[tvshell-widget-template](https://github.com/richardwooding/tvshell-widget-template);
see [docs/widgets.md](https://github.com/richardwooding/tvshell/blob/main/docs/widgets.md)
for the manifest reference and the sandbox rules.

MIT licence.
