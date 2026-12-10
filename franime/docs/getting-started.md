---
title: Getting started
description: Install FRAnime Companion and learn what it adds to franime.fr.
section: Guides
order: 10
---

# Getting started

1. Install the script from the project website.
2. Open any episode on franime.fr. A small **FRAnime+** button appears at the bottom left.
3. Open it to contribute data or change settings. The same actions are in your userscript manager menu.

## What you get

- **Badges:** episodes are tagged Filler, Mixed or Anime Canon in the episode lists and in the episode picker.
- **Filler banner:** on a filler episode, one click jumps to the next canon episode.
- **Best player:** the recommended host is shown under the player picker, starred in the open list, and can be selected automatically.
- **Segments:** recaps, intros, outros and previews are marked on the seek bar and can be skipped. See [Segments](../segments/).
- **Auto-next:** a cancellable five-second countdown starts at the outro or when the video ends.
- **Watched marks:** episodes you have played to 90% are dimmed in the lists and marked ✓ in the episode picker. This stays on your device, and Settings can turn it off or clear it.

## Contributing from the panel

Add a GitHub token (classic, scope `public_repo`) in **Settings** to submit segments, fillers and votes, and to approve pending submissions, without leaving the page. The token stays in your userscript manager's storage and is only sent to `api.github.com`. Without a token, **Submit** opens a pre-filled issue in a new tab.

## Data and refresh

The database is fetched from this repository and cached for six hours by default. Use **Force refresh database** in Settings to fetch it immediately. See [Community database](../community-database/) for how submissions are approved and applied.
