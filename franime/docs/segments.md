---
title: Segments
description: Skip recaps, intros, outros and previews, and see them on the seek bar.
section: Guides
order: 20
---

# Segments

A segment is a marked time range in an episode. FRAnime Companion draws segments on the player's seek bar and can skip them.

## Categories

- **Recap**, **Intro**, **Outro** and **Preview** (the next-episode preview).
- **Eyecatch**: the mid-episode break card.
- **Post-credits scene**: never skipped. Auto-next waits until it has played.

## Behavior per category

In **Settings**, each category can be set to:

- **Auto skip**: jumps over the segment and shows a notice with **Undo** and **👎 Wrong**.
- **Show skip button**: a button appears while the segment plays.
- **Seek bar only**: the segment is marked but nothing is skipped.
- **Off**: the segment is ignored and not drawn.

## Where segments come from

- **Per-episode segments** submitted by the community and approved.
- **Series-wide defaults** (`auto-intro`, `auto-outro`, and so on). When at least three episodes of a series have approved segments of one category that agree within ten seconds, a default is derived and applied to every episode. A segment of the same category on a specific episode replaces it. Outros and previews that run to the end of the video are stored as an offset from the end, so episodes of slightly different lengths still line up.
- **Local segments** you save on your device. They apply immediately and always win for you.

If nothing has been approved for a series yet, nothing is skipped.

## Adding a segment

Open **FRAnime+**, then **Contribute**.

1. Play the episode and press **Set Start** and **Set End**, or type seconds by hand. **Video end** is useful for outros. **Preview** jumps to two seconds before the start.
2. **Save locally** applies the segment on your device right away.
3. **Submit to community** sends it for approval. With a GitHub token saved in Settings it creates the issue directly. Without one, it opens a pre-filled issue in a new tab and you press **Submit new issue**.

## Voting

- **Pending community submissions** lists open submissions for the current anime, with 👍 and 👎 buttons. They react on the GitHub issue, which needs a token.
- A submission is applied automatically once its net approvals from people other than the author reach the threshold in `franime/scripts/policy.ts` (three by default).
- In the segment list, 👍 and 👎 on an existing segment send a vote. Votes are counted automatically, one per GitHub account. A segment at net −2 votes or lower is dropped, and when segments of one category overlap, the one with more votes wins.
- **Hide** removes a segment on your device only.

## Database format

Segments live in `franime/db/animes/<anime_id>.json` under `segments`, keyed by episode number or `"*"` for every episode. A negative `start` counts seconds from the end of the video, and `"end": null` means the end of the video. An optional `duration` records the video length at submission.

```json
"segments": {
  "24": [{ "id": "intro-a1b2c3", "category": "intro", "start": 92.5, "end": 181, "votes": 3, "duration": 1371 }],
  "*": [{ "id": "auto-intro", "category": "intro", "start": 92, "end": 181, "votes": 4, "derived": true }]
}
```

Do not edit `auto-` entries by hand. They are rewritten on every apply run.
