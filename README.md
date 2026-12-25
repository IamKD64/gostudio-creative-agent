# AI Creative Agent

A chat web app where you describe an image and an agent built on the fal Agent SDK creates or edits it.

**Live demo:** https://gostudio-creative-agent-iota.vercel.app  
The login details are in the submission email.

## Version 1 (what is live)

- Chat with the agent, with replies streaming in
- Text-to-image generation
- Image editing through follow-up messages, a photo upload or an image link
- A clarifying question when a request is too vague
- Chat history: start, reopen and delete chats
- Example prompts for first-time users
- A shared demo login to protect the API credit
- Light and dark themes

## Version 2 (next, in priority order)

1. **Server-side history:** chats would follow users across devices.
2. **Permanent image storage:** old results would stay available even if their links expire.
3. **Model picker:** users could choose between speed and quality.
4. **Saved skills:** users could repeat a favourite style in one click.
5. **User accounts:** each person would have private chats.
6. **Video, audio and 3D:** users could create more than images.

## Setup

You need Node.js 22.22 or later and a fal API key that works with the Agent SDK.

```bash
npm install
cp .env.example .env.local   # then fill in the values
npm run dev
```

Open http://localhost:3000 and sign in with the username and password you set.

### Environment variables

| Name | Purpose |
|---|---|
| `FAL_KEY` | fal API key, used on the server only |
| `APP_USER` | Demo login username |
| `APP_PASSWORD` | Demo login password |

### Deploying on Vercel

Import the repository, add the three variables above and deploy.

## How it works

| File | Role |
|---|---|
| `app/page.tsx` | Chat screen and browser-side history |
| `app/api/chat/route.ts` | Calls the fal Agent SDK and streams the response |
| `app/api/chat/download.ts` | Safely downloads linked images |
| `proxy.ts` | Demo login |

## Models

The agent is instructed to use only these models:

`fal-ai/flux/schnell`, `fal-ai/flux/dev`, `google/nano-banana-2.1`, `openai/gpt-image-2`, `google/nano-banana-2.1/edit`, `openai/gpt-image-2/edit`

## Known limitations

- The model list is an instruction to the agent, not an enforced restriction.
- History is saved in one browser only.
- Uploaded and linked images must be under 4 MB.
- Only image results are shown.
