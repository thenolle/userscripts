---
title: Getting started
description: Install LinkedIn Unfollow and run your first batch.
section: Guides
order: 10
---

# Getting started

LinkedIn Unfollow unfollows your 1st-degree connections one by one. The connection stays. It only stops showing their posts in your feed.

## Install

1. Install a userscript manager (Tampermonkey or Violentmonkey).
2. Install the script from the project website.
3. Allow popups for `www.linkedin.com` in your browser.

## First run

1. Open any LinkedIn page. A floating panel appears at the top right.
2. Set **Batch limit** to `3` for a test run. `0` means every connection.
3. Press **Start**. A worker popup opens on your connections list.
4. Keep the popup open and visible. Watch the panel for progress and ETA.

## Controls

| Control        | What it does                                     |
| -------------- | ------------------------------------------------ |
| Start / Resume | Starts a new batch, or continues the saved queue |
| Pause          | Stops after the current step. State is kept      |
| Reset history  | Clears processed, skipped, failed and the queue  |
| Batch limit    | Profiles queued per run. `0` is unlimited        |
| Log            | Last 60 events, newest first                     |

## Panel readout

- **Processed / Queued:** profiles done in this batch against the batch size.
- **Status line:** current step, for example `Cooldown: 14s remaining...`.
- **ETA:** remaining profiles multiplied by the average cycle time of the last 15 profiles. It is an estimate.
- **Today:** unfollows done today against the daily cap.
