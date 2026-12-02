---
title: Troubleshooting
description: Fix popup, selector and pause problems.
section: Guides
order: 30
---

# Troubleshooting

## The popup does not open

Allow popups for `www.linkedin.com`, then press Start again.

## "No connection cards found"

LinkedIn changed the connections page. Cards are found with `componentkey^="ConnectionCard_"`. Update `CARD` in `src/linkedin.ts`.

## Repeated failures on profiles

The script could not find "Plus", the menu, or the dialog. Open a profile, inspect the button and menu, and update the patterns at the top of `src/linkedin.ts`. LinkedIn's class names are hashed, so the script matches on labels and roles, never on classes.

## Panel shows STALLED

The worker popup was closed or is hidden. Press Resume.

## Paused with a security alert

LinkedIn asked you to verify yourself or log in. Handle it manually, wait before running again, and consider a smaller batch and a lower daily cap.

## Language

Matching covers French and English labels. Other languages need new patterns in `src/linkedin.ts`.
