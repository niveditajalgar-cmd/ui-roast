# UI Roast

Upload a screenshot of a website and get a funny, useful design critique, with every problem pinned to the image and a fix you can copy.

![UI Roast critiquing a sample website](docs/screenshot.png)

## Features

- Three levels of harshness: rare, medium and well done
- Problems marked on the screenshot and sorted by importance
- A reason and a fix for each one, with CSS where it helps
- Export the critique as Markdown for a GitHub issue
- A sample critique that works without an API key

**Built with** React, Vite, Node.js, Express, and your choice of Gemini, OpenRouter or Claude.

## Run it

You need Node.js 22.12 or newer.

```bash
npm install
cp .env.example .env
npm run dev
```

On Windows Command Prompt, use `copy` instead of `cp`.

Open http://localhost:5173. To critique your own screenshots, add one key to `.env` and restart:

| Service | Setting | Cost |
| --- | --- | --- |
| [Google Gemini](https://aistudio.google.com/apikey) (recommended) | `GEMINI_API_KEY` | Free tier with a daily request limit |
| [OpenRouter](https://openrouter.ai/settings/keys) | `OPENROUTER_API_KEY` | Free models with a daily request limit |
| [Claude](https://platform.claude.com) | `ANTHROPIC_API_KEY` | Billed per critique |

If several are set, the app uses Claude first, then Gemini, then OpenRouter.

| Command | What it does |
| --- | --- |
| `npm run dev` | Runs the API and the site with live reload |
| `npm test` | Runs the server tests, with no API calls |
| `npm run build` | Builds the site |
| `npm start` | Serves the built site and the API together on port 3001 |

## How it works

1. The browser shrinks the screenshot to the model's native image limits.
2. The Express server checks the file's real bytes and sends it to the AI model with a fixed output schema.
3. The model returns a box for each problem. The server checks the answer, clamps the boxes, converts them to percentages and sorts the problems.
4. React draws the pins with those percentages, so they stay in place at any screen size.

**The tricky part was pin placement.** The Claude API scales down large images before the model sees them, so the returned pixels no longer match the original. Resizing in the browser first means the model and the page use the same image. The Gemini and OpenRouter versions ask for positions from 0 to 1000 instead, because those models may resize images differently.

## Deploy

**Sample only, on GitHub Pages:** go to Settings > Pages, set the source to GitHub Actions, then push to `main`.

**Full app, on a Node host such as Render or Railway:**

- Build command: `npm ci --include=dev && npm run build`
- Start command: `npm start`
- Environment: one API key from the table above, and `TRUST_PROXY=1` if the host puts one proxy in front of your app

All visitors share your key's allowance. If you use a paid key, set a spending limit before sharing a public link. The hourly limit is per visitor and resets when the server restarts, so it doesn't cap your total cost.

## Privacy

Screenshots are held in memory while they are processed and sent to the service you chose. The app never writes them to disk. Free services may keep or train on what they receive, so don't upload private screenshots with them.

## License

[MIT](LICENSE)
