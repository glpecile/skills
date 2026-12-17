# Visual mode

Build one local page with the next action on top and a before and after of each
change, so the user sees the work in seconds.

1. **Collect the captures.** Use the screenshots and recordings that this
   chat's work produced: files on disk that the chat names, and media in the
   PRs it opened. Never draw a screen, and never use a design frame as the
   result. Look at each picture before you use it. Leave out one that shows a
   password, a token or a real customer's data.
2. **Check their age.** A capture is old when a later commit changed the same
   screen. Set `old: true` on it. Never show an old capture as the current state.
3. **No captures?** Give the text report of `SKILL.md`, and add one line that says
   the chat has none. When the app can run, offer to take them under Needs you.
4. **Write `spec.json`** in a temp folder outside the repo. The top of
   `scripts/visual.mjs` gives its fields.
   - `title`: the goal. `next`: the Next line and the Needs you questions, 3 at most.
   - `items`: one per change the user can see, the most important first, 6 at
     most. `caption` is one sentence of 15 words or fewer that says what a
     person can do now. `state` is the live state you verified.
   - `marks`: a box on each change in the after picture, 4 at most, with a few
     words each. Look at the picture and check that each box is on its change.
   - A change with no screen gets an item with a caption and no picture. A change
     on a screen that nobody captured also starts its caption with "No screenshot yet:".
5. **Two or more pairs?** Make one short video with
   `node <this skill dir>/scripts/clip.mjs <clip.json> <temp folder>/all.mp4`,
   and set `video` to it. Leave out a pair that shows the user nothing new. The
   video needs `magick` and `ffmpeg`. If one is missing, leave it out and say so.
   Then extract one frame per slide and look at it: the caption is readable and
   covers no picture.
6. **Build and open it:** `node <this skill dir>/scripts/visual.mjs spec.json <temp folder>/ketchup.html`,
   then open the file in the browser (`open` on macOS, `xdg-open` on Linux).

The page stays on this machine. Publish it only when the user asks.

The chat reply is the table of the report in `SKILL.md`, the path of the page, and **Next**. Do
not describe the pictures in the chat.
