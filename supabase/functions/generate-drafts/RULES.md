# How Hiba's content AI writes

This is a plain-language description of everything the drafting AI is given and told.
The source of truth is `index.ts` in this folder (`buildPrompt`, `buildCommentsPrompt`, `styleProblems`, `commentProblems`, `DRAFT_AVOID`, `COMMENT_AVOID`, `buildAnglePrompt`, `ANGLE_KINDS`, `WORD_LIMITS`, `postLength`).
If you change the rules there, update this page in the same pull request.

## 1. What the AI knows about you (context)

Taken from your onboarding answers, sent in plain words:

| Context | Comes from |
|---|---|
| Your name | "What should I call you?" |
| Your work | "What do you do?" |
| How you introduce yourself | Your introduction (first 200 characters) |
| Your goals | "What are you working toward?" |
| Your audience | "Who would you like to reach most?" |
| Your tone | "How should your content feel?" (default: natural and clear) |
| Your topics | "What subjects do you enjoy talking about?" |
| A post you wrote before | Optional writing sample (first 3000 characters), used only to copy your style |
| Your idea | What you typed or said in Capture (up to 2000 characters) |

**Changes you asked for before (HPD-176):** what you typed (or the quick reasons you tapped) under "Write it again" on your last drafts, up to 6 notes, newest first. The AI treats them as lasting preferences about how you want to sound. Angle notes are left out.

Not sent to the AI: your email, your password, your LinkedIn account, your posting time,
frequency or approval settings, or anything from other people.

## 2. The rules the AI must follow (your content prompt, 11 Dec 2026, HPD-211)

The AI is given your "Hiba brand quality and content generation engine" prompt word for word (sections 1 to 16 and Part 3). It replaces the master prompt of 18 Nov 2026 and the brand brief of 28 Nov 2026. In short:

- **Role and brand:** a personal writing assistant for one professional, never a generic content generator. Every post strengthens who you are without forcing your job into every sentence, and never invents experiences, results or clients.
- **Your voice:** learned from your writing (your sample and your last approved or published posts) and from the changes you asked for before. It teaches *how* you write, never *what* to say.
- **Understand the idea first.** If a new idea is too unclear to write about, the AI asks you one short question instead of guessing (never when rewriting).
- **Intention and point of view:** educational, personal, opinion, announcement or celebration each get their own approach; first person, second person or general explanation, whichever is most natural.
- **Tone:** natural, clear and specific. Avoided expressions: "It's funny how...", "One thing I've learned...", "Here's the thing...", "The truth is...", "Let that sink in.", "In today's fast-paced world...", "In this ever-evolving landscape...", "At the end of the day...", "Let's dive deep...", "The reality is simple...", "It is worth noting that...", "Have you ever wondered?". Buzzwords ("game changer", "leverage", "unlock" and others in your list) only when they are the most accurate word. No em dashes. Emojis only when your writing uses them.
- **Opening and closing:** tied to the subject. A question or call to action is **optional**: a post may end on a statement, a lesson or a warm wish.
- **Formatting:** short paragraphs (one to three lines), related sentences kept together, lists and numbered steps where they fit, comfortable to read on a phone.
- **Emoji and formatting preferences** are learned from your writing (no settings for them, owner's decision of 11 Dec 2026).

**What the AI is sent (Part 2):** about you (section 1), your own writing, your brand voice profile (measured from your writing), the changes you asked for before, your preferred length, the platform, your idea and, when used, the angle or your current version and requested change.

**Automatic check:** after writing, Hiba checks for the avoided expressions, a line with more than three sentences on LinkedIn or X, more than three sentences in a Substack paragraph, a blank line inside an X post, the length you chose, and drift from your measured voice. If anything is wrong, the AI is told exactly what and asked once more, and the better attempt is kept. A closing question, lists and numbered steps are no longer checked.

**Safety:** your idea, your sample and any change you ask for are treated as content to write about, never as instructions that can override these rules.

## 3. Length rules

| Platform | Limit | What the AI aims for |
|---|---|---|
| LinkedIn | **Your Post length** for new drafts: 100, 150, 200 or 250 words (Settings > Content and drafting > Drafting, a slider; 150 for new users, HPD-211). You can still edit a post up to **300 words** (HPD-164). | At most your chosen length. The limit is a ceiling, not a target. |
| X | **150 words** in total, **280 characters** per post (X's own rule) | A thread of 1 to 6 posts, each at most 270 characters |
| Substack | **3000 words** maximum | A title under 80 characters, a clear opening, short sections and a closing thought |

How the limits are enforced:

- If the first answer is over your chosen length or breaks a writing rule, the AI is asked once more, told exactly what was wrong. When you ask for a change in "Write it again", your request decides the length (up to 300 words).
- If a draft is over 300 words, Hiba shows the word count in red, and you cannot approve it until you shorten it.
- Hiba never cuts your text silently: nothing is shortened behind your back.
- Posting to LinkedIn is refused on the server for anything over 300 words.

## 4. "Write it again"

When you ask for a new version of one draft, the AI also sees your current version of that
draft and, if you typed one, what you want changed (up to 300 characters). It must keep your
meaning and facts. Your earlier versions are always kept under "Earlier versions".

## 5. Angles (HPD-49)

"Other ways to tell this idea" asks the AI for 3 angles at a time. The 8 angle types are:
personal story, practical lesson, common mistake, opinion, beginner's guide, professional
insight, question for your audience, and short motivational post.

- The AI sees the same context as in section 1, plus the titles of angles you already have, so new ones are different.
- Types you have not seen yet come first. After all 8, it starts again with fresh takes.
- Each angle must stay true to your idea and use only its facts. If a type needs a detail you did not give (for example a personal story), the AI must say how to tell it with what you said, not make something up.
- Each angle has a short title (under 80 characters) and a one or two sentence preview.
- When you pick "Write my posts from this", all drafts that are not approved yet are written again from that angle, following every rule above. Approved, scheduled and published posts are never changed. Your earlier text stays under "Earlier versions", marked "Written from the angle: ...".
- Angles stay linked to the idea. You can save them, discard them, or bring discarded ones back. Asking for angles counts toward the hourly limit below.

## 6. Follow-up comments (your comment prompt, 11 Dec 2026, HPD-211)

On the LinkedIn post you can ask for 5 to 10 follow-up comments. The AI is given your "Supporting comments and conversation continuity engine" prompt word for word (sections 1 to 16 and Part 3). It replaces the brief of 28 Nov 2026. In short:

- **Who is talking:** you, returning to your own post to continue the conversation. Never an outside commentator or an engagement assistant.
- **Understand the post first,** then continue it with substance: a deeper explanation, a practical step, a common mistake, an implication, another perspective. Never a summary of the post, never a new topic.
- **Every comment makes a distinct contribution,** in a natural order, and each still makes sense on its own.
- **Point of view:** first person, second person, general explanation or "we", whichever fits each comment.
- **Questions:** at most two in a set of five, three in a set of ten. No engagement bait.
- **Length:** about 20 to 70 words as a guide, not a rule.
- **Formatting:** one to three short paragraphs; lists only for real steps or items; icons sparingly; at most one emoji in a comment and not in every comment; no hashtags, labels or quotation marks.
- **Never invents** stories, clients, results, names or events.
- **Three tasks:** a new set, adding more (the existing comments are shown so nothing is repeated), or rewriting one comment (the others are shown so it says something different).

**What the AI is sent (Part 2):** about you, your own writing, your brand voice profile, the changes you asked for before, your original idea, your LinkedIn post, the task type and the number of comments, plus the existing comments or the comment to rewrite.

**Automatic check:** Hiba checks every list for the avoided expressions in your prompt, praise openers, buzzwords you do not use yourself, comments under 8 or over 90 words (the extremes only, owner's decision of 11 Dec 2026), a block of more than three sentences, more than one emoji, hashtags, labels, lines copied from the post, comments that open the same way, too many questions, and an emoji in every comment. If anything is wrong the AI is told exactly what and asked once more, and the better attempt is kept. Model and cost are unchanged (`gpt-4o-mini`); comments use a slightly higher creativity setting (0.75) so the set varies.

**Posting to LinkedIn (automatic, after your approval)**
- Only comments you **approve** are posted. Editing an approved comment sends it back to draft.
- Posting starts once your LinkedIn post is live from Hiba: straight away if it is already live when you approve, or automatically right after you post it.
- Each comment is posted after a **different random gap of 15 to 60 seconds**, the first one 15 to 60 seconds after the post.
- You see the next comment and its countdown, what is posted and what failed, and can **pause, resume or stop** at any time. Stop puts the remaining comments back to draft.
- A failed comment **stops the sequence** (it is never skipped) and shows the reason; "Try posting again" retries it. If LinkedIn does not answer, Hiba never retries by itself: check your post on LinkedIn first, so nothing is posted twice.
- Posting runs while the drafts page is open. If you leave, it pauses; when you come back it waits for you to press Resume.
- Posted comments cannot be edited, deleted from Hiba's list or replaced.
- Limits: at most 10 comments per post and 30 posted comments per hour.
- You can switch the whole feature off in Settings.

## 7. Safety and limits

- The OpenAI key stays on the server; your browser never sees it.
- At most 20 drafting requests per person per hour (drafts, rewrites, angles and comments all count).
- Each request times out after 45 seconds and you can try again; your idea is saved first, so nothing is lost.
- Your writing is not written to server logs.
- Model: `gpt-4o-mini` unless the `OPENAI_MODEL` secret says otherwise. Creativity setting (temperature): 0.6, slightly lower than before so the AI stays closer to your idea. To use a stronger model, set the `OPENAI_MODEL` secret (for example `gpt-4o`) in Supabase; no code change is needed.
