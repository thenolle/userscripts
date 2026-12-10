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

1. Play the episode and press **Set Start** and **Set End**, or type seconds by hand. **Preview** jumps to two seconds before the start.
2. **Save locally** applies the segment on your device right away.
3. **Review** makes the player jump to three seconds before the start, skip the segment as a viewer would, play three seconds past the end, and pause. Check that it skipped the whole segment and nothing else, then confirm. Changing the times cancels the review.
4. **Submit to community** only unlocks after a passed review. A submitted segment also applies on your device immediately.

Each category has a duration range, for example intros last 10 to 200 seconds.

## Voting

- **Pending community submissions** lists open submissions for the current anime. Use **Preview** to watch one on the current episode, then 👍 or 👎.
- Several people can submit the same segment. Submissions for the same episode and category compete. When one reaches five net approvals, the one with the most approvals is applied and the others are closed. A later submission can replace an applied segment only if it has more approvals than that segment has votes.
- In the segment list, 👍 and 👎 on an existing segment send a vote. A segment at net −2 votes or lower is dropped.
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
