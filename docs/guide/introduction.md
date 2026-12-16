# Introduction

**Secure mobile auth for Payload CMS. Works with any mobile app.**

A Payload 3 plugin that gives mobile apps long-lived, revocable sign-in with rotating refresh tokens. It is plain JSON over HTTP, so any app that can make a request can use it. A JavaScript client is included, with adapters to copy into your app for [Capacitor](/recipes/capacitor) and [Expo (React Native)](/recipes/expo).

[![Watch the walkthrough on YouTube](https://img.youtube.com/vi/oAGkUhTJlA0/hqdefault.jpg)](https://youtu.be/oAGkUhTJlA0)

**[Watch the walkthrough](https://youtu.be/oAGkUhTJlA0)**

## Features

- Short-lived access tokens (15 minutes by default) and rotating refresh tokens (30 days, extended on each refresh)
- Reuse detection: replaying an old refresh token after the grace window revokes that session
- One session per device, listable and revocable by the user or by an admin
- `Authorization: Bearer <token>` works on normal Payload REST calls and in access control
- Sessions are revoked on password change and removed when the user is deleted
- No tokens or token hashes stored in the database
- Rate limiting on the auth endpoints
- Optional JavaScript client with single-flight refresh, retry and restore on app start, for Capacitor, Expo (React Native) and other JavaScript apps

## Why

**Mobile users keep getting signed out.** A stock Payload token expires after `tokenExpiration` (2 hours by default). `POST /api/<collection>/refresh-token` can extend it, but only while it is still valid, and Payload 3 has no separate refresh token to fall back on. If the app stays closed past the expiry, the user has to sign in again.

**The usual workaround makes theft worse.** You can set `tokenExpiration` to weeks or months, but then a stolen token works for that long too. Whoever has it can keep renewing it, and Payload cannot tell the thief from the user.

**With this plugin,** the access token is short-lived (15 minutes by default) and the app silently gets a new one with a refresh token, so the user stays signed in. Each refresh returns a new refresh token (they rotate). If a stolen, already-used refresh token is replayed after a 30-second grace window, that session is revoked.

![Before and after. With stock Payload, an expired token forces the user to sign in again, and the workaround of a very long-lived token means a stolen token keeps working with nothing to detect it. With this plugin, the app refreshes silently so the user stays signed in, and replaying a stolen, retired refresh token after 30 seconds revokes that session.](/before-after.png)

## Next steps

- [Install](/guide/install) the package
- [Set up the Payload server](/guide/server-setup)
- Call the [HTTP endpoints](/guide/http-api) from any app, or use the [JavaScript client](/guide/client)
