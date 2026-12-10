import { Hono } from "hono";
import {html} from "hono/html";
import * as z from 'zod'
import { zValidator } from '@hono/zod-validator'


/** Color names accepted on the wire. */
const colorNameSchema = z.enum(['red', 'green', 'yellow', 'blue', 'white'])

type ColorName = z.infer<typeof colorNameSchema>

/** The hex representation that is stored and served back. */
const colorHexSchema = z.enum(['0xff0000', '0x37FD12', '0xFFD500', '0x0000ff', '0xffffff'])

type ColorHex = z.infer<typeof colorHexSchema>

/**
 * Upper bound for a stored message.
 *
 * This is a display surface, not a document store: the message is rendered on
 * one card in /api/message/new/html, so it is capped at one long line. 280 is
 * generous for that and keeps one record from dwarfing the page. The cap is
 * counted after trimming, and the HTML form mirrors it with `maxlength`.
 */
export const MAX_MESSAGE_LENGTH = 280

/**
 * Input shape, shared by the JSON and the form endpoint. `color` is always a
 * name on the way in and always the hex on the way out, so the two write
 * endpoints can no longer disagree about what `color` means.
 *
 * NOTE: previously any color string was accepted and an unknown value silently
 * became white; unknown colors are now a 400.
 */
const messageInputSchema = z.object({
    message: z.string()
        .trim()
        .min(1, 'message cannot be empty')
        .max(MAX_MESSAGE_LENGTH, `message must be <= ${MAX_MESSAGE_LENGTH} characters`),
    color: colorNameSchema,
})

type MessageInput = z.infer<typeof messageInputSchema>

/** Stored/served shape. */
const messageStateSchema = z.object({
    message: z.string(),
    color: colorHexSchema,
})

type MessageText = z.infer<typeof messageStateSchema>

const COLOR_HEX: Record<ColorName, ColorHex> = {
    red: '0xff0000',
    green: '0x37FD12',
    yellow: '0xFFD500',
    blue: '0x0000ff',
    white: '0xffffff',
}

const HEX_TO_NAME: Record<ColorHex, ColorName> = {
    '0xff0000': 'red',
    '0x37FD12': 'green',
    '0xFFD500': 'yellow',
    '0x0000ff': 'blue',
    '0xffffff': 'white',
}

const kvMessage: MessageText = {
    message: 'hello',
    color: '0xffffff'
}

type ValidationIssues = { issues: readonly { path: readonly PropertyKey[]; message: string }[] }

/**
 * Keeps validation failures in the same JSON shape as the other errors here.
 * Structural on purpose: zValidator hands over the core `$ZodError`, which is
 * not assignable to `z.ZodError`.
 */
const validationErrorBody = (error: ValidationIssues) => ({
    error: 'validation_failed',
    issues: error.issues.map(issue => ({
        field: issue.path.join('.') || 'body',
        message: issue.message,
    })),
})

const applyMessage = (input: MessageInput) => {
    kvMessage.message = input.message
    kvMessage.color = COLOR_HEX[input.color]
}

// Declared as one chain so the routes end up in the exported type, which is
// what makes hc<AppType> able to see them.
const message = new Hono()
    .get('/json', (c) => {
        return c.json(kvMessage)
    })
    .post('/new', zValidator('json', messageInputSchema, (result, c) =>
        result.success ? undefined : c.json(validationErrorBody(result.error), 400),
    ), (c) => {
        applyMessage(c.req.valid('json'))
        return c.json(kvMessage)
    })
    .get('/new/html', (c) => {
        const color = HEX_TO_NAME[kvMessage.color]
    return c.html(html`<!DOCTYPE html>
    <html lang="en">
    <head>
        <meta charset="UTF-8">
        <meta name="viewport" content="width=device-width, initial-scale=1.0">
        <title>messsage center</title>
    </head>
    <body>
    <div id="currentmessage" class="currentmessage">
        <h1>Message center</h1>
        <p>message: ${kvMessage.message}</p>
        <p>color: ${color}</p>
    </div>
    
    
    <div id="updatemessage" class="updatemessage">
        <form id="messageinfo">
            <p>
                <label for="message">Enter message</label>
                <input type="text" id="message" name="message" value="" required maxlength="${MAX_MESSAGE_LENGTH}"/>
            </p>
            <p>
                <label for="color">color</label>
                <select name="color" id="color" required>
                    <option value="red">red</option>
                    <option value="green">green</option>
                    <option value="yellow">yellow</option>
                    <option value="blue">blue</option>
                    <option value="white">white</option>
                </select>
            </p>
            <input type="submit" value="Submit" />
        </form>
    </div>
    
    
    <script>
        const form = document.querySelector("#messageinfo");

        async function sendData() {
            const formData = new FormData(form);

            try {
                const response = await fetch("https://api.duky.dev/api/message/new/form", {
                    method: "POST",
                    body: formData,
                });
                console.log(await response.json());
            } catch (e) {
                console.error(e);
            }
        }

        // Take over form submission
        form.addEventListener("submit", (event) => {
            event.preventDefault();
            sendData();
            window.location.reload();
        });
    </script>
    
     <style>
        /* Very simple, clean styling for existing elements */
        :root{
            --bg: #f7f8fa;
            --card: #ffffff;
            --muted: #555;
            --border: #e2e6ea;
            --accent: #0b74ff;
        }

        * { box-sizing: border-box; }

        body {
            margin: 32px;
            font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, "Helvetica Neue", Arial;
            background: var(--bg);
            color: #111;
            display: flex;
            flex-direction: column;
            gap: 16px;
            align-items: center;
        }

        .currentmessage, .updatemessage {
            width: 100%;
            max-width: 720px;
            background: var(--card);
            border: 1px solid var(--border);
            border-radius: 8px;
            padding: 16px;
            box-shadow: 0 2px 6px rgba(16,24,40,0.04);
        }

        .currentmessage h1 {
            margin: 0 0 8px 0;
            font-size: 1.2rem;
        }

        .currentmessage p {
            margin: 4px 0;
            color: var(--muted);
            word-break: break-word;
        }

        form#messageinfo {
            display: flex;
            flex-direction: column;
            gap: 10px;
            width: 100%;
        }

        form#messageinfo p {
            margin: 0;
            display: flex;
            flex-direction: column;
            gap: 6px;
        }

        label {
            font-size: 0.95rem;
            color: #222;
        }

        input[type="text"],
        select {
            padding: 8px 10px;
            border-radius: 6px;
            border: 1px solid var(--border);
            background: #fff;
            font-size: 0.95rem;
        }

        input[type="text"]:focus,
        select:focus {
            outline: none;
            box-shadow: 0 4px 10px rgba(11,116,255,0.08);
            border-color: var(--accent);
        }

        input[type="submit"] {
            padding: 8px 12px;
            border-radius: 6px;
            border: none;
            background: var(--accent);
            color: #fff;
            font-weight: 600;
            cursor: pointer;
            align-self: flex-start;
        }

        input[type="submit"]:hover {
            background: #095ed6;
        }

        @media (min-width: 640px) {
            .currentmessage, .updatemessage {
                display: flex;
                justify-content: space-between;
                align-items: center;
                gap: 16px;
            }

            .currentmessage p { margin: 0 8px; }
        }
    </style>
    </body>
    </html>`)
    })
    .post('/new/form', zValidator('form', messageInputSchema, (result, c) =>
        result.success ? undefined : c.json(validationErrorBody(result.error), 400),
    ), (c) => {
        applyMessage(c.req.valid('form'))
        return c.json(kvMessage)
    })

export default message
