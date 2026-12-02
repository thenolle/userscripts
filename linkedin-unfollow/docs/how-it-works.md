---
title: How it works
description: Architecture, state machine and pacing.
section: Reference
order: 20
---

# How it works

## Two windows

The panel runs on every LinkedIn page. Only the popup named `nolly-linkedin-unfollow-worker` executes work. Other tabs read the shared state once per second and send Start, Pause and Reset.

## State machine

`IDLE` → `COLLECTING` → `PROCESSING` → `COMPLETED`, with `PAUSED` reachable from the active states. State lives in userscript storage, so it survives page loads and browser restarts.

| Key         | Meaning                                                                 |
| ----------- | ----------------------------------------------------------------------- |
| `queue`     | Profile URLs still to process                                           |
| `processed` | Unfollowed or already unfollowed. Never queued again                    |
| `skipped`   | Pages that were not profiles. Never queued again                        |
| `failed`    | Profiles where an expected button was missing. Retried in later batches |
| `daily`     | Date and count of unfollows today                                       |

## Per-profile steps

1. Open the profile.
2. Wait for the **Plus** button (`aria-label` "Plus" or "Plus d’actions").
3. Open the menu and look for an item whose label contains "ne plus suivre" or "unfollow".
4. If found, click it and confirm the dialog whose button reads "Ne plus suivre" or "Unfollow". Result: `unfollowed`.
5. If the menu offers "Suivre" or "Follow" instead, close it. Result: `already_unfollowed`.
6. Wait a random cooldown, then open the next profile.

## Pacing

- Cooldown between profiles: 12 to 25 seconds, weighted toward the middle.
- A long break of 60 to 120 seconds every 8 to 14 profiles.
- Short random pauses before each click.
- All values live in `src/config.ts`.

## Safety stops

The script pauses and alerts you when:

- the URL starts with `/checkpoint`, `/authwall`, `/login` or `/uas/`;
- three profiles in a row fail;
- the daily cap is reached;
- an unexpected error occurs.

## Limits

The popup must stay open. Browsers throttle timers in hidden or minimized windows, so a hidden popup can slow down or stall. The panel shows `STALLED` when the worker has been silent for 45 seconds, and you can press Resume.
