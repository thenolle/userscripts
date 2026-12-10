# Changelog

## [0.1.1] - 2026-12-11

- Watched episodes: an episode is marked watched at 90% of playback, dimmed with a "✓ Watched" mark in episode lists and suffixed in the episode picker. Stored on your device only, with a setting to turn it off and a button to clear it.
- The player now reports which episode it is playing, so progress is never credited to the wrong episode while navigating.

## [0.1.0] - 2026-12-10

- Initial release: community database sync with a cache and a manual refresh, filler badges in episode lists and the episode picker, a filler banner with a skip to the next canon episode, best-player recommendation with optional auto-select and voting, and a player bridge with a cancellable auto-next countdown.
- SponsorBlock-style segments (recap, intro, outro, preview, eyecatch, post-credits) with per-category skip modes, seek-bar markers, an undo notice, local segments and series-wide defaults derived from approved submissions.
- Submitting, voting and approving from the panel through a GitHub token, with workflows that validate submissions and apply approved ones to the database.
