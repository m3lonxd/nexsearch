# Contributing to NexSearch

Use Node.js 24 and Python 3.12 to match the versions used by CI. Run the commands below from the repository root.

## Repository layout

- `site/` contains the static site and its browser assets. The source templates are in `pages/`.
- `proxy/` contains the Cloudflare Worker that forwards search requests to the relay.
- `relay/` contains the Node.js search relay.
- `tests/` contains the offline JavaScript and Python tests.

## Local development

To rebuild the static site from its templates and preview it, run:

```sh
python3 tools/build.py
python3 tools/serve.py
```

To start the relay locally, set `RELAY_SECRET` to a dev-only value of at least 32 characters. The relay listens on port 8120 in this example:

```sh
RELAY_SECRET=local-development-placeholder-only PORT=8120 node relay/relay.mjs
```

Use the same dev-only value in the Worker's local configuration if you run the two together. Keep real secrets out of commits and logs. The [deployment section](README.md#deploying) describes the Worker and relay configuration.

## Checks

These are the same offline checks as the GitHub Actions workflow:

```sh
node --check proxy/worker.js
node --check relay/relay.mjs
node --check site/assets/app.js
node --test
python3 -m unittest discover -s tests -v
```

## Pull requests

Keep each pull request focused on one change. Describe what changed and list the checks you ran. Update or add tests when changing Worker or relay behavior.
