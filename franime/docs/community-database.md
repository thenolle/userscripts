---
title: Community database
description: How submissions are validated, approved and applied to the database.
section: Guides
order: 30
---

# Community database

The database lives in `franime/db/` and is fetched by the script from the `master` branch. It is cached for six hours by default, and Settings has a **Force refresh** button.

## Files

- `index.json`: the list of animes.
- `animes/<anime_id>.json`: episode types, segments and ranked players for one anime.
- `ledger/<anime_id>.json`: who submitted and voted on what. The script never fetches it.

## Submission types

| Type           | Needs approval | What it changes                                                     |
| -------------- | -------------- | ------------------------------------------------------------------- |
| `segment`      | Yes            | Adds a segment to an episode                                        |
| `filler`       | Yes            | Moves an episode between filler, mixed, anime canon and manga canon |
| `timestamps`   | Yes            | Legacy. Converted to segments                                       |
| `segment_vote` | No             | Adds your vote to a segment, one per account                        |
| `best_player`  | No             | Adds your vote for a host and re-ranks the hosts                    |

## Pipeline

1. A submission becomes an issue, either through the panel with a token or through the issue form.
2. **Validate anime data** checks the payload, labels the issue `data-valid` or `data-invalid`, and comments with the result. Editing a validated issue adds `data-edited`, which blocks automatic apply.
3. **Apply approved submissions** runs every 30 minutes. Content submissions, and any submission that creates an anime or extends its episode count, need five net 👍 from other people, counting only accounts at least seven days old. It applies changes in memory, validates them, re-derives series-wide segment defaults, opens a pull request and tries to merge it. The issues are then commented on, labeled `data-applied` and closed.

## New anime and longer series

Every submission carries the anime id, title, slug and episode count it was made from. If the anime is not in the database yet, the first approved submission creates `animes/<anime_id>.json`, its ledger and an `index.json` entry. A submission for an unknown anime always needs approval, even a vote, and it must include a `source_url` containing the same `anime_id`.

If a submission declares more episodes than the database knows (an airing series), an approved submission raises the episode count by up to 50. The script reads the episode count from the episode picker on the page.

## Spam protection

- A GitHub account must be at least three days old to submit, and can have at most ten open submissions. Maintainers are exempt.
- Submissions that duplicate an open one, or something already in the database, are rejected with a link to the original.
- The userscript also waits 20 seconds between submissions, allows 20 per day, and refuses to resend a submission you already sent.
- Segment lengths are limited per category.
- All thresholds live in `franime/scripts/policy.ts`.

## Maintainer controls

- `data-approved`: apply regardless of reactions, even after an edit.
- `data-rejected`: never apply.
- `franime/scripts/policy.ts`: approvals needed, episodes needed to derive a default, and the agreement window in seconds.

Run **Apply approved submissions** by hand from the Actions tab to apply immediately.

## Limits

Reactions come from GitHub accounts, so extra accounts can sway votes. Content submissions need approvals, but vote submissions apply as soon as they validate.
