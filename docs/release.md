# Release checklist

## App

- Build and run `npm test` and both Playwright browser suites.
- Check About for the version and dictionary version.
- Check the app icon, install experience, privacy policy and licence links.
- Test Android Chrome, iOS Safari, desktop Chrome and Firefox on real devices where available.
- Verify daily puzzles and existing saves survive the update.
- Collect initial player feedback; review dictionary reports and difficulty.
- Confirm availability of the Worddrift name before broader promotion.

## Google Drive OAuth

Use the existing Worddrift Google Cloud project and OAuth client, so existing test-user backups remain associated with the app. The authorized JavaScript origin stays `https://mahoukan.github.io` (no path).

In Google Auth Platform → Branding:

- Name: Worddrift
- Homepage: https://mahoukan.github.io/worddrift/
- Privacy policy: https://mahoukan.github.io/worddrift/privacy.html
- Terms: https://mahoukan.github.io/worddrift/terms.html
- Authorized domain: use the verified hosting domain accepted by Google.

Data Access should remain limited to `https://www.googleapis.com/auth/drive.appdata`. Do not add broad Drive access or publish a client secret. Google classifies this scope as non-sensitive; confirm any branding, domain ownership or other verification requirements in the console. If required, verify ownership via Search Console. Keep the app in Testing until the owner chooses to make backup generally available, then use Audience → Publish app and complete any requirements Google shows.

Test with another account after publishing. Verify backup, restore, account switching, disconnect, and that no Google credentials or backup data are exposed in logs. No Worddrift server is required.

[Google OAuth verification requirements](https://support.google.com/cloud/answer/13464321) · [Drive scopes](https://developers.google.com/workspace/drive/api/guides/api-specific-auth)

## Licence

The original app uses the PolyForm Strict License 1.0.0 in `LICENSE`; copyright and scope are in `NOTICE`. Do not relicense third-party data or dependencies. Refer requests for uses outside the licence to Mahoukan.
