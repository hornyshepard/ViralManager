# TikTok App Review: the kit

What you need to move FeedMe Engine from the Sandbox to Production, so the FeedMe business account can connect.
The Sandbox keeps working in the meantime; nothing here blocks testing.

## 1. Before you record

- [ ] The app page has exactly two products, **Login Kit** and **Content Posting API**, and three scopes: `user.info.basic`, `video.list`, `video.upload`. Everything else removed.
- [ ] Terms, Privacy and Web URL are **verified** (the verification file is served by the app; keep the app and the tunnel running).
- [ ] The app runs at the public address, and the browser's address bar shows it: `https://unpledged-purposely-giving.ngrok-free.dev`. TikTok checks that the domain in the video matches the Web URL.
- [ ] Your account is a Sandbox target user and is connected in the app.
- [ ] A sprint exists with a concept that passed both gates. The test clip `system/demo-draft-clip.mp4` is uploaded as its asset, and a **TikTok organic** variant uses it.
- [ ] Your phone is at hand, with TikTok open on the same account, to film the drafts notification.

## 2. Shot list (about 3 minutes)

Record the laptop with **Cmd + Shift + 5 → Record Selected Portion** (the browser window, address bar included). Record the phone with **Control Center → Screen Recording**. Two files are fine; TikTok accepts up to 5.

| # | Show | Proves |
|---|---|---|
| 1 | Open `https://unpledged-purposely-giving.ngrok-free.dev`, log in to FeedMe Engine. | The real website, matching the Web URL |
| 2 | TikTok page → **Connect with TikTok** → TikTok's consent screen with the app name and the three scopes → **Authorize**. | Login Kit |
| 3 | Back in the app: your avatar and display name under "Connected". | `user.info.basic` |
| 4 | **Test: read my latest videos** → the list with view counts. Then a variant → **Link to the TikTok post** → the list of your videos → pick one → metrics appear. | `video.list` |
| 5 | A variant with the test clip → **Send to TikTok drafts** → **Check the status** shows `SEND_TO_USER_INBOX`. | `video.upload` (Content Posting API, upload to inbox) |
| 6 | Phone: the TikTok inbox notification → open the draft → you are in TikTok's own editor, where the creator decides whether to post. | The app never publishes by itself |
| 7 | Back in the app: **Disconnect** → "The tokens were deleted". | Data handling |

Keep each file under 50 MB. If one is bigger:

```bash
ffmpeg -i recording.mov -vf scale=1280:-2 -c:v libx264 -crf 28 -c:a aac recording-small.mp4
```

## 3. The texts

**Description** (120 characters max):

> Internal tool for the FeedMe team to test short-form content ideas and track their results.

**How each product and scope works** (1,000 characters max):

> FeedMe Engine is an internal web app the FeedMe team uses to test short-form content ideas and measure their results.
>
> Login Kit (user.info.basic): a team member connects the brand's TikTok account. We show the connected account's display name and avatar, so the team can see which account is linked.
>
> video.list: we read the connected account's own videos (title, cover, view, like, comment and share counts). The team links each posted video to the content test it belongs to and compares results between variants.
>
> Content Posting API (video.upload): after a concept is approved, a team member sends the final video to the account's TikTok drafts (upload to inbox). The creator opens the notification in TikTok, edits and posts it themselves. The app never publishes directly.
>
> Tokens are stored server-side only and are deleted when the account is disconnected.

## 4. Risks to settle before submitting

- **The domain.** An `ngrok-free.dev` address works for the Sandbox. For Production, a real domain is safer (for example `engine.feedmeplzthanks.com`): reviewers may distrust a tunnel address, and it has to stay online during the whole review. This goes together with moving the app from the laptop to a server.
- **Availability.** If the laptop sleeps during the review, the reviewer sees an error page. Another reason for the server.
- **Which account connects.** After approval, the FeedMe **business** account authorizes the app. The Production Client key and secret are different from the Sandbox ones: they replace the Sandbox keys in `engine/.env`.

## 5. After approval

1. Put the Production keys in `engine/.env` and restart the app.
2. On the TikTok page: **Disconnect** your personal account, then **Connect with TikTok** with the FeedMe account.
3. Uploads to drafts stay limited to 5 pending videos per 24 hours. Direct posting is not used.
