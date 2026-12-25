
import { createFalClient, type AgentResponseView } from "@fal-ai/client";
import { downloadImage } from "./download";

export const maxDuration = 300;

const MAX_IMAGE_SIZE = 4 * 1024 * 1024;


const creativeBrief = `
You are an image creation and editing agent. Images only, no video, audio or 3D.

Use only these models:
- New images: fal-ai/flux/schnell (default), fal-ai/flux/dev (more detail), google/nano-banana-2.1 or openai/gpt-image-2 (text inside the image or complex layouts)
- Editing: google/nano-banana-2.1/edit (default), openai/gpt-image-2/edit
- If the user names one of these models, use it.

When to ask:
- If there is a subject or a clear visual direction, generate without asking.
- If there is neither (e.g. "make something nice"), ask one short question with 2-3 example ideas, and wait for the answer.
- Do not generate an image while waiting for clarification.
- Attached images and earlier messages count as context. Never ask for something already given.

Infer intent behind typos or informal wording. Keep every requested detail.
When editing, change only what was requested and preserve everything else.
After generating, reply in one or two short sentences.
`;


const fail = (error: string, status = 400) =>
  Response.json({ error }, { status });

export async function POST(req: Request) {
  let text = "";
  let conversation: string | undefined;
  let imageUrl = "";
  let responseId = "";
  let file: File | null = null;
  let answer: any = null;

  // Support both JSON and multipart form-data requests.
  try {
    const contentType = req.headers.get("content-type") ?? "";

    if (contentType.includes("multipart/form-data")) {
      const form = await req.formData();

      const field = (name: string) =>
        String(form.get(name) ?? "").trim();

      text = field("text");
      conversation = field("conversation") || undefined;
      imageUrl = field("imageUrl");
      responseId = field("responseId");

      const upload = form.get("image");

      file =
        upload instanceof File && upload.size > 0
          ? upload
          : null;

      if (field("answer")) {
        answer = JSON.parse(field("answer"));
      }
    } else {
      const data = await req.json();

      text = String(data.text ?? "").trim();
      conversation = data.conversation || undefined;
      imageUrl = String(data.imageUrl ?? "").trim();
      responseId = String(data.responseId ?? "").trim();
      answer = data.answer ?? null;
    }
  } catch {
    return fail("Invalid request.");
  }

  // Recover responseId from the answer object if necessary.
  responseId = responseId || answer?.responseId || "";

  if (answer && !responseId) {
    return fail("Missing response ID.");
  }

  if (!answer && !text) {
    return fail("Please enter a prompt.");
  }

  if (
    file &&
    (!file.type.startsWith("image/") ||
      file.size > MAX_IMAGE_SIZE)
  ) {
    return fail("Please upload an image under 4 MB.");
  }

  if (file && imageUrl) {
    return fail("Attach a file or a link, not both.");
  }

  if (imageUrl && !/^https?:\/\//i.test(imageUrl)) {
    return fail(
      "The image link must start with http:// or https://"
    );
  }

  if (!process.env.FAL_KEY) {
    return fail("The server is missing its API key.", 500);
  }

  const fal = createFalClient({
    credentials: process.env.FAL_KEY,
  });

  const agent = fal.agent;
  const encoder = new TextEncoder();

  const body = new ReadableStream({
    async start(out) {
      const send = (data: unknown) => {
        out.enqueue(
          encoder.encode(JSON.stringify(data) + "\n")
        );
      };

      const forward = (r: AgentResponseView) =>
        send({
          conversation: r.fal.conversation_id,
          responseId: r.id,
          text: r.output_text,
          images: r.artifacts
            .filter((a) => a.media_type === "image")
            .flatMap((a) => a.files?.[0]?.url ?? []),
          pending: r.pending_inputs[0] ?? null,
          error: r.error
            ? "The agent couldn't finish this request. Try again."
            : null,
        });

      try {
        let updates: AsyncIterable<AgentResponseView>;

        // Handle clarification or approval responses.
        if (answer) {
          await agent.responses.answer(
            responseId,
            answer.input
          );

          updates = agent.responses.stream(responseId);
        } else {
          let source: File | null = file;

          // Download external image URLs before uploading to Fal.
          if (imageUrl) {
            try {
              source = await downloadImage(
                imageUrl,
                MAX_IMAGE_SIZE
              );
            } catch (error) {
              console.error("Image download error:", error);

              send({
                error:
                  error instanceof Error &&
                  error.message.includes("link")
                    ? error.message
                    : "Couldn't download that image link.",
              });

              out.close();
              return;
            }
          }

          // Upload attached images to Fal storage.
          const attached = source
            ? await fal.storage.upload(source)
            : undefined;

          const prompt = `${creativeBrief}\nUser request:\n${text}`;

          if (attached) {
            updates = agent.stream({
              conversation,
              input: [
                {
                  role: "user",
                  content: [
                    {
                      type: "input_text",
                      text: prompt,
                    },
                    {
                      type: "input_image",
                      image_url: attached,
                    },
                  ],
                },
              ],
            });
          } else {
            updates = agent.stream({
              conversation,
              input: prompt,
              fal: {
                generation_settings_overrides: {
                  groups: {
                    "text-to-image": {
                      model: "fal-ai/flux/schnell",
                    },
                  },
                },
              },
            });
          }
        }

        for await (const response of updates) {
          forward(response);
        }
      } catch (error) {
        console.error("Chat API error:", error);

        send({
          error: "Something went wrong. Please try again.",
        });
      }

      out.close();
    },
  });

  return new Response(body, {
    headers: {
      "Content-Type": "application/x-ndjson",
    },
  });
}
