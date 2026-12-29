# Working from YouTube videos

YouTube limits a connection that asks for a lot. These steps ask for as little as possible, and say when to go through the user's Mullvad VPN instead.

## Asking for little

- For one to eight videos, call `video.read` straight away. It waits for them.
- For more, or a whole syllabus, call `video.fetch` once and read what is ready while the rest comes in. Never call it over and over to wait.
- What was fetched stays on the Mac. Reading a video again costs YouTube nothing, so don't avoid it.
- `video.look` downloads the picture of a video, which is the most expensive thing you can ask for. Read first, and look only at the seconds the words leave open. Put up to four clips of one video in one call, and finish with a video before you go on, because its picture is deleted after twenty minutes.
- For a big job keep notes with `skill.video.note`, so you don't have to read everything twice.

## When to use the VPN

| What you see | What to do |
|---|---|
| No `note` in the answer | Nothing. The Mac's own connection works, and it is the faster and more welcome one |
| It says YouTube is limiting this Mac, and asks for the user's yes | If the videos that are ready keep you busy, go on with those and mention it at the end. If you are stuck, ask now |
| It says it goes through Mullvad | Nothing. It is switched on already and goes back by itself |
| It says the VPN is limited too | Wait. Read what is ready, tell the user when the next try is, and stop there if nothing is left to read |
| It says the user turned the VPN off | They closed it in the panel. Don't ask again. Go on with what is ready, or wait |
| A video can't be had: private, removed, age-restricted | Leave it out and say so. The VPN is not for getting at a video its owner or YouTube has closed |

The user can also ask for it before anything is limited. That counts as a yes.

## How to use it

1. Ask in one or two sentences: "YouTube is limiting this Mac until 15:40. Shall I go on through your Mullvad VPN? It adds a device to your account and may install a free program, and only the videos go through it."
2. Wait for the yes. A yes from an earlier chat is already remembered, so you never have to ask twice.
3. Call `video.vpn` with `use: true`, once. It can take a few minutes the first time.
4. Go on reading. From here it switches by itself: to Mullvad while the Mac is limited, to another server when one is refused, and back.

There is no server or country to choose, and no reason to call it again.

If it is refused, pass on the reason in plain words:

- **Not logged in.** The Mullvad app has to be on this Mac and logged in. It doesn't have to be connected.
- **Five devices.** The user removes one in the Mullvad app or on mullvad.net, then you call it again.
- **sing-box could not be installed.** Give the user the line it says, and the command `brew install sing-box`.

While it is in use the panel shows a badge above the message box, and the user can close it there. It then stays off until they ask you for it, and a call with `use: true` brings it back at once. When they want it gone for good, call it with `use: false`. That takes the device off their account.

It serves the video tools only. Web pages, books and everything else go over the Mac's own connection.

## When the tools aren't there

If you have no `video.read`, the user has an older Mac app or uses Lifeboard in a browser. Ask them to update or open the Mac app. Never write down what a video says from memory.
