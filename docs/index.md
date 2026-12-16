---
layout: home
hero:
  name: Mobile Auth
  text: Stay signed in. Lose a token, lose nothing.
  tagline: A Payload CMS 3 plugin that gives mobile apps long-lived, revocable sign-in with rotating refresh tokens. Replay a stolen token and the server revokes that device.
  actions:
    - theme: brand
      text: Get started
      link: /guide/introduction
    - theme: alt
      text: API reference
      link: /api/
    - theme: alt
      text: Security model
      link: /security/
features:
  - title: Users stay signed in
    details: Short-lived access tokens (15 minutes) refresh silently with a refresh token that lasts 30 days and is extended on every refresh.
  - title: Stolen tokens stop working
    details: Every refresh rotates the refresh token. Replaying an old one after the 30-second grace window revokes the session.
  - title: Every device is a session
    details: Users list and revoke their own devices. Admins see every session in the admin panel and revoke with one click. A password change signs out all devices.
  - title: Any app, any stack
    details: Plain JSON over HTTP with a Bearer header. A small JavaScript client handles storage, refresh and retry, with adapters for Capacitor and Expo.
---

<div class="doc-stat-grid">
  <div class="doc-stat"><strong>Payload 3</strong><span>Built for 3.94+</span></div>
  <div class="doc-stat"><strong>3</strong><span>Package entry points</span></div>
  <div class="doc-stat"><strong>HS256 + AES-GCM</strong><span>Access and refresh tokens</span></div>
  <div class="doc-stat"><strong>SQLite · Postgres · MongoDB</strong><span>Databases</span></div>
  <div class="doc-stat"><strong>MIT</strong><span>License</span></div>
</div>

## How it works

```mermaid
sequenceDiagram
  participant App
  participant Plugin as Payload + plugin
  App->>Plugin: POST /mobile/login (email, password)
  Plugin-->>App: access token (15 min) + refresh token
  App->>Plugin: GET /api/... with Bearer access token
  Note over App: before the access token expires
  App->>Plugin: POST /mobile/refresh (refresh token)
  Plugin-->>App: new access token + new refresh token
  Note over Plugin: old refresh token works 30 s more, then a replay revokes the session
```

## Where to go next

| Goal | Page |
| --- | --- |
| Install and set up the server | [Guide → Install](/guide/install) |
| Call it from Swift, Kotlin, Flutter or anything else | [Guide → Use from any mobile app](/guide/http-api) |
| Use the JavaScript client | [Guide → JavaScript client](/guide/client) |
| Capacitor or Expo app | [Recipes → Capacitor](/recipes/capacitor), [Expo](/recipes/expo) |
| Let people create their own accounts | [Recipes → Public sign-up](/recipes/sign-up) |
| Understand the protections | [Security model](/security/) |
| Full API list | [API reference](/api/) |
