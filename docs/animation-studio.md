# 🎬 Symbol Land Animation Studio

For making characters and animating them, built with and for the young artists in our family. It's in every mode,
toddler mode included: the dock, the menus, and **Games & Apps → Make**.

## ✎ Studio and ▤ Flipbook

- Paint in layers: brush with a steadiness slider, eraser, fill, circle, line, move, colour pick, and **mirror** drawing.
- **Letter tool:** any letter or symbol (stacked ones too) as a big shape with a thick outline, on its own layer.
- **Flipbook:** frames with their own layers and undo, a faint ghost of the frame before, speed, play, and video export.
- Bring in drawings made elsewhere; save a picture.

## ⌂ Playroom

Characters eat, sleep, talk, and fly if they have wings. Tap one for its name, personality, favourite food, size,
what it likes to say, and how it gets about (walking, sliding, bouncing). One menu sets how everyone moves.

## 🧩 Parts

- **Part drawer:** draw a person, an animal or something else one part at a time, with a faint guide, joints, eyes,
  mouth, and how each part moves (swings, flaps, nods, bounces, sways like cloth).
- **Sectioner:** take any character apart, **cut out** a piece with a loop, or **borrow a part** from someone else.

## 🎬 Animate

- Cut-out characters walk where your finger draws. Walk presets (and your own), fluid or frame by frame, speed,
  fluidity and FPS. Flowing dresses, bending tails, sit and lie-down poses, faces, and mouths that follow what's said.
- Up to eight on stage: **+ Invite**, **⌂ Send home**, tap to choose, resize by slider or two fingers.
- **Director:** paths, lines, actions and pauses as moments; everyone **at once** or **taking turns**, with meet-ups.
- **Scenes and episodes:** each scene keeps its own background, cast, moments and music. Play or record them all in
  order, with fades between.
- **Sound:** record a voice (on this computer or an https address) or bring in an audio file; the mouth follows it.
  Built-in effects and little tunes made on the spot, your own files, a song from the music library, or a new one
  from the desktop's song maker.
- **Voice lines:** a voice with no typed words shows only the moving mouth (type words for a speech bubble). A voice
  line lets the next moment start while it plays (🚶), so a character can walk and talk; 🗣 lets a line talk over the
  same character's previous one. Waits have a ⏱ button to set their length.
- **⏸ Pause** freezes the scene and its sound. While paused, add or change moves; they join the scene as it stands and
  **▶ Continue** carries on from where it was.
- **🕘 Timeline:** the moments laid out in time, a row for each character, a row for what they say (with the voice
  clip's loudness drawn in), the scene music, and a playhead. Drag the edge of a wait to change it. The timing is a
  plan, worked out from path lengths, walking speed and clip lengths.
  **Click it to jump:** the ruler or any empty spot goes to that time (drag the ruler to scrub), and a block goes to
  its start. The scene is run again, unseen and silent, up to there, then the music and any voice still going start
  from the right place. If the scene was paused, or wasn't playing, it stays paused there so moves can be added.
- **● Record** saves to a Theatre shelf (**Animations**, or 🧸 **My animations** from toddler mode), as MP4, WebM,
  MOV or GIF, at 720p or 1080p.
- Characters, scenes and sounds are kept on the device that made them. A character can be saved as a file and
  brought in elsewhere.

## ✨ Create: pictures from your own picture engine

New backgrounds, or a character redrawn ("sitting down"), through the engine set up in the Create app. Pick the model
and a look (cartoon, painted, realistic, pixel art, your own words…), and see and change the exact request. Models made
for editing (FLUX Kontext, Qwen Image Edit) are asked the way they need. It rests in toddler mode.

**Draw Things** can't list its models over its web API. Run once on the Mac (again after adding a model):

```bash
curl -sL http://<desktop>:15693/mac/dt-models | bash
# models in your own folder? say so once:
curl -sL http://<desktop>:15693/mac/dt-models | DT_MODELS="/path/to/models" bash
```

## What you need

- **ffmpeg** on the desktop's computer for format conversion (Windows: `winget install Gyan.FFmpeg`; macOS:
  `brew install ffmpeg`; Linux: your package manager). Without it, videos are kept as the browser recorded them.
- A family's own characters can live in `<data folder>/letter-studio/` and are never part of the project.
- The example drawings in `public/letter-studio/art/` are by a young artist in our family, shared with permission,
  with their metadata removed.

## Coming

See **Coming next** in [ROADMAP.md](../ROADMAP.md).
