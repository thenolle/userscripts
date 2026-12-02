# LinkedIn Unfollow

Unfollows your 1st-degree connections one by one, without removing the connection. Runs in a dedicated popup window with randomized cooldowns, periodic long breaks, an ETA and a persistent history.

## Use

1. Install the script and open https://www.linkedin.com/ (UI language: French or English).
2. Allow popups for linkedin.com.
3. In the floating panel, set the batch limit (start with 2 or 3 to test) and press Start.
4. Keep the popup window open and visible. Pause and Resume work from any LinkedIn tab.

## Safety

- Pauses on /checkpoint, /authwall, /login and after 3 consecutive failures.
- Daily cap is set in `src/config.ts`.
- Automating LinkedIn may violate its terms. Use at your own risk.
