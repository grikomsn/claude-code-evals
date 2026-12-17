Signing out of OpenCode Console doesn't always stick. If something for that profile is still running when I sign out, it finishes afterwards and writes a session back, so the profile is signed in again. I've seen it with a device sign-in waiting for approval, an organization change and an import of the local OpenCode session.

Once a profile is signed out (or a newer sign-in or import for it has started), an older operation must not store its session any more. It should fail with an error saying it was superseded, not return as if it worked. The same goes for a token refresh whose session is gone or replaced by the time it finishes: today it isn't stored, but the caller still gets a session back. That should be an error too.

Profiles are independent, so signing out of one must not affect operations on another. It's all in `src/auth/auth.ts`.
