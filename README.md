# yt-render

Finishes each episode made by the Channel Automation server (automation.theplusagency.com):

1. downloads the rendered episode from kie.ai,
2. **Whisper** (faster-whisper) times every spoken word and lines it up with the script,
3. **HyperFrames** renders word-by-word captions and an end card on top (headless Chrome + **FFmpeg**),
4. sends the finished MP4 back to the server, which uploads it to YouTube.

The server starts `.github/workflows/render.yml` through the GitHub API. Secret `RENDER_SECRET` must match `render.secret` in the server's `app/config.php`.

Look and feel: `render/build.py` (caption font, size, colours, position, end card).
