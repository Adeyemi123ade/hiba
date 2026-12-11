# Search visibility: what is built, and what the owner does next (HPD-212)

## Built into the site

- Address: `https://www.hellohiba.app` is the one public address. `hellohiba.app` and plain `http://` both
  forward there. The old `hiba-neon.vercel.app` address tells search engines not to list it.
- `robots.txt` lets search engines read the public pages and keeps out the signed-in screens
  (`/dashboard`, `/onboarding`, `/auth`, `/admin`, `/profile`).
- `sitemap.xml` lists the four public pages: home, How it works, Terms, Privacy.
- Each public page has its own title, description and canonical address. Private pages and
  "Page not found" are marked `noindex`.
- One H1 per page. The How it works phone demo no longer uses heading tags.
- Every image has alt text, or is marked as decoration when the name is already said beside it.
- Schema markup (Organization, WebSite, SoftwareApplication) is in `index.html`. It has no ratings or
  reviews, because there are no real ones yet.
- Share preview: `og-image.png` (1200 × 630) with a title and description for LinkedIn, X and others.
- Speed: the landing photo and logos are WebP (104 KB down to 59 KB, logos 20 KB down to 6 KB), and the
  signed-in screens load in their own files. The first download is 179 KB compressed instead of 276 KB.

## Google Search Console (owner, about 10 minutes)

1. Open https://search.google.com/search-console and choose **Add property**, then **Domain**, and type
   `hellohiba.app`.
2. Google shows a TXT record. In Vercel: **Domains**, `hellohiba.app`, **DNS Records**, add a `TXT`
   record with name `@` and the value Google gave. Back in Search Console, press **Verify**.
3. In **Sitemaps**, submit `https://www.hellohiba.app/sitemap.xml`.
4. In **URL inspection**, check `https://www.hellohiba.app/` and press **Request indexing**.
5. Optional: do the same in Bing Webmaster Tools (it can import the Search Console property).

## Backlink plan

Links from real, relevant sites tell search engines Hiba is trustworthy. Earn them honestly. Never buy
links or use link farms, because search engines penalise both.

**First month: places Hiba can list itself**
- Product directories: Product Hunt launch, BetaList, SaaSHub, AlternativeTo, G2 and Capterra
  listings (free tiers).
- Founder profiles: the Hiba LinkedIn company page, the founder's LinkedIn "Featured" section and
  X bio, each linking to `https://www.hellohiba.app`.
- Communities where the link is welcome: Indie Hackers product page, relevant Reddit and Slack
  communities (share the story, not an advert).

**Months 2 to 3: content others want to link to**
- Short guides on the site's own topic, for example "How to turn a voice note into a LinkedIn post"
  or "How often should a professional post on LinkedIn". Each guide is a new public page in the sitemap.
- Guest posts and podcast interviews about personal branding, each with one link back.
- Ask early users who are happy with Hiba whether they would mention it, with their permission.
  Only real quotes, and only once they exist.

**Ongoing**
- Every new LinkedIn post by the founder about Hiba links to the site.
- Once a month, check Search Console under **Links**: who links to Hiba and which pages get found.
- When a site mentions Hiba without a link, politely ask them to add one.
