# Security

| Risk                                    | What the app does                                                                             |
| --------------------------------------- | --------------------------------------------------------------------------------------------- |
| Stolen database                         | Passwords are hashed with Argon2id                                                            |
| Becoming an admin                       | Signup ignores any role it is sent. Admins come only from the seed command                    |
| Forged or old tokens                    | Fixed algorithm and issuer; the user and role are read from the database on every request     |
| Password guessing                       | 20 attempts per account and address in 15 minutes; 500 per address                            |
| Finding out who has an account at login | Same answer and same amount of work for an unknown email and a wrong password                 |
| SQL injection                           | Prisma and parameters only. The AI never produces a query                                     |
| Script injection                        | React escapes all text. Chat is never treated as HTML                                         |
| Prompt injection                        | Users' text is passed as data, and the AI's reply can only be one of a few allowed values     |
| Abuse in chat                           | 5 messages in 10 seconds; a word list; then the AI                                            |
| Other websites                          | Only `CORS_ORIGINS` may call the API or open a WebSocket. The site cannot be put in a frame   |
| Server sending requests inward          | Push addresses must belong to a known browser push service                                    |
| Leaks in logs                           | Headers, bodies and tokens are not logged. Configuration errors name a setting, not its value |

## Known weak points

- **The login token is in the browser's local storage**, so a script running in the page could read
  it. An HTTP-only cookie would be safer, but the contract asks for a bearer token.
- **No logout on the server.** A token works until it expires (1 day) or the user is deleted.
- **Emails are not verified**, and there is no password reset.
- **When the AI is down, chat relies on the word list**, which misses cleverly worded abuse. The
  alternative is closing the chat whenever the AI fails.
- **Signup says when an email is taken**, which tells a stranger that the account exists.
- **Set `TRUST_PROXY` correctly.** Too low, and everyone behind the host shares one limit. Too high,
  and a client can invent its address.

## Secrets

`.env` is ignored by Git. Set production secrets in the hosting platform. Changing `JWT_SECRET` logs
everyone out, which is also the way to end all sessions at once.
