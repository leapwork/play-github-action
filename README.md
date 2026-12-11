# Trigger Leapwork Play Runlist

This GitHub Action triggers a Leapwork Play runlist. It sends a single HTTPS `POST` to a trigger URL you provide, with the trigger secret in the `x-trigger-secret` header and with no request body.

A successful call is an HTTP 2xx response whose JSON `status` is `success`. The Action then publishes the run ID, run log ID, runlist name, and the full JSON body as step outputs.

This Action only confirms that the run was triggered. It does not poll Leapwork and it does not wait for the run to finish or for a pass/fail result.

## Inputs

| Input | Required | Description |
| --- | --- | --- |
| `trigger-url` | Yes | HTTPS URL that triggers the runlist. Supply it from a repository or organization variable. |
| `trigger-secret` | Yes | Secret sent in the `x-trigger-secret` header. Supply it from a GitHub Actions secret. The Action masks this value in logs. |

## Outputs

| Output | Description |
| --- | --- |
| `run-id` | `runId` from the trigger response. |
| `run-log-id` | `triggerRunLogId` from the trigger response. |
| `runlist-name` | `ownerAssetName` from the trigger response. |
| `response` | Full JSON response body. |

The Action fails on a network error, a request timeout (30 seconds), a non-2xx response, a body that is not JSON, or a JSON body whose `status` is not `success`.

## Example workflow

After this Action is published with the `v1` tag, copy [examples/play.yml](examples/play.yml) into the consuming repository as `.github/workflows/play.yml`. That sample pins `leapwork/play-github-action@v1`.

```yaml
name: Run Leapwork tests

on:
  workflow_dispatch:

jobs:
  trigger-play:
    runs-on: ubuntu-latest
    steps:
      - name: Trigger runlist
        uses: leapwork/play-github-action@v1
        id: play
        with:
          trigger-url: ${{ vars.PLAY_TRIGGER_URL }}
          trigger-secret: ${{ secrets.PLAY_TRIGGER_SECRET }}

      - name: Show run details
        run: |
          echo "Run ID: ${{ steps.play.outputs.run-id }}"
          echo "Runlist: ${{ steps.play.outputs.runlist-name }}"
```

## Repository variable and secret

In the consuming repository, open **Settings → Secrets and variables → Actions**.

1. Open **Variables** and create `PLAY_TRIGGER_URL`. Set it to the HTTPS trigger URL for a disposable or non-production runlist.
2. Open **Secrets** and create `PLAY_TRIGGER_SECRET`. Set it to the trigger secret. Prefer a secret you can rotate. GitHub stores this encrypted and this Action masks it in logs.

Do not put the trigger secret in the workflow file, in a variable, or in the Action repository.

## Local development

Requires Node.js 20 or newer.

```bash
npm install
npm test
npm run build
```

`npm test` typechecks the TypeScript sources and runs the unit tests with a mocked `fetch`. Tests do not call Leapwork.

`npm run build` bundles `src/index.ts` and `@actions/core` into `dist/index.js` with `@vercel/ncc`. Commit `dist/index.js`. GitHub runs the Action from that file and does not compile TypeScript on the runner.

## Release tagging

After the Action has been tested from a private repository:

1. Make the Action repository public when you are ready for other repositories or the Marketplace to use it.
2. Tag a release commit, for example `v1.0.0`, and publish a GitHub Release for that tag.
3. Also maintain a movable major tag `v1` that points at the newest `v1.x.x` release. Consumers can then pin `leapwork/play-github-action@v1`.

Move `v1` forward when you publish a later `v1` release. Do not force-push other tags. Create a new major tag, such as `v2`, only for a breaking change, and point it at the matching `v2.x.x` release.

```bash
git tag v1.0.0
git push origin v1.0.0
git tag -f v1
git push -f origin v1
```

Use force-push only for the movable major tag, and only when you intend to move it.

## Marketplace

Publish from a public repository that already has this `action.yml`, a license, a readme, and a GitHub Release.

1. On the release you want to list, use GitHub's Marketplace publication flow.
2. Choose the **Action** category and submit the listing name, description, and the rest of the required details.
3. The listing stays tied to this public repository and must pass GitHub's current Marketplace rules and review.

This repository does not publish itself. Creating the GitHub repository, release, and Marketplace listing are manual steps.

## Limitations

- The trigger URL and secret are always supplied by the caller. Nothing in this repository hardcodes them.
- The Action does not start a browser session, download results, or wait until the Leapwork run completes.
- `run-id` confirms that Leapwork accepted the trigger. It is not a pass/fail test result.
