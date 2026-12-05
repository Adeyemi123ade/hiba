# Hiba API documents (Swagger / OpenAPI)

`openapi.json` and `openapi.yaml` describe every API the Hiba app uses, in OpenAPI 3.1 (Jira HPD-200):

- **Edge Functions:** generate-drafts, transcribe, linkedin, send-my-data, admin, publisher, daily-report and linkedin-callback, with every mode and action, the inputs, the answers, the error codes and the limits.
- **Database tables and RPC functions:** what each one holds, what the signed-in role may change, and the rules that apply.
- **Sign-in:** the Supabase Auth endpoints the app uses.
- **Storage:** the three private buckets and their size and type limits.

## Test an API

1. Open the documents in Swagger, for example the offline `Hiba-API.html` (see below), Postman or Insomnia (Import > `openapi.json`).
2. Choose the **Test** server unless you mean to touch real accounts.
3. In **Authorize**, paste the project's anon key into `apikey`.
4. Sign in with `POST /auth/v1/token?grant_type=password`.
5. Paste the `access_token` into `bearerAuth`.

Edge Functions only answer browsers on Hiba's own addresses. To call them from outside the app, use curl, Postman or Insomnia. Those tools are not browsers, so the address rule does not apply. The login is still checked.

## Rebuild after an API changes

The source is `scripts/api-docs/spec.mjs`. Edit it, then run:

```
npm run api-docs                                   # docs/api/openapi.json and openapi.yaml
npm run api-docs -- "C:\Users\LENOVO\Desktop\Hiba-API-Docs"   # also the offline Hiba-API.html copy
```

`scripts/api-docs/openapi.test.ts` (part of `npm test`) checks four things:

- the document is valid OpenAPI;
- the YAML and JSON agree;
- every Edge Function and every RPC function the app calls is documented;
- no key is inside.
